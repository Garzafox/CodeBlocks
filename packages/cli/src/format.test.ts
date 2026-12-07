import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type Diff } from '@codeblocks/core/schema';
import { formatDiff, LIST_LIMIT } from './format';

const emptyDiff: Diff = {
  schemaVersion: SCHEMA_VERSION,
  kind: 'diff',
  base: { ref: 'a', commit: '1' },
  head: { ref: 'b', commit: '2' },
  modules: { added: [], removed: [], moved: [] },
  moveGroups: [],
  areaMoves: [],
  areaChanges: [],
  areaEdges: { added: [], removed: [], changed: [] },
  externals: [],
  functions: { added: [], removed: [], moved: [] },
};

describe('formatDiff', () => {
  it('limits a long list and tells how many items it left out', () => {
    const moveGroups = Array.from({ length: LIST_LIMIT + 5 }, (_, i) => ({
      from: `a${i}/`,
      to: `b${i}/`,
      count: 1,
    }));
    const text = formatDiff({ ...emptyDiff, moveGroups });
    expect(text.split('\n').filter((l) => l.includes(' -> '))).toHaveLength(LIST_LIMIT);
    expect(text).toContain('... and 5 more');
  });

  it('prints no section for an empty list', () => {
    const text = formatDiff(emptyDiff);
    expect(text).not.toContain('moves:');
    expect(text).toContain('modules +0 -0 moved 0 (shims 0)');
  });
});
