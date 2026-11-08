/**
 * `BrowserFileDownloader` gives a file to the user with a temporary link.
 */

import {
  adapterFail,
  causeText,
  ok,
  type DownloadError,
  type Result,
} from '@codeblocks/core/modeling';
import type { FileDownloader } from '../ports';

export class BrowserFileDownloader implements FileDownloader {
  download(blob: Blob, filename: string): Result<void, DownloadError> {
    try {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      return ok(undefined);
    } catch (cause) {
      return adapterFail('failed', causeText(cause), cause);
    }
  }
}
