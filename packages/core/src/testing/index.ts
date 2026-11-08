/**
 * Public interface of the test helpers: fakes, contract tests and builders.
 * The app imports this file in its tests, through `@codeblocks/core/testing`.
 * Production code does not import it.
 */

export { must, stubProject, makeRun } from './builders';
export { FC_SEED, check, checkAsync } from './property';
export { FakeRuntime, OK_OUTCOME } from './fakes/fake-runtime';
export { FakeTypeService } from './fakes/fake-type-service';
export { InMemoryProjectExporter } from './fakes/in-memory-project-exporter';
export { InMemoryRunHistory } from './fakes/in-memory-run-history';
export { runHistoryContract } from './contracts/run-history.contract';
export { projectExporterContract } from './contracts/exporter.contract';
