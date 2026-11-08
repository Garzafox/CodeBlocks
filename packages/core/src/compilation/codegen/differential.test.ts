/**
 * Differential test of code generation.
 *
 * A random valid graph runs in two ways:
 *   1. A small graph interpreter (test code only) evaluates the graph by demand,
 *      from the output node. It evaluates a lazy port only when the condition takes it.
 *   2. The generated bundle runs as the worker runs it: transpiled to JavaScript,
 *      built with the AsyncFunction constructor, with a no-op trace.
 * The two results must be equal.
 *
 * What the test covers:
 *   - topological order: node positions and the order of the nodes in the body are random;
 *   - lazy `select` scoping: a `trap` node throws when it runs, and it feeds only
 *     the untaken branch of a `select`. If codegen puts it outside the arrow, the generated
 *     code throws and the interpreter does not;
 *   - async propagation: `lib.delay` makes the graph async, and call sites must `await`;
 *   - calls of a graph definition from another graph definition.
 */

import ts from 'typescript';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { libraryDefinitions } from '../../library';
import type {
  CodeDefinition,
  GraphDefinition,
  DefinitionIndex,
  GraphBody,
  GraphEdge,
  GraphNode,
  Project,
} from '../../modeling';
import { checkAsync } from '../../testing/property';
import { generate } from './index';

// ---------------------------------------------------------------------------
// The definitions of the test
// ---------------------------------------------------------------------------

/** Throws when it runs. It feeds only the untaken branch of a `select`. */
const BOOM: CodeDefinition = {
  id: 'test.boom',
  kind: 'code',
  name: 'boom',
  origin: 'user',
  code: 'export function boom(x: number): number {\n  throw new Error("evaluated an untaken branch " + x);\n}\n',
};

/** A graph definition: inc(x) = x + 1. */
const INC: GraphDefinition = {
  id: 'def_inc',
  kind: 'graph',
  name: 'inc',
  origin: 'user',
  body: {
    nodes: [
      { id: 'i_x', kind: 'input', portName: 'x', declaredType: 'number', x: 0, y: 0 },
      {
        id: 'i_one',
        kind: 'literal',
        literalType: 'number',
        literalValue: 1,
        x: 0,
        y: 90,
      },
      { id: 'i_add', kind: 'call', defId: 'lib.add', x: 200, y: 0 },
      { id: 'i_out', kind: 'output', x: 400, y: 0 },
    ],
    edges: [
      {
        id: 'i_e1',
        from: { node: 'i_x', port: 'out' },
        to: { node: 'i_add', port: 'a' },
      },
      {
        id: 'i_e2',
        from: { node: 'i_one', port: 'out' },
        to: { node: 'i_add', port: 'b' },
      },
      {
        id: 'i_e3',
        from: { node: 'i_add', port: 'out' },
        to: { node: 'i_out', port: 'in' },
      },
    ],
  },
};

function projectOf(body: GraphBody): Project {
  return {
    name: 'differential',
    entryDefId: 'def_main',
    definitions: {
      def_main: { id: 'def_main', kind: 'graph', name: 'main', origin: 'user', body },
      def_inc: INC,
    },
  };
}

function indexFor(project: Project): DefinitionIndex {
  const extra = [BOOM, ...libraryDefinitions];
  return {
    get: (id) => project.definitions[id] ?? extra.find((d) => d.id === id),
    all: () => [...Object.values(project.definitions), ...extra],
  };
}

// ---------------------------------------------------------------------------
// Random graphs
// ---------------------------------------------------------------------------

type Spec =
  | { k: 'lit'; v: number }
  | { k: 'add' | 'sub' | 'mul'; a: number; b: number }
  | { k: 'gt'; a: number; b: number }
  | { k: 'select'; c: number; t: number; e: number }
  | { k: 'trap'; cond: boolean; safe: number }
  | { k: 'delay'; a: number }
  | { k: 'inc'; a: number };

interface Recipe {
  specs: Spec[];
  /** Seeds for the node positions and for the order of the nodes in the body. */
  layout: number;
  shuffle: number;
}

