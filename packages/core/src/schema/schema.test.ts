import { describe, expect, it } from 'vitest';
import {
  parseAreaConfig,
  parseAreaMap,
  parseSnapshot,
  SCHEMA_VERSION,
  type Snapshot,
} from '.';

const snapshot: Snapshot = {
  schemaVersion: SCHEMA_VERSION,
  kind: 'snapshot',
  ref: 'main',
  commit: 'abc',
  nodes: [
    {
      id: 'module:a.ts',
      kind: 'module',
      path: 'a.ts',
      loc: 3,
      exports: 1,
      reexports: [],
    },
    { id: 'external:fflate', kind: 'external', name: 'fflate' },
    { id: 'table:posts', kind: 'table', name: 'posts' },
  ],
  edges: [{ from: 'module:a.ts', to: 'external:fflate', kind: 'import', via: 'static' }],
};

describe('snapshot document', () => {
  it('keeps a snapshot through JSON', () => {
    const parsed = parseSnapshot(JSON.stringify(snapshot));
    expect(parsed).toEqual({ ok: true, value: snapshot });
  });

  it('rejects another schema version and asks the user to run Codemap again', () => {
    const parsed = parseSnapshot(JSON.stringify({ ...snapshot, schemaVersion: 2 }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.message).toContain('Run Codemap again');
  });

  it('ignores a field that it does not know', () => {
    const parsed = parseSnapshot(JSON.stringify({ ...snapshot, future: true }));
    expect(parsed.ok).toBe(true);
  });

  it('rejects a node kind that it does not know', () => {
    const bad = { ...snapshot, nodes: [{ id: 'x', kind: 'planet' }] };
    expect(parseSnapshot(JSON.stringify(bad)).ok).toBe(false);
  });

  it('rejects text that is not JSON', () => {
    expect(parseSnapshot('{').ok).toBe(false);
  });
});

describe('area config', () => {
  const config = { schemaVersion: 1, areas: [{ glob: 'convex/**', area: 'convex' }] };

  it('accepts a valid config', () => {
    expect(parseAreaConfig(JSON.stringify(config)).ok).toBe(true);
  });

  it('rejects an unknown key, so a unknown key does not pass', () => {
    const parsed = parseAreaConfig(JSON.stringify({ ...config, extra: true }));
    expect(parsed.ok).toBe(false);
  });

  it('rejects an area name with an empty segment', () => {
    for (const area of ['', 'a//b', '/a', 'a/']) {
      const bad = { ...config, areas: [{ glob: 'x/**', area }] };
      expect(parseAreaConfig(JSON.stringify(bad)).ok, area).toBe(false);
    }
  });
});

describe('area map', () => {
  it('keeps an area map through JSON', () => {
    const map = {
      schemaVersion: 1,
      kind: 'area-map',
      modules: [{ path: 'a.ts', area: '(root)' }],
    };
    expect(parseAreaMap(JSON.stringify(map))).toEqual({ ok: true, value: map });
  });
});
