/**
 * Public interface of the test helpers: fakes, contract tests and builders.
 * The app imports this file in its tests, through `@codeblocks/core/testing`.
 * Production code does not import it.
 */

export { must, stubProject, makeRun } from './builders';
export { FC_SEED, check, checkAsync } from './property';
export { FakeRuntime, OK_OUTCOME } from './fakes/fake-runtime';
export { FakeTypeService } from './fakes/fake-type-service';
export { InMemoryFileDownloader } from './fakes/in-memory-file-downloader';
export { InMemoryPreferenceStore } from './fakes/in-memory-preference-store';
export { InMemoryProjectExporter } from './fakes/in-memory-project-exporter';
export { InMemoryProjectStorage } from './fakes/in-memory-project-storage';
export { InMemoryRunHistory } from './fakes/in-memory-run-history';
export { runHistoryContract } from './contracts/run-history.contract';
export {
  projectStorageContract,
  preferenceStoreContract,
  projectExporterContract,
} from './contracts/storage.contract';
