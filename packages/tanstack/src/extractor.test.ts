import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '@codeblocks/core/analysis';
import { TsModuleScanner } from '@codeblocks/core/analysis/adapters';
import type { Snapshot } from '@codeblocks/core/schema';
import { createConvexExtractor } from '@codemap/convex';
import { createTanstackExtractor } from '.';

const APP: Record<string, string> = {
  'src/routes/__root.tsx': `
import { createRootRoute, Outlet } from '@tanstack/react-router';
export const Route = createRootRoute({ component: Outlet });`,
  'src/routes/index.tsx': `
import { createFileRoute } from '@tanstack/react-router';
import { TaskList } from '../components/TaskList';
export const Route = createFileRoute('/')({ component: TaskList });`,
  'src/routes/tasks.$taskId.tsx': `
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { TaskDetail } from '../components/TaskDetail';
const load = createServerFn({ method: 'GET' }).handler(async () => 1);
export const Route = createFileRoute('/tasks/$taskId')({
  loader: () => load(),
  component: TaskDetail,
});`,
  'src/routes/about.tsx': `
import { createFileRoute as route } from '@tanstack/react-router';
export const Route = route('/about')({ component: () => null });`,
  'src/routes/about.lazy.tsx': `
import { createLazyFileRoute } from '@tanstack/react-router';
export const Route = createLazyFileRoute('/about')({ component: () => null });`,
  'src/routes/posts/$postId.tsx': `
import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute()({ component: () => null });`,
  'src/routes/unrelated.ts': `
export const createFileRoute = (path: string) => path;
export const Route = createFileRoute('/not-a-route');`,
  'src/components/TaskList.tsx': `
import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
export function TaskList() {
  return useQuery(api.tasks.list, {});
}`,
  'src/components/TaskDetail.tsx': `
import { useMutation } from 'convex/react';
import { api } from '../../convex/_generated/api';
export function TaskDetail() {
  return useMutation(api.tasks.complete);
}`,
  'convex/tasks.ts': `
import { mutation, query } from './_generated/server';
import { v } from 'convex/values';
export const list = query({ args: {}, handler: async (ctx) => ctx.db.query('tasks').collect() });
export const complete = mutation({
  args: { id: v.id('tasks') },
  handler: async (ctx, args) => { await ctx.db.patch(args.id, { done: true }); },
});`,
  'convex/schema.ts': `
import { defineSchema, defineTable } from 'convex/server';
export default defineSchema({ tasks: defineTable({}) });`,
};

function snapshotOf(files: Record<string, string>, withConvex = true): Snapshot {
  const result = buildSnapshot({
    ref: 'r',
    commit: 'c',
    files: new Map(Object.entries(files)),
    scanner: new TsModuleScanner(),
    extractors: [
      createTanstackExtractor(),
      ...(withConvex ? [createConvexExtractor()] : []),
    ],
  });
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function reachable(snapshot: Snapshot, from: string): Set<string> {
  const seen = new Set([from]);
  const queue = [from];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    for (const edge of snapshot.edges) {
      if (edge.from === id && !seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
  }
  return seen;
}

describe('TanStack Start routes', () => {
  const snapshot = snapshotOf(APP);
  const routes = snapshot.nodes.flatMap((n) => (n.kind === 'route' ? [n] : []));

  it('finds file routes from the path argument', () => {
    expect(routes.map((r) => r.path)).toEqual([
      '/',
      '/about',
      '/posts/$postId',
      '/tasks/$taskId',
    ]);
  });

  it('takes the path from the file name when the argument is empty', () => {
    expect(routes.find((r) => r.module === 'src/routes/posts/$postId.tsx')?.path).toBe(
      '/posts/$postId',
    );
  });

  it('does not take the root route and does not take a function with the same name', () => {
    expect(routes.some((r) => r.module.includes('__root'))).toBe(false);
    expect(routes.some((r) => r.module.includes('unrelated'))).toBe(false);
  });

  it('links a route to each module that declares it, also a lazy route', () => {
    const about = snapshot.edges
      .filter((e) => e.from === 'route:/about')
      .map((e) => e.to);
    expect(about).toEqual([
      'module:src/routes/about.lazy.tsx',
      'module:src/routes/about.tsx',
    ]);
  });

  it('shows route, component, Convex function and table', () => {
    const seen = reachable(snapshot, 'route:/');
    expect(seen).toContain('module:src/components/TaskList.tsx');
    expect(seen).toContain('function:convex/tasks.ts#list');
    expect(seen).toContain('table:tasks');
  });

  it('shows a patch by id from a route that has a loader', () => {
    const seen = reachable(snapshot, 'route:/tasks/$taskId');
    expect(seen).toContain('function:convex/tasks.ts#complete');
    expect(
      snapshot.edges.some(
        (e) =>
          e.kind === 'write' && e.to === 'table:tasks' && e.from.endsWith('#complete'),
      ),
    ).toBe(true);
  });

  it('works without the Convex extractor, and is deterministic', () => {
    const alone = snapshotOf(APP, false);
    expect(alone.nodes.filter((n) => n.kind === 'route')).toHaveLength(4);
    expect(alone.nodes.some((n) => n.kind === 'function')).toBe(false);
    expect(snapshotOf(APP)).toEqual(snapshot);
  });

  it('adds nothing to a code base without routes', () => {
    const plain = snapshotOf({ 'src/a.ts': 'export const a = 1;' });
    expect(plain.nodes.map((n) => n.kind)).toEqual(['module']);
  });
});
