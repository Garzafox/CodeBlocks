/**
 * Contract tests of `ProjectStorage` and `PreferenceStore`.
 * The real adapters and the fakes must all pass them.
 */

import { describe, expect, it } from 'vitest';
import { seedProject } from '@codeblocks/core/modeling';
import type { PreferenceStore, ProjectStorage } from '../ports';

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
    it('returns no collapsed section when nothing is saved', () => {
      expect(create().loadCollapsedSections()).toEqual({ ok: true, value: {} });
    });

    it('returns the sections that it saved', () => {
      const store = create();
      expect(store.saveCollapsedSections({ Math: true, Logic: false }).ok).toBe(true);
      expect(store.loadCollapsedSections()).toEqual({
        ok: true,
        value: { Math: true, Logic: false },
      });
    });

    it('replaces the sections at each save', () => {
      const store = create();
      store.saveCollapsedSections({ Math: true });
      store.saveCollapsedSections({ Logic: true });
      expect(store.loadCollapsedSections()).toEqual({ ok: true, value: { Logic: true } });
    });
  });
}
