/**
 * Contract tests of `ProjectStorage`, `PreferenceStore` and `ProjectExporter`.
 * The real adapters and the fakes must all pass them.
 */

import { describe, expect, it } from 'vitest';
import { seedProject, type ProjectExporter } from '../../modeling';
import type { PreferenceStore, ProjectStorage } from '../../editor';

export function projectStorageContract(name: string, create: () => ProjectStorage): void {
  describe(`${name} follows the ProjectStorage contract`, () => {
    it('loads null when nothing is saved', () => {
      expect(create().load()).toEqual({ ok: true, value: null });
    });

    it('loads the project that it saved', () => {
      const storage = create();
      const project = seedProject();
      expect(storage.save(project).ok).toBe(true);
      expect(storage.load()).toEqual({ ok: true, value: project });
    });
  });
}

export function preferenceStoreContract(
  name: string,
  create: () => PreferenceStore,
): void {
  describe(`${name} follows the PreferenceStore contract`, () => {
    it('returns undefined for a key without a value', () => {
      expect(create().get('missing')).toEqual({ ok: true, value: undefined });
    });

    it('returns the value that it saved', () => {
      const store = create();
      expect(store.set('k', { a: true }).ok).toBe(true);
      expect(store.get('k')).toEqual({ ok: true, value: { a: true } });
    });

    it('keeps the keys apart', () => {
      const store = create();
      store.set('a', 1);
      store.set('b', 2);
      expect(store.get('a')).toEqual({ ok: true, value: 1 });
      expect(store.get('b')).toEqual({ ok: true, value: 2 });
    });
  });
}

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
