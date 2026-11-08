/**
 * Service ports that only the Editor uses (see ADR 0005).
 * The adapters are in `src/editor/adapters`. The fakes are in `src/editor/testing`.
 * `AppPorts` holds all the service ports of the app. The composition root builds it.
 */

import type {
  Codegen,
  DownloadError,
  Project,
  ProjectExporter,
  Result,
  RunHistory,
  Runtime,
  StorageError,
  TypeService,
} from '@codeblocks/core/modeling';

/** Saves and loads the project that the user edits. */
export interface ProjectStorage {
  /** `ok(null)` means that nothing is saved. A saved project that is not valid is an error. */
  load(): Result<Project | null, StorageError>;
  save(project: Project): Result<void, StorageError>;
}

/** Gives a file to the user. */
export interface FileDownloader {
  download(blob: Blob, filename: string): Result<void, DownloadError>;
}

/** Small user settings. */
export interface PreferenceStore {
  /** The palette sections that the user collapsed. The record is empty when nothing is saved. */
  loadCollapsedSections(): Result<Record<string, boolean>, StorageError>;
  saveCollapsedSections(sections: Record<string, boolean>): Result<void, StorageError>;
}

export interface AppPorts {
  codegen: Codegen;
  typeService: TypeService;
  exporter: ProjectExporter;
  runtime: Runtime;
  history: RunHistory;
  storage: ProjectStorage;
  downloader: FileDownloader;
  preferences: PreferenceStore;
}
