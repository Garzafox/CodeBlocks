import { describe, expect, it } from 'vitest';
import { seedProject } from '@codeblocks/core/modeling';
import { preferenceStoreContract, projectStorageContract } from './storage.contract';
import { InMemoryFileDownloader } from './in-memory-file-downloader';
import { InMemoryPreferenceStore } from './in-memory-preference-store';
import { InMemoryProjectStorage } from './in-memory-project-storage';

projectStorageContract('InMemoryProjectStorage', () => new InMemoryProjectStorage());
preferenceStoreContract('InMemoryPreferenceStore', () => new InMemoryPreferenceStore());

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
