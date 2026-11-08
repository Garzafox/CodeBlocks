import { describe, expect, it, vi } from 'vitest';
import { adapterFail } from '../../modeling';
import { TscTypeService } from './tsc-type-service';

vi.mock('./tsc-libs', () => ({
  loadLibFiles: () =>
    adapterFail('libs-unavailable', 'Unable to load the TypeScript lib files.'),
}));

const spans = { edgeSpans: {}, nodeSpans: {}, outPortPositions: {}, callPositions: {} };

describe('TscTypeService errors', () => {
  it('returns libs-unavailable from update when the lib files are missing', () => {
    const result = new TscTypeService().update([], spans);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('libs-unavailable');
  });

  it('returns libs-unavailable from checkCandidate when the lib files are missing', () => {
    const result = new TscTypeService().checkCandidate([], spans, 'e_1');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('libs-unavailable');
  });
});
