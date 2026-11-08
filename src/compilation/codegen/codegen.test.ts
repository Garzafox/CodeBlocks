import { describe, expect, it } from 'vitest';
import { generate } from './index';
import {
  seedProject,
  fibonacciProject,
  type Definition,
  type DefinitionIndex,
  type GraphBody,
  type Project,
} from '../../modeling';
import { libraryDefinitions } from '../../library';

function indexFor(project: Project): DefinitionIndex {
  return {
    get: (id) => project.definitions[id] ?? libraryDefinitions.find((d) => d.id === id),
    all: () => [...Object.values(project.definitions), ...libraryDefinitions],
  };
}

function projectWith(body: GraphBody, extra: Definition[] = []): Project {
  const project: Project = {
    name: 'test',
    entryDefId: 'def_main',
    definitions: {
      def_main: {
        id: 'def_main',
        kind: 'graph',
        name: 'main',
        origin: 'user',
        body,
      },
    },
  };
  for (const d of extra) project.definitions[d.id] = d;
  return project;
}

const fileOf = (result: ReturnType<typeof generate>, path: string) => {
  const f = result.files.find((x) => x.path === path);
  expect(f, `missing generated file ${path}`).toBeDefined();
  return f!;
};

describe('seed project', () => {
  const project = seedProject();
  const result = generate(project, indexFor(project));

  it('emits main + double + used library files and an entry', () => {
    const paths = result.files.map((f) => f.path);
    expect(paths).toContain('main.ts');
    expect(paths).toContain('definitions/main.ts');
    expect(paths).toContain('definitions/double.ts');
    expect(paths).toContain('definitions/map.ts');
    expect(paths).toContain('definitions/sum.ts');
    expect(paths).toContain('definitions/log.ts');
    expect(paths).toContain('definitions/multiply.ts');
    // Unused library defs get no file.
    expect(paths).not.toContain('definitions/add.ts');
  });

  it('generates readable dataflow code for main', () => {
    const main = fileOf(result, 'definitions/main.ts').content;
    expect(main).toContain("import { double } from './double';");
    expect(main).toContain("import { map } from './map';");
    expect(main).toContain('export function main() {');
    expect(main).toContain('const v_n_nums = [1,2,3,4,5];');
    expect(main).toContain('const v_n_dblref = double;');
    expect(main).toContain('const v_n_map = map(v_n_nums, v_n_dblref);');
    expect(main).toContain('const v_n_sum = sum(v_n_map);');
    expect(main).toContain('const v_n_log = log(v_n_sum, undefined);');
    expect(main).toContain('return v_n_log;');
  });

  it('generates double with its parameter and return', () => {
    const double = fileOf(result, 'definitions/double.ts').content;
    expect(double).toContain('export function double(x: number) {');
    expect(double).toContain('const v_n_mul = multiply(x, v_n_two);');
    expect(double).toContain('return v_n_mul;');
  });

  it('reports spans that slice to the emitted text', () => {
    const main = fileOf(result, 'definitions/main.ts').content;
    const mapSpan = result.spans.nodeSpans['def_main:n_map'];
    expect(mapSpan.path).toBe('definitions/main.ts');
    expect(main.slice(mapSpan.start, mapSpan.start + mapSpan.length)).toBe(
      'const v_n_map = map(v_n_nums, v_n_dblref);',
    );
    expect(main.slice(0, mapSpan.start).split('\n').length - 1).toBe(mapSpan.line);

    const e3 = result.spans.edgeSpans['e_3']; // map.out -> sum.items
    expect(main.slice(e3.start, e3.start + e3.length)).toBe('v_n_map');

    const outPos = result.spans.outPortPositions['def_main:n_map'];
    expect(main.slice(outPos.pos, outPos.pos + 'v_n_map'.length)).toBe('v_n_map');

    const callPos = result.spans.callPositions['def_main:n_map'];
    expect(main.slice(callPos.pos, callPos.pos + 3)).toBe('map');

    // Input node position points at the parameter name.
    const double = fileOf(result, 'definitions/double.ts').content;
    const xPos = result.spans.outPortPositions['def_double:n_x'];
    expect(double.slice(xPos.pos, xPos.pos + 1)).toBe('x');
  });

  it('is deterministic and only flags the optional log label as fine', () => {
    const again = generate(project, indexFor(project));
    expect(again.files).toEqual(result.files);
    expect(again.bundle).toBe(result.bundle);
    // log's `label?` is optional — no problem reported for it.
    expect(result.problems).toEqual([]);
  });

  it('instruments the bundle with __t calls and no module syntax', () => {
    expect(result.bundle).not.toMatch(/^import\s/m);
    expect(result.bundle).not.toMatch(/^export\s/m);
    expect(result.bundle).toContain('__t.enterDef("def_main");');
    expect(result.bundle).toContain('__t.s("def_main", "n_map");');
    expect(result.bundle).toContain(
      'const v_n_map = __t.n("def_main", "n_map", map(v_n_nums, v_n_dblref));',
    );
    expect(result.bundle).toContain(
      'return __t.n("def_main", "n_out", __t.ret("def_main", v_n_log));',
    );
    // Dependency order: double (callee) is declared before main (caller).
    expect(result.bundle.indexOf('function double(')).toBeLessThan(
      result.bundle.indexOf('function main('),
    );
    // Code definitions are not instrumented internally.
    expect(result.bundle).toContain('function multiply(a: number, b: number): number {');
  });
});

