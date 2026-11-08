import { beforeEach, describe, expect, it } from 'vitest';
import { codegen } from '../compilation';
import { seedProject, type Project } from '../modeling';
import { InMemoryFileDownloader } from '../testing/fakes/in-memory-file-downloader';
import { InMemoryPreferenceStore } from '../testing/fakes/in-memory-preference-store';
import { InMemoryProjectExporter } from '../testing/fakes/in-memory-project-exporter';
import { InMemoryProjectStorage } from '../testing/fakes/in-memory-project-storage';
import { InMemoryRunHistory } from '../testing/fakes/in-memory-run-history';
import { FakeRuntime } from '../testing/fakes/fake-runtime';
import { FakeTypeService } from '../testing/fakes/fake-type-service';
import { Orchestrator } from './orchestrator.svelte';
import type { AppPorts } from './ports';
import { store } from './store.svelte';

// Every service port is a fake. The code generator is pure code, so it is real.
function makePorts(saved: Project | null = null) {
  const fakes = {
    typeService: new FakeTypeService(),
    exporter: new InMemoryProjectExporter(),
    runtime: new FakeRuntime(),
    history: new InMemoryRunHistory(),
    storage: new InMemoryProjectStorage(saved),
    downloader: new InMemoryFileDownloader(),
    preferences: new InMemoryPreferenceStore(),
  };
  const ports: AppPorts = { codegen, ...fakes };
  return { ports, ...fakes };
}

const noteOf = (key: string) => store.notices.find((n) => n.key === key);

beforeEach(() => {
  store.loadProject(seedProject());
  store.notices = [];
  store.runSummaries = [];
  store.typecheck = null;
  store.resetDebug();
  store.runState = { status: 'idle', logs: [] };
});

describe('Orchestrator run', () => {
  it('saves the run in the history and lists it', async () => {
    const { ports, history, runtime } = makePorts();
    await new Orchestrator(ports).run();

    expect(runtime.calls).toHaveLength(1);
    expect(store.runState.status).toBe('idle');
    expect(store.runState.result?.preview).toBe('42');
    expect(store.runSummaries).toHaveLength(1);
    expect(store.runSummaries[0]?.unsaved).toBeUndefined();
    expect((await history.list()).ok).toBe(true);
    expect(store.notices).toEqual([]);
  });

  it('shows a message and keeps the run when the history cannot save it', async () => {
    const { ports, history } = makePorts();
    history.failWith = { kind: 'quota-exceeded', message: 'The disk is full.' };
    const orchestrator = new Orchestrator(ports);
    await orchestrator.run();

    // The user sees the failure.
    expect(noteOf('history-save')?.level).toBe('error');
    expect(noteOf('history-save')?.text).toContain('The disk is full.');
    // The run is not lost: the result is on screen and the run is in the list.
    expect(store.runState.result?.preview).toBe('42');
    expect(store.runSummaries).toHaveLength(1);
    expect(store.runSummaries[0]?.unsaved).toBe(true);
  });

  it('clears the message after a save that works, and keeps the old run', async () => {
    const { ports, history } = makePorts();
    history.failWith = { kind: 'failed', message: 'broken' };
    const orchestrator = new Orchestrator(ports);
    await orchestrator.run();
    history.failWith = null;
    await orchestrator.run();

    expect(noteOf('history-save')).toBeUndefined();
    expect(store.runSummaries.map((s) => s.unsaved === true).sort()).toEqual([
      false,
      true,
    ]);
  });

  it('lets the user pin and delete a run that is only in memory', async () => {
    const { ports, history } = makePorts();
    history.failWith = { kind: 'failed', message: 'broken' };
    const orchestrator = new Orchestrator(ports);
    await orchestrator.run();
    const id = store.runSummaries[0]!.id;

    await orchestrator.setRunPinned(id, true);
    expect(store.runSummaries[0]?.pinned).toBe(true);
    await orchestrator.deleteRun(id);
    expect(store.runSummaries).toEqual([]);
  });

  it('ends as an error run when the runtime cannot start', async () => {
    const { ports, runtime } = makePorts();
    runtime.startError = { kind: 'worker-failed', message: 'No worker.' };
    await new Orchestrator(ports).run();

    expect(store.runState.error).toBe('No worker.');
    expect(store.runState.status).toBe('idle');
    expect(store.runSummaries[0]?.status).toBe('error');
  });

  it('cancels a run that is open', async () => {
    const { ports, runtime } = makePorts();
    runtime.hold = true;
    const orchestrator = new Orchestrator(ports);
    const running = orchestrator.run();
    await Promise.resolve();
    orchestrator.cancelRun();
    await running;

    expect(store.runSummaries[0]?.status).toBe('cancelled');
  });
});

describe('Orchestrator refresh', () => {
  it('keeps the last type check and shows a message when the type service fails', () => {
    const { ports, typeService } = makePorts();
    const orchestrator = new Orchestrator(ports);
    orchestrator.refreshNow();
    const good = store.typecheck;
    expect(good).toBe(typeService.result);

    typeService.failWith = { kind: 'failed', message: 'Internal error.' };
    orchestrator.refreshNow();
    expect(store.typecheck).toBe(good);
    expect(noteOf('typecheck')?.text).toContain('Internal error.');

    typeService.failWith = null;
    orchestrator.refreshNow();
    expect(noteOf('typecheck')).toBeUndefined();
  });

  it('saves the project in the storage', () => {
    const { ports, storage } = makePorts();
    new Orchestrator(ports).refreshNow();
    expect(storage.load()).toEqual({ ok: true, value: store.project });
  });

  it('shows a message when the project is not valid', () => {
    const bad: Project = { ...seedProject(), entryDefId: 'def_missing' };
    const { ports } = makePorts(bad);
    new Orchestrator(ports);
    expect(noteOf('project-load')?.level).toBe('warn');
  });

  it('fails open when the type service cannot check an edge', () => {
    const { ports, typeService } = makePorts();
    typeService.failWith = { kind: 'failed', message: 'Internal error.' };
    const orchestrator = new Orchestrator(ports);
    const from = { node: 'n_a', port: 'out' };
    const to = { node: 'n_b', port: 'a' };
    expect(orchestrator.canConnect(from, to)).toBe(true);
  });
});

describe('Orchestrator export and settings', () => {
  it('gives the zip to the downloader', async () => {
    const { ports, downloader, exporter } = makePorts();
    await new Orchestrator(ports).exportZip();
    expect(exporter.exports).toHaveLength(1);
    expect(downloader.downloads[0]?.filename).toMatch(/\.zip$/);
  });

  it('keeps the collapsed palette sections in the preferences', () => {
    const { ports } = makePorts();
    const orchestrator = new Orchestrator(ports);
    expect(orchestrator.loadPaletteCollapsed()).toEqual({});
    orchestrator.savePaletteCollapsed({ Math: true });
    expect(orchestrator.loadPaletteCollapsed()).toEqual({ Math: true });
  });
});
