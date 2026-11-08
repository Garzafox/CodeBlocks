import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserFileDownloader } from './browser-file-downloader';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubBrowser(clickThrows = false) {
  const anchor = {
    href: '',
    download: '',
    style: { display: '' },
    click: vi.fn(() => {
      if (clickThrows) throw new Error('blocked');
    }),
    remove: vi.fn(),
  };
  const body = { appendChild: vi.fn() };
  vi.stubGlobal('document', { createElement: () => anchor, body });
  vi.stubGlobal('URL', {
    createObjectURL: () => 'blob:x',
    revokeObjectURL: vi.fn(),
  });
  return { anchor, body };
}

describe('BrowserFileDownloader', () => {
  it('clicks a temporary link that has the file name', () => {
    const { anchor, body } = stubBrowser();
    const result = new BrowserFileDownloader().download(new Blob(['x']), 'a.zip');
    expect(result.ok).toBe(true);
    expect(anchor.download).toBe('a.zip');
    expect(anchor.href).toBe('blob:x');
    expect(body.appendChild).toHaveBeenCalledWith(anchor);
    expect(anchor.click).toHaveBeenCalled();
    expect(anchor.remove).toHaveBeenCalled();
  });

  it('returns a failed error when the browser blocks the click', () => {
    stubBrowser(true);
    const result = new BrowserFileDownloader().download(new Blob(['x']), 'a.zip');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('failed');
  });
});