describe('lazy select scoping', () => {
  // cond ? (x + 1) : 0 — `add` feeds ONLY the then-branch, `zero` only the
  // otherwise-branch; both must be emitted inside their thunks.
  const body: GraphBody = {
    nodes: [
      {
        id: 'n_cond',
        kind: 'literal',
        literalType: 'boolean',
        literalValue: true,
        x: 0,
        y: 0,
      },
      {
        id: 'n_x',
        kind: 'literal',
        literalType: 'number',
        literalValue: 41,
        x: 0,
        y: 10,
      },
      {
        id: 'n_one',
        kind: 'literal',
        literalType: 'number',
        literalValue: 1,
        x: 0,
        y: 20,
      },
      { id: 'n_add', kind: 'call', defId: 'lib.add', x: 10, y: 10 },
      {
        id: 'n_zero',
        kind: 'literal',
        literalType: 'number',
        literalValue: 0,
        x: 0,
        y: 30,
      },
      { id: 'n_sel', kind: 'call', defId: 'lib.select', x: 20, y: 20 },
      { id: 'n_out', kind: 'output', x: 30, y: 20 },
    ],
    edges: [
      { id: 'e_a', from: { node: 'n_x', port: 'out' }, to: { node: 'n_add', port: 'a' } },
      {
        id: 'e_b',
        from: { node: 'n_one', port: 'out' },
        to: { node: 'n_add', port: 'b' },
      },
      {
        id: 'e_c',
        from: { node: 'n_cond', port: 'out' },
        to: { node: 'n_sel', port: 'condition' },
      },
      {
        id: 'e_t',
        from: { node: 'n_add', port: 'out' },
        to: { node: 'n_sel', port: 'then' },
      },
      {
        id: 'e_o',
        from: { node: 'n_zero', port: 'out' },
        to: { node: 'n_sel', port: 'otherwise' },
      },
      {
        id: 'e_r',
        from: { node: 'n_sel', port: 'out' },
        to: { node: 'n_out', port: 'in' },
      },
    ],
  };
  const project = projectWith(body);
  const result = generate(project, indexFor(project));
  const main = fileOf(result, 'definitions/main.ts').content;

  it('emits branch-only nodes inside their thunks', () => {
    expect(main).toContain('const v_n_add = add(v_n_x, v_n_one);');
    // add's const lives inside the then-thunk…
    const thunk =
      /select\(v_n_cond, \(\) => \{\n([\s\S]*?)\n\s*return v_n_add;\n\s*\}, /.exec(main);
    expect(thunk, `no lazy thunk in:\n${main}`).not.toBeNull();
    expect(thunk![1]).toContain('const v_n_add =');
    // …and NOT in the root body before select. Same for every node that only
    // feeds a branch (x, one, zero).
    const beforeSelect = main.slice(0, main.indexOf('select('));
    expect(beforeSelect).not.toContain('const v_n_add');
    expect(beforeSelect).not.toContain('const v_n_x');
    expect(beforeSelect).not.toContain('const v_n_zero');
  });

  it('hoists nodes shared with the root scope', () => {
    // Change the edges: x also feeds the output-adjacent log… simpler: x feeds both
    // add (then-branch) and select's condition? condition is boolean; use a
    // second consumer at root: make x ALSO the otherwise value.
    const shared: GraphBody = JSON.parse(JSON.stringify(body));
    shared.edges = shared.edges.filter((e) => e.id !== 'e_o');
    shared.edges.push({
      id: 'e_o2',
      from: { node: 'n_x', port: 'out' },
      to: { node: 'n_sel', port: 'otherwise' },
    });
    shared.nodes = shared.nodes.filter((n) => n.id !== 'n_zero');
    const p2 = projectWith(shared);
    const r2 = generate(p2, indexFor(p2));
    const m2 = fileOf(r2, 'definitions/main.ts').content;
    // x is consumed by both branches → LCA is the select's own scope (root).
    const beforeSelect = m2.slice(0, m2.indexOf('select('));
    expect(beforeSelect).toContain('const v_n_x = 41;');
    expect(m2).toContain('() => v_n_x');
  });

  it('maps edge spans onto the thunk arguments', () => {
    const eT = result.spans.edgeSpans['e_t'];
    const text = main.slice(eT.start, eT.start + eT.length);
    expect(text.startsWith('() => {')).toBe(true);
    expect(text).toContain('return v_n_add;');
    const eO = result.spans.edgeSpans['e_o'];
    const oText = main.slice(eO.start, eO.start + eO.length);
    expect(oText.startsWith('() => {')).toBe(true);
    expect(oText).toContain('return v_n_zero;');
  });
});

describe('async propagation', () => {
  const body: GraphBody = {
    nodes: [
      { id: 'n_v', kind: 'literal', literalType: 'number', literalValue: 7, x: 0, y: 0 },
      {
        id: 'n_ms',
        kind: 'literal',
        literalType: 'number',
        literalValue: 5,
        x: 0,
        y: 10,
      },
      { id: 'n_delay', kind: 'call', defId: 'lib.delay', x: 10, y: 0 },
      { id: 'n_out', kind: 'output', x: 20, y: 0 },
    ],
    edges: [
      {
        id: 'e_1',
        from: { node: 'n_v', port: 'out' },
        to: { node: 'n_delay', port: 'value' },
      },
      {
        id: 'e_2',
        from: { node: 'n_ms', port: 'out' },
        to: { node: 'n_delay', port: 'ms' },
      },
      {
        id: 'e_3',
        from: { node: 'n_delay', port: 'out' },
        to: { node: 'n_out', port: 'in' },
      },
    ],
  };
  const project = projectWith(body);
  const result = generate(project, indexFor(project));

  it('marks the entry async, awaits the call, and adjusts main.ts', () => {
    expect(result.asyncDefs.has('def_main')).toBe(true);
    const main = fileOf(result, 'definitions/main.ts').content;
    expect(main).toContain('export async function main() {');
    expect(main).toContain('const v_n_delay = await delay(v_n_v, v_n_ms);');
    expect(fileOf(result, 'main.ts').content).toContain('void main();');
  });

  it('hoists async calls out of lazy branches', () => {
    const lazyAsync: GraphBody = {
      nodes: [
        {
          id: 'n_cond',
          kind: 'literal',
          literalType: 'boolean',
          literalValue: false,
          x: 0,
          y: 0,
        },
        {
          id: 'n_v',
          kind: 'literal',
          literalType: 'number',
          literalValue: 7,
          x: 0,
          y: 5,
        },
        {
          id: 'n_ms',
          kind: 'literal',
          literalType: 'number',
          literalValue: 5,
          x: 0,
          y: 10,
        },
        { id: 'n_delay', kind: 'call', defId: 'lib.delay', x: 10, y: 0 },
        {
          id: 'n_zero',
          kind: 'literal',
          literalType: 'number',
          literalValue: 0,
          x: 0,
          y: 20,
        },
        { id: 'n_sel', kind: 'call', defId: 'lib.select', x: 20, y: 0 },
        { id: 'n_out', kind: 'output', x: 30, y: 0 },
      ],
      edges: [
        {
          id: 'e_1',
          from: { node: 'n_v', port: 'out' },
          to: { node: 'n_delay', port: 'value' },
        },
        {
          id: 'e_2',
          from: { node: 'n_ms', port: 'out' },
          to: { node: 'n_delay', port: 'ms' },
        },
        {
          id: 'e_c',
          from: { node: 'n_cond', port: 'out' },
          to: { node: 'n_sel', port: 'condition' },
        },
        {
          id: 'e_t',
          from: { node: 'n_delay', port: 'out' },
          to: { node: 'n_sel', port: 'then' },
        },
        {
          id: 'e_o',
          from: { node: 'n_zero', port: 'out' },
          to: { node: 'n_sel', port: 'otherwise' },
        },
        {
          id: 'e_r',
          from: { node: 'n_sel', port: 'out' },
          to: { node: 'n_out', port: 'in' },
        },
      ],
    };
    const p = projectWith(lazyAsync);
    const r = generate(p, indexFor(p));
    const m = fileOf(r, 'definitions/main.ts').content;
    // The await happens at the root, before select; the thunk just references it.
    const beforeSelect = m.slice(0, m.indexOf('select('));
    expect(beforeSelect).toContain('const v_n_delay = await delay(v_n_v, v_n_ms);');
    expect(m).toContain('() => v_n_delay');
  });
});

describe('problems', () => {
  it('flags unconnected required inputs and emits undefined', () => {
    const body: GraphBody = {
      nodes: [
        {
          id: 'n_a',
          kind: 'literal',
          literalType: 'number',
          literalValue: 1,
          x: 0,
          y: 0,
        },
        { id: 'n_add', kind: 'call', defId: 'lib.add', x: 10, y: 0 },
        { id: 'n_out', kind: 'output', x: 20, y: 0 },
      ],
      edges: [
        {
          id: 'e_1',
          from: { node: 'n_a', port: 'out' },
          to: { node: 'n_add', port: 'a' },
        },
        {
          id: 'e_2',
          from: { node: 'n_add', port: 'out' },
          to: { node: 'n_out', port: 'in' },
        },
      ],
    };
    const p = projectWith(body);
    const r = generate(p, indexFor(p));
    const m = fileOf(r, 'definitions/main.ts').content;
    expect(m).toContain('const v_n_add = add(v_n_a, undefined);');
    expect(r.problems).toContainEqual({
      defId: 'def_main',
      nodeId: 'n_add',
      message: 'Input “b” is not connected',
    });
  });

  it('flags a disconnected output', () => {
    const p = projectWith({
      nodes: [{ id: 'n_out', kind: 'output', x: 0, y: 0 }],
      edges: [],
    });
    const r = generate(p, indexFor(p));
    expect(fileOf(r, 'definitions/main.ts').content).toContain('return undefined;');
    expect(r.problems.some((x) => x.message === 'Output is not connected')).toBe(true);
  });

  it('flags unknown definitions', () => {
    const p = projectWith({
      nodes: [
        { id: 'n_c', kind: 'call', defId: 'lib.nope', x: 0, y: 0 },
        { id: 'n_out', kind: 'output', x: 10, y: 0 },
      ],
      edges: [
        {
          id: 'e_1',
          from: { node: 'n_c', port: 'out' },
          to: { node: 'n_out', port: 'in' },
        },
      ],
    });
    const r = generate(p, indexFor(p));
    expect(fileOf(r, 'definitions/main.ts').content).toContain(
      'const v_n_c = undefined;',
    );
    expect(r.problems.some((x) => x.message === 'Unknown definition')).toBe(true);
  });
});

describe('user code definitions', () => {
  it('emits them verbatim in files and stripped in the bundle', () => {
    const square: Definition = {
      id: 'def_sq',
      kind: 'code',
      name: 'square',
      origin: 'user',
      code: 'export function square(x: number): number {\n  return x * x;\n}\n',
    };
    const p = projectWith(
      {
        nodes: [
          {
            id: 'n_v',
            kind: 'literal',
            literalType: 'number',
            literalValue: 3,
            x: 0,
            y: 0,
          },
          { id: 'n_sq', kind: 'call', defId: 'def_sq', x: 10, y: 0 },
          { id: 'n_out', kind: 'output', x: 20, y: 0 },
        ],
        edges: [
          {
            id: 'e_1',
            from: { node: 'n_v', port: 'out' },
            to: { node: 'n_sq', port: 'x' },
          },
          {
            id: 'e_2',
            from: { node: 'n_sq', port: 'out' },
            to: { node: 'n_out', port: 'in' },
          },
        ],
      },
      [square],
    );
    const r = generate(p, indexFor(p));
    expect(fileOf(r, 'definitions/square.ts').content).toContain(
      'export function square(x: number): number {',
    );
    expect(r.bundle).toContain('function square(x: number): number {');
    expect(r.bundle).not.toContain('export function square');
    // Unreachable-from-entry user defs still get files.
    const p2 = projectWith(
      { nodes: [{ id: 'n_out', kind: 'output', x: 0, y: 0 }], edges: [] },
      [square],
    );
    const r2 = generate(p2, indexFor(p2));
    expect(r2.files.some((f) => f.path === 'definitions/square.ts')).toBe(true);
  });
});

describe('recursion', () => {
  const project = fibonacciProject();
  const result = generate(project, indexFor(project));
  const fib = () => fileOf(result, 'definitions/fib.ts').content;

  it('emits the declared return type and a self-call, with no self-import', () => {
    expect(fib()).toContain('export function fib(n: number): number {');
    expect(fib()).toContain('const v_n_rec1 = fib(v_n_sub1);');
    expect(fib()).toContain('const v_n_rec2 = fib(v_n_sub2);');
    // A function is already in scope in its own file.
    expect(fib()).not.toContain("from './fib'");
  });

  it('keeps both recursive calls inside the lazy branch', () => {
    // This is what makes the base case able to stop the recursion: nothing in
    // the `otherwise` thunk runs unless the condition selects it.
    const thunk = fib().slice(fib().indexOf('() => {'), fib().indexOf('return v_n_add;'));
    expect(thunk).toContain('fib(v_n_sub1)');
    expect(thunk).toContain('fib(v_n_sub2)');
    expect(fib()).toContain('select(v_n_base, () => n, () => {');
  });

  it('reports no problems and stays deterministic', () => {
    expect(result.problems).toEqual([]);
    const again = generate(project, indexFor(project));
    expect(again.files).toEqual(result.files);
    expect(again.bundle).toBe(result.bundle);
  });

  it('omits the annotation when none is set, without calling it a problem', () => {
    // Whether a recursive body is inferable is the type service's call, not a
    // structural one — codegen just emits what the definition declares.
    const p = fibonacciProject();
    const def = p.definitions['def_fib'];
    if (def.kind === 'graph') delete def.returnType;
    const r = generate(p, indexFor(p));
    expect(fileOf(r, 'definitions/fib.ts').content).toContain(
      'export function fib(n: number) {',
    );
    expect(r.problems).toEqual([]);
  });

  it('handles mutual recursion between two definitions', () => {
    // isEven(n) = n === 0 ? true : isOdd(n - 1), and vice versa.
    const parity = (name: string, other: string, base: boolean): Definition => ({
      id: `def_${name}`,
      kind: 'graph',
      name,
      origin: 'user',
      returnType: 'boolean',
      body: {
        nodes: [
          { id: 'n_n', kind: 'input', portName: 'n', declaredType: 'number', x: 0, y: 0 },
          {
            id: 'n_zero',
            kind: 'literal',
            literalType: 'number',
            literalValue: 0,
            x: 0,
            y: 10,
          },
          {
            id: 'n_one',
            kind: 'literal',
            literalType: 'number',
            literalValue: 1,
            x: 0,
            y: 20,
          },
          {
            id: 'n_base',
            kind: 'literal',
            literalType: 'boolean',
            literalValue: base,
            x: 0,
            y: 30,
          },
          { id: 'n_eq', kind: 'call', defId: 'lib.equals', x: 10, y: 0 },
          { id: 'n_dec', kind: 'call', defId: 'lib.subtract', x: 10, y: 20 },
          { id: 'n_rec', kind: 'call', defId: `def_${other}`, x: 20, y: 20 },
          { id: 'n_sel', kind: 'call', defId: 'lib.select', x: 30, y: 0 },
          { id: 'n_out', kind: 'output', x: 40, y: 0 },
        ],
        edges: [
          {
            id: 'e_1',
            from: { node: 'n_n', port: 'out' },
            to: { node: 'n_eq', port: 'a' },
          },
          {
            id: 'e_2',
            from: { node: 'n_zero', port: 'out' },
            to: { node: 'n_eq', port: 'b' },
          },
          {
            id: 'e_3',
            from: { node: 'n_n', port: 'out' },
            to: { node: 'n_dec', port: 'a' },
          },
          {
            id: 'e_4',
            from: { node: 'n_one', port: 'out' },
            to: { node: 'n_dec', port: 'b' },
          },
          {
            id: 'e_5',
            from: { node: 'n_dec', port: 'out' },
            to: { node: 'n_rec', port: 'n' },
          },
          {
            id: 'e_6',
            from: { node: 'n_eq', port: 'out' },
            to: { node: 'n_sel', port: 'condition' },
          },
          {
            id: 'e_7',
            from: { node: 'n_base', port: 'out' },
            to: { node: 'n_sel', port: 'then' },
          },
          {
            id: 'e_8',
            from: { node: 'n_rec', port: 'out' },
            to: { node: 'n_sel', port: 'otherwise' },
          },
          {
            id: 'e_9',
            from: { node: 'n_sel', port: 'out' },
            to: { node: 'n_out', port: 'in' },
          },
        ],
      },
    });
    const p = projectWith(
      {
        nodes: [
          {
            id: 'n_v',
            kind: 'literal',
            literalType: 'number',
            literalValue: 7,
            x: 0,
            y: 0,
          },
          { id: 'n_c', kind: 'call', defId: 'def_isEven', x: 10, y: 0 },
          { id: 'n_out', kind: 'output', x: 20, y: 0 },
        ],
        edges: [
          {
            id: 'e_1',
            from: { node: 'n_v', port: 'out' },
            to: { node: 'n_c', port: 'n' },
          },
          {
            id: 'e_2',
            from: { node: 'n_c', port: 'out' },
            to: { node: 'n_out', port: 'in' },
          },
        ],
      },
      [parity('isEven', 'isOdd', true), parity('isOdd', 'isEven', false)],
    );
    const r = generate(p, indexFor(p));
    expect(r.problems).toEqual([]);
    // Each file imports its partner; the pair of declarations hoists, so the
    // order they land in the bundle does not matter.
    expect(fileOf(r, 'definitions/isEven.ts').content).toContain(
      "import { isOdd } from './isOdd';",
    );
    expect(fileOf(r, 'definitions/isOdd.ts').content).toContain(
      "import { isEven } from './isEven';",
    );
    const declarations = r.bundle.match(/^function is(Even|Odd)\(/gm) ?? [];
    expect(declarations).toHaveLength(2);
    expect(generate(p, indexFor(p)).bundle).toBe(r.bundle);
  });

  it('wraps the annotation in Promise for an async recursive definition', () => {
    const base = fibonacciProject();
    const fibDef = base.definitions['def_fib'];
    if (fibDef.kind !== 'graph') throw new Error('expected a graph definition');
    // Make fib async by routing its result through `delay`.
    const asyncFib: Definition = {
      ...fibDef,
      body: {
        nodes: [
          ...fibDef.body.nodes,
          {
            id: 'n_ms',
            kind: 'literal',
            literalType: 'number',
            literalValue: 0,
            x: 1200,
            y: 400,
          },
          { id: 'n_delay', kind: 'call', defId: 'lib.delay', x: 1300, y: 260 },
        ],
        edges: [
          ...fibDef.body.edges.filter((e) => e.id !== 'e_f14'),
          {
            id: 'e_d1',
            from: { node: 'n_sel', port: 'out' },
            to: { node: 'n_delay', port: 'value' },
          },
          {
            id: 'e_d2',
            from: { node: 'n_ms', port: 'out' },
            to: { node: 'n_delay', port: 'ms' },
          },
          {
            id: 'e_d3',
            from: { node: 'n_delay', port: 'out' },
            to: { node: 'n_out', port: 'in' },
          },
        ],
      },
    };
    const p: Project = {
      ...base,
      definitions: { ...base.definitions, def_fib: asyncFib },
    };
    const r = generate(p, indexFor(p));
    const content = fileOf(r, 'definitions/fib.ts').content;
    expect(content).toContain('export async function fib(n: number): Promise<number> {');
    expect(content).toContain('const v_n_rec1 = await fib(v_n_sub1);');
    expect(r.asyncDefs.has('def_fib')).toBe(true);
    // Asyncness propagates to the caller.
    expect(r.asyncDefs.has('def_main')).toBe(true);
  });
});
