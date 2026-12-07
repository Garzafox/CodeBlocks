export const CONVEX_APP: Record<string, string> = {
  'convex/schema.ts': `
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
export default defineSchema({
  users: defineTable({ name: v.string() }),
  tasks: defineTable({ text: v.string(), ownerId: v.id('users') }).index('by_owner', ['ownerId']),
  audit: defineTable({ taskId: v.optional(v.id('tasks')) }),
});`,
  'convex/functions.ts': `
import { mutation as rawMutation, query } from './_generated/server';
import { customMutation } from 'convex-helpers/server/customFunctions';
export const mutation = customMutation(rawMutation, { args: {}, input: async () => ({ ctx: {}, args: {} }) });
export { query };`,
  'convex/tasks.ts': `
import { internalMutation, internalQuery } from './_generated/server';
import { mutation, query } from './functions';
import { internal } from './_generated/api';
import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';

export const list = query({
  args: {},
  handler: async (ctx) => ctx.db.query('tasks').collect(),
});

export const complete = mutation({
  args: { id: v.id('tasks') },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { done: true });
    await ctx.scheduler.runAfter(0, internal.audit.record, { taskId: args.id });
  },
});

export const remove = mutation({
  args: { taskId: v.id('tasks') },
  handler: async (ctx, { taskId }) => {
    await ctx.db.delete(taskId);
  },
});

export const removeAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query('tasks').collect();
    for (const task of all) await ctx.db.delete(task._id);
  },
});

export const ownerOf = internalQuery({
  args: { id: v.id('tasks') },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    return task ? await ctx.db.get(task.ownerId) : null;
  },
});

export async function archive(ctx: { db: any }, id: Id<'tasks'>) {
  await ctx.db.replace('tasks', id, {});
}`,
  'convex/audit.ts': `
import { internalMutation } from './_generated/server';
import { v } from 'convex/values';
export const record = internalMutation({
  args: { taskId: v.id('tasks') },
  handler: async (ctx, args) => {
    await ctx.db.insert('audit', { taskId: args.taskId });
  },
});`,
  'convex/crons.ts': `
import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';
const crons = cronJobs();
crons.interval('clean', { hours: 1 }, internal.tasks.removeAll);
export default crons;`,
  'convex/http.ts': `
import { httpRouter } from 'convex/server';
import { httpAction } from './_generated/server';
import { api } from './_generated/api';
const ping = httpAction(async () => new Response('ok'));
const http = httpRouter();
http.route({ path: '/ping', method: 'GET', handler: ping });
http.route({
  path: '/tasks',
  method: 'POST',
  handler: httpAction(async (ctx) => {
    await ctx.runMutation(api.tasks.complete, { id: 'x' });
    return new Response(null);
  }),
});
export default http;`,
  'src/TaskList.tsx': `
import { useQuery, useMutation } from 'convex/react';
import { api } from '../convex/_generated/api';
export function TaskList() {
  const tasks = useQuery(api.tasks.list, {});
  const complete = useMutation(api.tasks.complete);
  const shadow = (api: { tasks: { nope: number } }) => api.tasks.nope;
  return [tasks, complete, shadow];
}`,
};
