import { describe, expect, it } from 'vitest';
import { TsModuleScanner } from '@codeblocks/core/analysis/adapters';
import { analyzeConvex } from '.';
import { CONVEX_APP } from './fixture-app';

function analyze(files: Record<string, string>) {
  const sources = new Map(Object.entries(files));
  const scanned = new TsModuleScanner().scan({ sources, tsconfig: undefined });
  if (!scanned.ok) throw new Error(scanned.error.message);
  return analyzeConvex({ program: scanned.value.program, sources });
}

describe('analyzeConvex', () => {
  it('resolves every reference and every table of the fixture', () => {
    const result = analyze(CONVEX_APP);
    expect(result.unresolvedReferences).toEqual([]);
    expect(result.unresolvedTables).toEqual([]);
  });

  it('reports a reference to a function that does not exist', () => {
    const result = analyze({
      ...CONVEX_APP,
      'src/Bad.tsx': `import { api } from '../convex/_generated/api'; export const r = api.tasks.missing;`,
    });
    expect(result.unresolvedReferences).toEqual([
      { path: 'src/Bad.tsx', text: 'api.tasks.missing' },
    ]);
  });

  it('reports a write whose table is unknown', () => {
    const result = analyze({
      'convex/m.ts': `
import { mutation } from './_generated/server';
export const f = mutation({ args: {}, handler: async (ctx, args) => { await ctx.db.patch(args.id, {}); } });`,
    });
    expect(result.unresolvedTables).toEqual([
      { path: 'convex/m.ts', text: 'ctx.db.patch(args.id, {})' },
    ]);
  });
});