const ref = fc.nat(100);
const arith = fc.constantFrom('add' as const, 'sub' as const, 'mul' as const);
const specArb: fc.Arbitrary<Spec> = fc.oneof(
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant('lit' as const),
      v: fc.integer({ min: -5, max: 9 }),
    }),
  },
  { weight: 3, arbitrary: fc.record({ k: arith, a: ref, b: ref }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('gt' as const), a: ref, b: ref }) },
  {
    weight: 3,
    arbitrary: fc.record({ k: fc.constant('select' as const), c: ref, t: ref, e: ref }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      k: fc.constant('trap' as const),
      cond: fc.boolean(),
      safe: ref,
    }),
  },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('delay' as const), a: ref }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('inc' as const), a: ref }) },
);

const recipeArb: fc.Arbitrary<Recipe> = fc.record({
  specs: fc.array(specArb, { minLength: 1, maxLength: 14 }),
  // Positions and the order of the nodes in the body must not decide the emission order.
  layout: fc.nat(),
  shuffle: fc.nat(),
});

const ARITH_DEF = { add: 'lib.add', sub: 'lib.subtract', mul: 'lib.multiply' } as const;

/** Builds the body from the specs. Each spec refers to earlier nodes only. */
class Builder {
  readonly nodes: GraphNode[] = [];
  readonly edges: GraphEdge[] = [];
  private readonly nums: string[] = [];
  private readonly bools: string[] = [];

  private node(partial: Omit<GraphNode, 'id' | 'x' | 'y'>): string {
    const id = `n${this.nodes.length}`;
    this.nodes.push({ id, x: 0, y: 0, ...partial });
    return id;
  }

  private literal(v: number): string {
    return this.node({ kind: 'literal', literalType: 'number', literalValue: v });
  }

  private call(defId: string, args: Record<string, string>): string {
    const id = this.node({ kind: 'call', defId });
    for (const [port, from] of Object.entries(args)) {
      const edge = {
        id: `e${this.edges.length}`,
        from: { node: from, port: 'out' },
        to: { node: id, port },
      };
      this.edges.push(edge);
    }
    return id;
  }

  /** A numeric node that exists already. Makes a literal when there is none. */
  private num(pick: number): string {
    if (this.nums.length === 0) this.nums.push(this.literal(0));
    return this.nums[pick % this.nums.length];
  }

  private bool(pick: number): string {
    if (this.bools.length === 0) this.bools.push(this.compare(0, 1));
    return this.bools[pick % this.bools.length];
  }

  private compare(a: number, b: number): string {
    return this.call('lib.greaterThan', { a: this.num(a), b: this.num(b) });
  }

  private select(condition: string, then: string, otherwise: string): string {
    return this.call('lib.select', { condition, then, otherwise });
  }

  /** `select` with a literal condition. The untaken branch is a `boom` node that nothing else uses. */
  private trap(cond: boolean, safeNode: string): string {
    const boom = this.call('test.boom', { x: this.literal(1) });
    const condition = this.node({
      kind: 'literal',
      literalType: 'boolean',
      literalValue: cond,
    });
    return this.select(condition, cond ? safeNode : boom, cond ? boom : safeNode);
  }

  add(spec: Spec): void {
    switch (spec.k) {
      case 'lit':
        return void this.nums.push(this.literal(spec.v));
      case 'gt':
        return void this.bools.push(this.compare(spec.a, spec.b));
      case 'select':
        return void this.nums.push(
          this.select(this.bool(spec.c), this.num(spec.t), this.num(spec.e)),
        );
      case 'trap':
        return void this.nums.push(this.trap(spec.cond, this.num(spec.safe)));
      case 'delay':
        return void this.nums.push(
          this.call('lib.delay', { value: this.num(spec.a), ms: this.literal(0) }),
        );
      case 'inc':
        return void this.nums.push(this.call('def_inc', { x: this.num(spec.a) }));
      default:
        return void this.nums.push(
          this.call(ARITH_DEF[spec.k], { a: this.num(spec.a), b: this.num(spec.b) }),
        );
    }
  }

  /** Connect the last numeric node to the output node. */
  finish(): void {
    const last = this.num(this.nums.length - 1);
    const out = this.node({ kind: 'output' });
    this.edges.push({
      id: `e${this.edges.length}`,
      from: { node: last, port: 'out' },
      to: { node: out, port: 'in' },
    });
  }
}

/** A small deterministic number generator. */
function lcg(seed: number): () => number {
  let s = seed + 1;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s >> 4;
  };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = seed + 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function bodyOf(recipe: Recipe): GraphBody {
  const builder = new Builder();
  for (const spec of recipe.specs) builder.add(spec);
  builder.finish();
  const next = lcg(recipe.layout);
  const placed = builder.nodes.map((n) => ({ ...n, x: next() % 400, y: next() % 400 }));
  return {
    nodes: shuffled(placed, recipe.shuffle),
    edges: shuffled(builder.edges, recipe.shuffle + 1),
  };
}

