import { describe, expect, it } from 'vitest';
import { seedProject } from '../../modeling';
import {
  preferenceStoreContract,
  projectExporterContract,
  projectStorageContract,
} from '../contracts/storage.contract';
import { must } from '../builders';
import { FakeRuntime, OK_OUTCOME } from './fake-runtime';
import { FakeTypeService } from './fake-type-service';
import { InMemoryFileDownloader } from './in-memory-file-downloader';
import { InMemoryPreferenceStore } from './in-memory-preference-store';
import { InMemoryProjectExporter } from './in-memory-project-exporter';
import { InMemoryProjectStorage } from './in-memory-project-storage';

projectStorageContract('InMemoryProjectStorage', () => new InMemoryProjectStorage());
preferenceStoreContract('InMemoryPreferenceStore', () => new InMemoryPreferenceStore());
projectExporterContract('InMemoryProjectExporter', () => new InMemoryProjectExporter());

describe('InMemoryProjectStorage', () => {
  it('starts with the project that the test gives', () => {
    const project = seedProject();
    expect(new InMemoryProjectStorage(project).load()).toEqual({
      ok: true,
      value: project,
    });
  });
});

describe('InMemoryFileDownloader', () => {
  it('records each download', () => {
    const downloader = new InMemoryFileDownloader();
    const blob = new Blob(['x']);
    expect(downloader.download(blob, 'a.zip').ok).toBe(true);
    expect(downloader.downloads).toEqual([{ blob, filename: 'a.zip' }]);
  });
});

describe('FakeTypeService', () => {
  it('returns the configured result and records the calls', () => {
    const service = new FakeTypeService();
    service.candidateError = 'bad edge';
    expect(service.update([{ path: 'main.ts', content: '' }])).toEqual({
      ok: true,
      value: service.result,
    });
    expect(service.checkCandidate([], emptySpans(), 'e_1')).toEqual({
      ok: true,
      value: 'bad edge',
    });
    expect(service.updates).toHaveLength(1);
    expect(service.candidateChecks).toEqual(['e_1']);
  });
});

describe('FakeRuntime', () => {
  const options = (events: unknown[]) => ({
    bundleTs: '',
    entryIsAsync: false,
    onEvent: (batch: unknown[]) => events.push(...batch),
  });

  it('sends the events, then ends with the outcome', async () => {
    const runtime = new FakeRuntime();
    const seen: unknown[] = [];
    runtime.events = [{ type: 'log', seq: 0, t: 0, level: 'log', parts: [] }];
    const handle = must(runtime.execute(options(seen) as never));
    expect(await handle.done).toEqual(OK_OUTCOME);
    expect(seen).toHaveLength(1);
    expect(runtime.calls).toHaveLength(1);
  });

  it('keeps a held run open until release', async () => {
    const runtime = new FakeRuntime();
    runtime.hold = true;
    const handle = must(runtime.execute(options([]) as never));
    runtime.release({ ...OK_OUTCOME, status: 'timeout' });
    expect((await handle.done).status).toBe('timeout');
  });

  it('ends with the status cancelled after cancel', async () => {
    const runtime = new FakeRuntime();
    runtime.hold = true;
    const handle = must(runtime.execute(options([]) as never));
    handle.cancel();
    expect((await handle.done).status).toBe('cancelled');
  });
});

function emptySpans() {
  return { edgeSpans: {}, nodeSpans: {}, outPortPositions: {}, callPositions: {} };
}
