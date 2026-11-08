/**
 * `InMemoryFileDownloader` — a fake `FileDownloader`. It records the downloads.
 */

import { ok, type DownloadError, type Result } from '@codeblocks/core/modeling';
import type { FileDownloader } from '../ports';

export class InMemoryFileDownloader implements FileDownloader {
  readonly downloads: { blob: Blob; filename: string }[] = [];

  download(blob: Blob, filename: string): Result<void, DownloadError> {
    this.downloads.push({ blob, filename });
    return ok(undefined);
  }
}