// ---------------------------------------------------------------------------
// The two ways to run a graph
// ---------------------------------------------------------------------------

type Outcome = { value: number | boolean } | { error: string };
type Value = number | boolean;

/** The graph interpreter. It evaluates a node when something needs its value. */
function interpret(body: GraphBody, args: Record<string, Value> = {}): Value {
  const byId = new Map(body.nodes.map((n) => [n.id, n]));
  const source = new Map(
    body.edges.map((e) => [`${e.to.node}:${e.to.port}`, e.from.node]),
  );
  const memo = new Map<string, Value>();
  const input = (id: string, port: string): Value =>
    evaluate(source.get(`${id}:${port}`)!);

  const callDefinition = (node: GraphNode): Value => {
    const a = (): number => input(node.id, 'a') as number;
    const b = (): number => input(node.id, 'b') as number;
    switch (node.defId) {
      case 'lib.add':
        return a() + b();
      case 'lib.subtract':
        return a() - b();
      case 'lib.multiply':
        return a() * b();
      case 'lib.greaterThan':
        return a() > b();
      case 'lib.select':
        return input(node.id, 'condition')
          ? input(node.id, 'then')
          : input(node.id, 'otherwise');
      case 'lib.delay':
        return input(node.id, 'value');
      case 'def_inc':
        return interpret(INC.body, { x: input(node.id, 'x') });
      default:
        throw new Error(`evaluated an untaken branch ${input(node.id, 'x')}`);
    }
  };

  function evaluate(id: string): Value {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const node = byId.get(id)!;
    let value: Value;
    if (node.kind === 'literal') value = node.literalValue as Value;
    else if (node.kind === 'input') value = args[node.portName!];
    else if (node.kind === 'output') value = input(id, 'in');
    else value = callDefinition(node);
    memo.set(id, value);
    return value;
  }

  const output = body.nodes.find((n) => n.kind === 'output')!;
  return evaluate(output.id);
}

function interpreted(body: GraphBody): Outcome {
  try {
    return { value: interpret(body) };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (trace: unknown) => Promise<Value>;

/** The trace API of the worker, with no effect. */
const noTrace = {
  s: () => undefined,
  n: (_d: string, _n: string, v: unknown) => v,
  enterDef: () => undefined,
  exitDef: () => undefined,
  ret: (_d: string, v: unknown) => v,
};

/** Run the bundle as the worker does. */
async function generated(
  project: Project,
): Promise<{ outcome: Outcome; isAsync: boolean }> {
  const result = generate(project, indexFor(project));
  const js = ts.transpileModule(result.bundle, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const program = new AsyncFunction('__t', '"use strict";' + js + '\nreturn main();');
  const isAsync = result.asyncDefs.has(project.entryDefId);
  try {
    return { outcome: { value: await program(noTrace) }, isAsync };
  } catch (error) {
    return { outcome: { error: (error as Error).message }, isAsync };
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const seen = { traps: 0, async: 0, selects: 0, runs: 0 };

describe('codegen against a graph interpreter', () => {
  it('gives the same result for random valid graphs', async () => {
    await checkAsync(
      fc.asyncProperty(recipeArb, async (recipe) => {
        const body = bodyOf(recipe);
        const project = projectOf(body);
        const { outcome, isAsync } = await generated(project);
        expect(outcome).toEqual(interpreted(body));
        seen.runs++;
        if (isAsync) seen.async++;
        seen.traps += recipe.specs.filter((s) => s.k === 'trap').length;
        seen.selects += recipe.specs.filter((s) => s.k === 'select').length;
      }),
      150,
    );
  });

  it('covers lazy branches, async graphs and selects', () => {
    expect(seen.traps).toBeGreaterThan(50);
    expect(seen.selects).toBeGreaterThan(50);
    expect(seen.async).toBeGreaterThan(10);
  });

  it('does not evaluate the untaken branch of a select (fixed case)', async () => {
    const body = bodyOf({
      specs: [
        { k: 'lit', v: 7 },
        { k: 'trap', cond: false, safe: 0 },
      ],
      layout: 0,
      shuffle: 0,
    });
    const { outcome } = await generated(projectOf(body));
    expect(outcome).toEqual({ value: 7 });
  });
});
