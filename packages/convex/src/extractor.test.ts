import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '@codeblocks/core/analysis';
import { TsModuleScanner } from '@codeblocks/core/analysis/adapters';
import type { Snapshot } from '@codeblocks/core/schema';
import { analyzeConvex, createConvexExtractor } from '.';
import { CONVEX_APP } from './fixture-app';

function snapshotOf(files: Record<string, string>): Snapshot {
  const result = buildSnapshot({
    ref: 'r',
    commit: 'c',
    files: new Map(Object.entries(files)),
    scanner: new TsModuleScanner(),
    extractors: [createConvexExtractor()],
  });
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const short = (id: string): string => id.replace(/^(module|function|table):/, '');

function edgesOf(snapshot: Snapshot, kinds: string[]): string[] {
  return snapshot.edges
    .filter((edge) => kinds.includes(edge.kind))
    .map((edge) => `${short(edge.from)} -${edge.kind}-> ${short(edge.to)}`);
}

describe('Convex functions', () => {
  const snapshot = snapshotOf(CONVEX_APP);
  const functions = snapshot.nodes.flatMap((node) =>
    node.kind === 'function'
      ? [`${node.module}#${node.name} ${node.functionKind} ${node.visibility}`]
      : [],
  );

  it('finds builders, internal builders and custom builders', () => {
    expect(functions).toContain('convex/tasks.ts#list query public');
    expect(functions).toContain('convex/tasks.ts#remove mutation public');
    expect(functions).toContain('convex/tasks.ts#removeAll mutation internal');
    expect(functions).toContain('convex/tasks.ts#ownerOf query internal');
    expect(functions).toContain('convex/audit.ts#record mutation internal');
  });

  it('does not make a function of a plain helper', () => {
    expect(functions.some((name) => name.includes('#archive'))).toBe(false);
  });

  it('makes http functions from httpAction and from inline route handlers', () => {
    expect(functions).toContain('convex/http.ts#ping http public');
    expect(functions).toContain('convex/http.ts#POST /tasks http public');
  });
});

describe('Convex tables', () => {
  const snapshot = snapshotOf(CONVEX_APP);

  it('reads the tables of the schema', () => {
    const tables = snapshot.nodes.filter((n) => n.kind === 'table').map((n) => n.id);
    expect(tables).toEqual(['table:audit', 'table:tasks', 'table:users']);
  });

  it('finds a patch by id through the validator of args', () => {
    expect(edgesOf(snapshot, ['write'])).toContain(
      'convex/tasks.ts#complete -write-> tasks',
    );
  });

  it('finds a delete by a destructured id', () => {
    expect(edgesOf(snapshot, ['write'])).toContain(
      'convex/tasks.ts#remove -write-> tasks',
    );
  });

  it('finds a delete by the id of a document from a query', () => {
    expect(edgesOf(snapshot, ['write'])).toContain(
      'convex/tasks.ts#removeAll -write-> tasks',
    );
  });

  it('finds reads by id, and a read through a field of the schema', () => {
    const reads = edgesOf(snapshot, ['read']);
    expect(reads).toContain('convex/tasks.ts#ownerOf -read-> tasks');
    expect(reads).toContain('convex/tasks.ts#ownerOf -read-> users');
    expect(reads).toContain('convex/tasks.ts#list -read-> tasks');
  });

  it('starts the edge at the module for a plain helper, from the type Id', () => {
    expect(edgesOf(snapshot, ['write'])).toContain('convex/tasks.ts -write-> tasks');
  });

  it('finds an insert by table name', () => {
    expect(edgesOf(snapshot, ['write'])).toContain(
      'convex/audit.ts#record -write-> audit',
    );
  });
});

describe('Convex references', () => {
  const calls = edgesOf(snapshotOf(CONVEX_APP), ['call']);

  it('finds the references of client hooks', () => {
    expect(calls).toContain('src/TaskList.tsx -call-> convex/tasks.ts#list');
    expect(calls).toContain('src/TaskList.tsx -call-> convex/tasks.ts#complete');
  });

  it('ignores a local variable that is named api', () => {
    expect(calls.filter((edge) => edge.includes('nope'))).toEqual([]);
  });

  it('finds the scheduler reference from a function', () => {
    expect(calls).toContain('convex/tasks.ts#complete -call-> convex/audit.ts#record');
  });

  it('starts cron edges at the module, and route edges at the function', () => {
    expect(calls).toContain('convex/crons.ts -call-> convex/tasks.ts#removeAll');
    expect(calls).toContain(
      'convex/http.ts#POST /tasks -call-> convex/tasks.ts#complete',
    );
  });

  it('links a route to the function of an imported handler', () => {
    expect(calls).toContain('convex/http.ts -call-> convex/http.ts#ping');
  });
});

describe('Convex extractor', () => {
  it('is deterministic', () => {
    expect(snapshotOf(CONVEX_APP)).toEqual(snapshotOf(CONVEX_APP));
  });

  it('adds nothing to a code base without Convex', () => {
    const plain = snapshotOf({ 'src/a.ts': 'export const a = 1;' });
    expect(plain.nodes.map((n) => n.kind)).toEqual(['module']);
    expect(plain.edges).toEqual([]);
  });

  it('works with a nested Convex folder and the old call forms', () => {
    const files = {
      'apps/web/convex/m.ts': `
import { mutation } from './_generated/server';
export const f = mutation({ args: {}, handler: async (ctx) => { await ctx.db.insert('t', {}); } });`,
      'apps/web/src/c.ts': `
import { api } from '../convex/_generated/api';
export const ref = api.m.f;`,
    };
    const calls = edgesOf(snapshotOf(files), ['call']);
    expect(calls).toEqual(['apps/web/src/c.ts -call-> apps/web/convex/m.ts#f']);
  });
});

describe('Convex code that is common in real projects', () => {
  const files: Record<string, string> = {
    'convex/schema/people.ts': `
import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export default {
  users: defineTable({ name: v.string() }),
  posts: defineTable({ authorId: v.id('users'), tagIds: v.array(v.id('tags')) }),
  tags: defineTable({ label: v.string() }),
};`,
    'convex/schema.ts': `
import { defineSchema } from 'convex/server';
import people from './schema/people';
export default defineSchema({ ...people });`,
    'convex/base.ts': `
import { mutation as rawMutation, httpAction as rawHttp } from './_generated/server';
import { customMutation } from 'convex-helpers/server/customFunctions';
const instrumented = (builder: unknown, name: string) => builder;
export const mutation = wrap(customMutation(instrumented(rawMutation, 'mutation'), {}));
declare function wrap<T>(value: T): T;
export function httpAction(handler: () => Response, route: string) {
  return rawHttp(handler);
}`,
    'convex/posts.ts': `
import { v } from 'convex/values';
import { mutation, httpAction } from './base';
import type { Id, Doc } from './_generated/dataModel';

const vKey = { postId: v.id('posts') };

export const touch = mutation({
  args: vKey,
  handler: async (ctx, { postId }) => {
    await ctx.db.patch(postId, {});
  },
});

export const viaNormalize = mutation({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId('users', args.text);
    if (id) await ctx.db.delete(id);
  },
});

export const eachTag = mutation({
  args: { postId: v.id('posts') },
  handler: async (ctx, args) => {
    const post = await ctx.db.get(args.postId);
    for (const tagId of post?.tagIds ?? []) await ctx.db.delete(tagId);
    await ctx.db.get(post!.authorId);
  },
});

async function load(ctx: any, id: Id<'posts'>) {
  const post = await ctx.db.get(id);
  return { post };
}

export const viaReturn = mutation({
  args: { id: v.id('posts') },
  handler: async (ctx, args) => {
    const { post } = await load(ctx, args.id);
    await ctx.db.patch(post._id, {});
  },
});

export async function pageOf(ctx: any) {
  const page = await ctx.db.query('tags').paginate({});
  for (const tag of page.page) await ctx.db.delete(tag._id);
}

export const ping = httpAction(async () => new Response('ok'), 'GET /ping');
export type PostDoc = Doc<'posts'>;`,
    'convex/http.ts': `
import { httpRouter } from 'convex/server';
import { ping } from './posts';
const http = httpRouter();
http.route({ path: '/ping', method: 'GET', handler: ping });
export default http;`,
    'src/map.ts': `
import { internal } from '../convex/_generated/api';
export const map = internal.posts;`,
  };
  const snapshot = snapshotOf(files);
  const writes = edgesOf(snapshot, ['write']);

  it('reads tables that are spread into the schema from other files', () => {
    expect(snapshot.nodes.filter((n) => n.kind === 'table').map((n) => n.name)).toEqual([
      'posts',
      'tags',
      'users',
    ]);
  });

  it('follows wrapped builders and a function that returns a builder', () => {
    const names = snapshot.nodes.flatMap((n) => (n.kind === 'function' ? [n.name] : []));
    expect(names).toEqual(['eachTag', 'ping', 'touch', 'viaNormalize', 'viaReturn']);
  });

  it('follows args that are a named object, normalizeId, lists and returned members', () => {
    expect(writes).toContain('convex/posts.ts#touch -write-> posts');
    expect(writes).toContain('convex/posts.ts#viaNormalize -write-> users');
    expect(writes).toContain('convex/posts.ts#eachTag -write-> tags');
    expect(writes).toContain('convex/posts.ts#viaReturn -write-> posts');
    expect(edgesOf(snapshot, ['read'])).toContain(
      'convex/posts.ts#eachTag -read-> users',
    );
  });

  it('follows the page of a paginated query', () => {
    expect(writes).toContain('convex/posts.ts -write-> tags');
  });

  it('is not unresolved for a reference to a whole module', () => {
    const sources = new Map(Object.entries(files));
    const scanned = new TsModuleScanner().scan({ sources, tsconfig: undefined });
    if (!scanned.ok) throw new Error(scanned.error.message);
    const result = analyzeConvex({ program: scanned.value.program, sources });
    expect(result.unresolvedReferences).toEqual([]);
    expect(result.unresolvedTables).toEqual([]);
  });
});

describe('Convex tables from declared types', () => {
  const files: Record<string, string> = {
    'convex/lib.ts': `
import type { Id, Doc } from './_generated/dataModel';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';

type TaskId = Id<'tasks'>;
interface Holder { owner: Id<'users'>; list: ReadonlyArray<Id<'tags'>> }
type Pair = { task: Doc<'tasks'> } & { extra: number };

declare function loadHolder(): Promise<Holder>;
declare function loadPair(): Promise<Pair>;
declare const alias: TaskId | null;

export const a = mutation({
  args: {},
  handler: async (ctx) => {
    await ctx.db.delete(alias!);
    const holder = await loadHolder();
    await ctx.db.get(holder.owner);
    for (const tag of holder.list) await ctx.db.delete(tag);
    const pair = await loadPair();
    await ctx.db.patch(pair.task._id, {});
    const ids = new Set<Id<'users'>>();
    ids.forEach((id) => ctx.db.get(id));
    const docs: Doc<'tags'>[] = [];
    docs.map((doc) => ctx.db.delete(doc._id));
    await ctx.db.get(pair.extra as never);
  },
});

export const b = query({
  args: { maybe: v.optional(v.id('users')), many: v.array(v.id('tags')) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query('tasks').take(3);
    const first = rows.find((row) => row.done);
    await ctx.db.get(args.maybe!);
    return first ? await ctx.db.get(first.ownerId) : null;
  },
});`,
    'convex/schema.ts': `
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
export default defineSchema({
  tasks: defineTable(v.object({ ownerId: v.id('users'), done: v.boolean() })),
  users: defineTable({}),
  tags: defineTable({}),
});`,
  };
  const snapshot = snapshotOf(files);
  const edges = edgesOf(snapshot, ['read', 'write']);

  it('reads ids and documents from annotations, aliases, interfaces and generics', () => {
    expect(edges).toContain('convex/lib.ts#a -write-> tasks');
    expect(edges).toContain('convex/lib.ts#a -read-> users');
    expect(edges).toContain('convex/lib.ts#a -write-> tags');
  });

  it('reads the documents of a find callback and optional validators', () => {
    expect(edges).toContain('convex/lib.ts#b -read-> users');
    expect(edges).toContain('convex/lib.ts#b -read-> tasks');
  });

  it('reports the call whose table is unknown', () => {
    const sources = new Map(Object.entries(files));
    const scanned = new TsModuleScanner().scan({ sources, tsconfig: undefined });
    if (!scanned.ok) throw new Error(scanned.error.message);
    const result = analyzeConvex({ program: scanned.value.program, sources });
    expect(result.unresolvedTables.map((item) => item.text)).toEqual([
      'ctx.db.get(pair.extra as never)',
    ]);
  });
});
