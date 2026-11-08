/**
 * `InMemoryProjectExporter` — a fake `ProjectExporter`. It does not zip.
 * The blob holds a JSON list of the file paths, with the type `application/zip`.
 */

import {
  ok,
  type ExportError,
  type GeneratedFile,
  type ProjectExporter,
  type Result,
} from '../../modeling';

export class InMemoryProjectExporter implements ProjectExporter {
  readonly exports: { files: GeneratedFile[]; projectJson: string }[] = [];

  exportZip(files: GeneratedFile[], projectJson: string): Result<Blob, ExportError> {
    this.exports.push({ files, projectJson });
    const listing = JSON.stringify(files.map((file) => file.path));
    return ok(new Blob([listing], { type: 'application/zip' }));
  }
}
