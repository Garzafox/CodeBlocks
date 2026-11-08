/**
 * Adapters of the Editor context. Only the composition root
 * (`src/main.ts`) imports this file (see ADR 0005).
 */

export { LocalStorageProjectStorage } from './local-storage-project-storage';
export { LocalStoragePreferenceStore } from './local-storage-preference-store';
export { BrowserFileDownloader } from './browser-file-downloader';
