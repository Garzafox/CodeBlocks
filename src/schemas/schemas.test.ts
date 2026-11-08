import { describe, expect, it } from 'vitest';
import {
  fibonacciProject,
  projectExamples,
  seedProject,
  serializeProject,
  type Project,
} from '../modeling';
import { makeRun } from '../testing/builders';
import {
  parseCollapsedSections,
  parseProject,
  parseProjectJson,
  parseRunRecord,
  parseRunSummary,
  traceEventSchema,
} from './index';
import { parseWith } from './parse';

const projects: [string, Project][] = [
  ['the seed project', seedProject()],
  ['the fibonacci project', fibonacciProject()],
  ...projectExamples.map((example): [string, Project] => [example.name, example.build()]),
];

describe('parseProjectJson', () => {
  it.each(projects)('loads %s that serializeProject wrote', (_name, project) => {
    const loaded = parseProjectJson(serializeProject(project));
    expect(loaded.ok && loaded.value).toEqual(project);
  });

  it('loads a project that is not inside the { version, project } wrapper', () => {
    const project = seedProject();
    const loaded = parseProjectJson(JSON.stringify(project));
    expect(loaded.ok && loaded.value).toEqual(project);
  });

  it('loads data from before this change: no origin, extra keys, a v1 wrapper', () => {
    const old = JSON.parse(serializeProject(seedProject())) as {
      project: { definitions: Record<string, Record<string, unknown>> };
    };
    for (const def of Object.values(old.project.definitions)) {
      delete def.origin;
      def.futureField = 1;
    }
    const loaded = parseProjectJson(JSON.stringify(old));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    for (const def of Object.values(loaded.value.definitions)) {
      expect(def.origin).toBe('user');
      expect(def).not.toHaveProperty('futureField');
    }
  });

  it('checks the shape before the invariants', () => {
    const broken = JSON.parse(JSON.stringify(seedProject())) as Project;
    const main = broken.definitions['def_main']!;
    if (main.kind !== 'graph') throw new Error('expected a graph');
    // A wrong type is a shape error. A second output node is an invariant error.
    (main.body.nodes[0] as unknown as { x: string }).x = 'left';
    const shape = parseProjectJson(JSON.stringify(broken));
    expect(shape.ok ? null : shape.error.code).toBe('invalid-project');
    expect(shape.ok ? null : shape.error.message).toContain('x');
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['an empty text', ''],
    ['null', 'null'],
    ['an array', '[]'],
    ['an empty object', '{}'],
    [
      'a definition without a kind',
      '{"name":"p","entryDefId":"a","definitions":{"a":{}}}',
    ],
    [
      'a node with an unknown kind',
      JSON.stringify({
        name: 'p',
        entryDefId: 'a',
        definitions: {
          a: {
            id: 'a',
            name: 'main',
            kind: 'graph',
            body: { nodes: [{ id: 'n', kind: 'wat', x: 0, y: 0 }], edges: [] },
          },
        },
      }),
    ],
    [
      'an edge without a target',
      JSON.stringify({
        name: 'p',
        entryDefId: 'a',
        definitions: {
          a: {
            id: 'a',
            name: 'main',
            kind: 'graph',
            body: { nodes: [], edges: [{ id: 'e', from: { node: 'n', port: 'out' } }] },
          },
        },
      }),
    ],
  ])('rejects %s', (_name, text) => {
    const result = parseProjectJson(text);
    expect(result.ok ? null : result.error.code).toBe('invalid-project');
  });

  it('does not let a __proto__ key change Object.prototype', () => {
    const text = `{"name":"p","entryDefId":"a","definitions":{"__proto__":{"polluted":true}}}`;
    parseProjectJson(text);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('parseProject', () => {
  it('returns an invalid-project error for a value that is not an object', () => {
    const result = parseProject(42);
    expect(result.ok ? null : result.error.code).toBe('invalid-project');
  });
});

describe('parseRunRecord', () => {
  it('accepts a run record, and returns what it was given', () => {
    const run = makeRun('r_1', 100);
    const parsed = parseRunRecord(run);
    expect(parsed.ok && parsed.value).toEqual(run);
  });

  it.each([
    ['a missing id', (r: Record<string, unknown>) => delete r.id],
    [
      'a status that does not exist',
      (r: Record<string, unknown>) => (r.status = 'weird'),
    ],
    ['events that are not a list', (r: Record<string, unknown>) => (r.events = 'none')],
    [
      'an event of an unknown type',
      (r: Record<string, unknown>) => (r.events = [{ type: 'x' }]),
    ],
    ['spans that are missing', (r: Record<string, unknown>) => delete r.spans],
    [
      'a damaged project snapshot',
      (r: Record<string, unknown>) => (r.projectSnapshot = {}),
    ],
  ])('rejects a record with %s', (_name, damage) => {
    const run = structuredClone(makeRun('r_1', 100)) as unknown as Record<
      string,
      unknown
    >;
    damage(run);
    expect(parseRunRecord(run).ok).toBe(false);
  });

  it('gives the summary of a record without reading each event', () => {
    const summary = parseRunSummary({ ...makeRun('r_1', 100), events: [1, 2, 3] });
    expect(summary.ok && summary.value).toMatchObject({
      id: 'r_1',
      eventCount: 3,
      resultPreview: '42',
    });
  });

  it('rejects the summary of a damaged record', () => {
    expect(parseRunSummary({ id: 'r_1' }).ok).toBe(false);
    expect(parseRunSummary(null).ok).toBe(false);
  });
});

describe('traceEventSchema', () => {
  it('accepts each event type that the trace runtime writes', () => {
    const base = { seq: 0, t: 0 };
    const where = { callPath: [], defId: 'd', nodeId: 'n' };
    const events = [
      { type: 'node-start', ...base, ...where },
      { type: 'node-end', ...base, ...where },
      {
        type: 'port-value',
        ...base,
        ...where,
        portId: 'out',
        snapshot: { preview: '1', value: 1 },
      },
      {
        type: 'call-enter',
        ...base,
        callPath: [],
        callerNodeId: 'n',
        callerDefId: 'd',
        defId: 'e',
      },
      {
        type: 'call-exit',
        ...base,
        callPath: [],
        callerNodeId: 'n',
        callerDefId: 'd',
        defId: 'e',
      },
      { type: 'log', ...base, level: 'warn', parts: [{ preview: 'x', value: 'x' }] },
      { type: 'error', ...base, message: 'boom' },
    ];
    for (const event of events) {
      expect(parseWith(traceEventSchema, event).ok).toBe(true);
    }
  });

  it('rejects an event with a wrong field', () => {
    expect(parseWith(traceEventSchema, { type: 'log', seq: 'a', t: 0 }).ok).toBe(false);
  });
});

describe('parseCollapsedSections', () => {
  it('accepts a record of booleans', () => {
    expect(parseCollapsedSections({ Math: true })).toEqual({
      ok: true,
      value: { Math: true },
    });
  });

  it('rejects other values', () => {
    for (const value of [null, [], 'x', { Math: 1 }]) {
      expect(parseCollapsedSections(value).ok).toBe(false);
    }
  });
});
