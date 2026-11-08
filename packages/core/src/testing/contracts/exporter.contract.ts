/**
 * Contract test of `ProjectExporter`.
 * The real adapter and the fake must both pass it.
 */

import { describe, expect, it } from 'vitest';
import type { ProjectExporter } from '../../modeling';

export function projectExporterContract(
  name: string,
  create: () => ProjectExporter,
): void {
  describe(`${name} follows the ProjectExporter contract`, () => {
    it('returns a zip blob that is not empty', () => {
      const result = create().exportZip(
        [{ path: 'main.ts', content: 'main();\n' }],
        '{"name":"x"}',
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.type).toBe('application/zip');
      expect(result.value.size).toBeGreaterThan(0);
    });
  });
}
