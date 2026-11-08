#!/usr/bin/env node
/**
 * PROTOTYPE — throwaway code. Do not import it from the app.
 *
 * Question: can a module-graph snapshot, taken at two git refs and diffed,
 * show a known refactor correctly, and find hotspots in a Convex +
 * TanStack Start code base?
 *
 * Usage:
 *   node prototype-codemap/codemap.mjs --repo <path> --head <ref> [--base <ref>]
 *        [--depth 3] [--tests] [--html out.html] [--top 12]
 *
 * With only --head, it prints the findings for one snapshot.
 * With --base, it also prints the diff and writes the visual diff to --html.
 */
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const P = path.posix;
const args = parseArgs(process.argv.slice(2));
const REPO = path.resolve(args.repo ?? '.');
const DEPTH = Number(args.depth ?? 3);
const TOP = Number(args.top ?? 12);

// ---------------------------------------------------------------- git input

const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|jsx|svelte)$/;
const EXCLUDED =
  /(^|\/)(node_modules|dist|build|coverage|\.claude|\.git|_generated|paraglide|public|docs|\.svelte-kit|\.output|\.vinxi)\/|\.d\.ts$|\.gen\.[jt]s$|\.config\.[cm]?[jt]s$/;
const TEST = /\.(test|spec|property|model)\.[cm]?[jt]sx?$|(^|\/)(tests?|e2e|__tests__|testing)\//;

function git(argv, input) {
  return execFileSync('git', ['-C', REPO, ...argv], { input, maxBuffer: 1 << 30 });
}

function readTree(ref) {
  const all = git(['ls-tree', '-r', '--name-only', ref]).toString().split('\n').filter(Boolean);
  const wanted = all.filter(
    (n) =>
      (SOURCE.test(n) && !EXCLUDED.test(n) && (args.tests || !TEST.test(n))) ||
      n === 'tsconfig.json' ||
      n === 'package.json' ||
      /^packages\/[^/]+\/package\.json$/.test(n),
  );
  const out = git(['cat-file', '--batch'], wanted.map((n) => `${ref}:${n}`).join('\n') + '\n');
  const files = new Map();
  let pos = 0;
  for (const name of wanted) {
    const nl = out.indexOf(10, pos);
    const [, type, size] = out.subarray(pos, nl).toString().split(' ');
    const start = nl + 1;
    if (type === 'blob') files.set(name, out.subarray(start, start + Number(size)).toString('utf8'));
    pos = type === 'blob' ? start + Number(size) + 1 : nl + 1;
  }
  return files;
}

// Renames, plus copies. A copy counts as a move when its source became a shim.
function renames(base, head) {
  const parts = git(['diff', '-M', '-C', '--name-status', '-z', base, head]).toString().split('\0');
  const map = new Map();
  const copies = new Map();
  for (let i = 0; i < parts.length; ) {
    const status = parts[i];
    if (!status) break;
    if (status.startsWith('R') || status.startsWith('C')) {
      (status.startsWith('R') ? map : copies).set(parts[i + 1], parts[i + 2]);
      i += 3;
    } else i += 2;
  }
  return { map, copies };
}

// ---------------------------------------------------------------- resolution

function readConfig(files) {
  const aliases = [];
  const tsconfig = files.get('tsconfig.json');
  if (tsconfig) {
    const { config } = ts.parseConfigFileTextToJson('tsconfig.json', tsconfig);
    const baseUrl = config?.compilerOptions?.baseUrl ?? '.';
    for (const [k, v] of Object.entries(config?.compilerOptions?.paths ?? {}))
      aliases.push([k, v.map((t) => P.normalize(P.join(baseUrl, t)))]);
  }
  const pkg = files.has('package.json') ? JSON.parse(files.get('package.json')) : {};
  for (const [k, v] of Object.entries(pkg.imports ?? {}))
    if (typeof v === 'string') aliases.push([k, [P.normalize(v)]]);
  const workspaces = [];
  for (const [name, text] of files)
    if (/^packages\/[^/]+\/package\.json$/.test(name)) {
      const p = JSON.parse(text);
      workspaces.push({ name: p.name, dir: P.dirname(name), exports: p.exports ?? {} });
    }
  return { aliases, workspaces };
}

function makeResolver(fileSet, { aliases, workspaces }) {
  const EXTS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.jsx', '.svelte', '/index.ts', '/index.tsx', '/index.js'];
  const tryFile = (p) => {
    p = P.normalize(p);
    for (const e of EXTS) if (fileSet.has(p + e)) return p + e;
    const m = p.match(/^(.*)\.m?js$/);
    if (m) for (const e of ['.ts', '.tsx', '.mts']) if (fileSet.has(m[1] + e)) return m[1] + e;
    return null;
  };
  return (from, raw) => {
    const spec = raw.replace(/\?.*$/, '');
    if (spec.startsWith('.')) {
      const f = tryFile(P.join(P.dirname(from), spec));
      if (!f && /(^|\/)(_generated|paraglide)\//.test(spec)) return { generated: spec };
      return f ? { file: f } : { unresolved: spec };
    }
    for (const [pattern, targets] of aliases) {
      const star = pattern.indexOf('*');
      const hit = star >= 0 ? spec.startsWith(pattern.slice(0, star)) : spec === pattern;
      if (!hit) continue;
      const rest = star >= 0 ? spec.slice(star) : '';
      for (const t of targets) {
        const f = tryFile(t.replace('*', rest));
        if (f) return { file: f };
      }
      return { generated: spec };
    }
    for (const w of workspaces)
      if (spec === w.name || spec.startsWith(w.name + '/')) {
        const target = w.exports['.' + spec.slice(w.name.length)];
        const t = typeof target === 'string' ? target : target?.default ?? target?.import;
        const f = t && tryFile(P.join(w.dir, t));
        return f ? { file: f } : { unresolved: spec };
      }
    const segs = spec.split('/');
    return { external: spec.startsWith('@') ? segs.slice(0, 2).join('/') : segs[0] };
  };
}

// ---------------------------------------------------------------- snapshot

function areaOf(file) {
  let segs = file.replace(/\.[^/.]+$/, '').split('/');
  if (segs[0] === 'packages' && segs[2] === 'src') segs = [segs[1], ...segs.slice(3)];
  const dir = segs.slice(0, -1);
  if (dir.length === 0) return '(root)';
  if (dir.length === 1) return `${dir[0]}/${segs.at(-1)}`; // flat folder: each file is a module
  return dir.slice(0, DEPTH).join('/');
}

const CONVEX_BUILDER = /^(internal)?(query|mutation|action)$|^httpAction$|(Query|Mutation|Action)$/;
const DB_READ = new Set(['query', 'get']);
const DB_WRITE = new Set(['insert', 'patch', 'replace', 'delete']);

function snapshot(ref) {
  const raw = readTree(ref);
  const sources = [...raw.keys()].filter((n) => SOURCE.test(n));
  const resolve = makeResolver(new Set(sources), readConfig(raw));
  const files = new Map();
  const fns = new Map();
  const unresolved = new Map();

  for (const name of sources) {
    let text = raw.get(name);
    if (name.endsWith('.svelte'))
      text = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
    const kind = /\.(tsx|jsx)$/.test(name) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(name, text, ts.ScriptTarget.ES2022, true, kind);
    const isConvex = name.startsWith('convex/') || name.includes('/convex/');
    const node = {
      path: name,
      area: areaOf(name),
      loc: text.split('\n').filter((l) => l.trim()).length,
      exports: 0,
      imports: new Set(),
      externals: new Set(),
      calls: new Set(),
      reads: new Set(),
      writes: new Set(),
      route: /(^|\/)routes\//.test(name) ? '' : null,
    };
    files.set(name, node);

    const addImport = (spec) => {
      const r = resolve(name, spec);
      if (r.file && r.file !== name) node.imports.add(r.file);
      else if (r.external) node.externals.add(r.external);
      else if (r.unresolved) unresolved.set(r.unresolved, (unresolved.get(r.unresolved) ?? 0) + 1);
    };

    // Convex functions: `export const x = query({...})` (and custom builders).
    const owners = new Map();
    for (const st of sf.statements) {
      const exported = st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ts.isExportDeclaration(st)) node.exports += st.exportClause?.elements?.length ?? 1;
      else if (ts.isExportAssignment(st)) node.exports += 1;
      else if (exported && ts.isVariableStatement(st)) node.exports += st.declarationList.declarations.length;
      else if (exported) node.exports += 1;
      if (!isConvex || !exported || !ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        const init = d.initializer;
        if (!init || !ts.isCallExpression(init) || !ts.isIdentifier(d.name)) continue;
        const callee = ts.isIdentifier(init.expression)
          ? init.expression.text
          : ts.isPropertyAccessExpression(init.expression)
            ? init.expression.name.text
            : '';
        if (!CONVEX_BUILDER.test(callee)) continue;
        const mod = name.replace(/^(.*\/)?convex\//, '').replace(/\.[^/.]+$/, '');
        const id = `${mod}:${d.name.text}`;
        fns.set(id, {
          id,
          file: name,
          area: node.area,
          kind: callee.replace(/^internal/i, '').toLowerCase() || callee,
          internal: /^internal/.test(callee),
          calls: new Set(),
          reads: new Set(),
          writes: new Set(),
        });
        owners.set(init, fns.get(id));
      }
    }

    // A shim only re-exports another module (and has no Convex functions).
    node.shim =
      owners.size === 0 &&
      sf.statements.some((st) => ts.isExportDeclaration(st) && st.moduleSpecifier) &&
      sf.statements.every((st) => ts.isImportDeclaration(st) || (ts.isExportDeclaration(st) && st.moduleSpecifier));

    const walk = (n, owner) => {
      owner = owners.get(n) ?? owner;
      const sink = owner ?? node;
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier))
        addImport(n.moduleSpecifier.text);
      else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0]))
        addImport(n.arguments[0].text);
      else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'URL' && n.arguments?.[0] && ts.isStringLiteral(n.arguments[0]) && n.arguments[1]?.getText(sf) === 'import.meta.url')
        addImport(n.arguments[0].text);
      // api.a.b / internal.a.b references (client hooks, runQuery, scheduler).
      if (ts.isPropertyAccessExpression(n) && !ts.isPropertyAccessExpression(n.parent)) {
        const chain = [];
        let e = n;
        while (ts.isPropertyAccessExpression(e)) {
          chain.unshift(e.name.text);
          e = e.expression;
        }
        if (ts.isIdentifier(e) && (e.text === 'api' || e.text === 'internal') && chain.length >= 2)
          sink.calls.add(`${chain.slice(0, -1).join('/')}:${chain.at(-1)}`);
      }
      // ctx.db.<op>("table", ...)
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const op = n.expression.name.text;
        const target = n.expression.expression;
        const onDb = ts.isPropertyAccessExpression(target) && target.name.text === 'db';
        const arg = n.arguments[0];
        if (onDb && arg && ts.isStringLiteral(arg)) {
          if (DB_READ.has(op)) sink.reads.add(arg.text);
          if (DB_WRITE.has(op)) sink.writes.add(arg.text);
        }
      }
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'createFileRoute' && n.arguments[0] && ts.isStringLiteral(n.arguments[0]))
        node.route = n.arguments[0].text;
      ts.forEachChild(n, (c) => walk(c, owner));
    };
    walk(sf, null);
  }

  // Fan-in.
  const importers = new Map([...files.keys()].map((k) => [k, new Set()]));
  for (const f of files.values()) for (const t of f.imports) importers.get(t)?.add(f.path);
  const callers = new Map([...fns.keys()].map((k) => [k, new Set()]));
  const callSites = [...files.values(), ...fns.values()];
  for (const s of callSites) for (const c of s.calls) callers.get(c)?.add(s.file ?? s.path);

  return { ref, files, fns, importers, callers, unresolved };
}

// ---------------------------------------------------------------- analysis

const areasOf = (paths, files, exclude) => new Set([...paths].map((p) => files.get(p)?.area).filter((a) => a && a !== exclude));

function areaEdges(s) {
  const edges = new Map();
  const add = (from, to, kind) => {
    if (from === to) return;
    const k = `${from}\u0000${to}`;
    const e = edges.get(k) ?? { from, to, imports: 0, api: 0, write: 0, read: 0 };
    e[kind] += 1;
    edges.set(k, e);
  };
  for (const f of s.files.values()) if (!f.shim) for (const t of f.imports) add(f.area, s.files.get(t).area, 'imports');
  for (const src of [...s.files.values(), ...s.fns.values()]) {
    const area = src.area;
    for (const c of src.calls) if (s.fns.has(c)) add(area, s.fns.get(c).area, 'api');
    for (const t of src.writes) add(area, `table:${t}`, 'write');
    for (const t of src.reads) add(area, `table:${t}`, 'read');
  }
  return edges;
}

function cycles(nodes, next) {
  // Tarjan's strongly connected components.
  let index = 0;
  const idx = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
  const visit = (v) => {
    idx.set(v, index); low.set(v, index); index++; stack.push(v); on.add(v);
    for (const w of next(v)) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1) out.push(comp);
    }
  };
  for (const v of nodes) if (!idx.has(v)) visit(v);
  return out;
}

function findings(s) {
  const out = [];
  const areaGraph = new Map();
  for (const e of areaEdges(s).values()) if (e.imports || e.api) {
    if (!areaGraph.has(e.from)) areaGraph.set(e.from, new Set());
    areaGraph.get(e.from).add(e.to);
  }
  for (const f of s.files.values()) {
    const areas = areasOf(s.importers.get(f.path), s.files, f.area);
    f.fanInAreas = areas.size;
    f.fanIn = s.importers.get(f.path).size;
    if (areas.size >= 5)
      out.push({ rule: 'hub', target: f.path, area: f.area, score: areas.size, text: `imported from ${areas.size} areas (${f.fanIn} files)` });
    const barrel = /(^|\/)(index|types)\.[^/]+$/.test(f.path);
    if (!barrel && f.exports >= 6 && f.loc / f.exports < 8)
      out.push({ rule: 'shallow', target: f.path, area: f.area, score: f.exports, text: `${f.exports} exports over ${f.loc} lines` });
  }
  for (const fn of s.fns.values()) {
    const sites = s.callers.get(fn.id);
    const areas = areasOf(sites, s.files, null);
    fn.fanIn = sites.size;
    fn.fanInAreas = areas.size;
    const clientSites = [...sites].filter((p) => !s.files.get(p)?.path.startsWith('convex/'));
    if (areas.size >= 4)
      out.push({ rule: 'hub-fn', target: fn.id, area: fn.area, score: areas.size, text: `${fn.kind} called from ${areas.size} areas (${sites.size} files)` });
    if (clientSites.length >= 4 && fn.kind === 'query')
      out.push({ rule: 'hook', target: fn.id, area: fn.area, score: clientSites.length, text: `useQuery'd in ${clientSites.length} client files: a shared hook may fit` });
  }
  const tables = new Map();
  for (const src of [...s.files.values(), ...s.fns.values()])
    for (const t of src.writes) {
      if (!tables.has(t)) tables.set(t, { files: new Set(), areas: new Set() });
      tables.get(t).files.add(src.file ?? src.path);
      tables.get(t).areas.add(src.area);
    }
  for (const [t, w] of tables)
    if (w.areas.size >= 3)
      out.push({ rule: 'scattered-writes', target: `table:${t}`, area: `table:${t}`, score: w.areas.size, text: `written from ${w.areas.size} areas (${w.files.size} files): one module could own these writes` });
  for (const c of cycles([...areaGraph.keys()], (v) => areaGraph.get(v) ?? []))
    out.push({ rule: 'area-cycle', target: c.join(' ↔ '), area: c[0], score: c.length, text: `${c.length} areas import each other in a cycle` });
  return { list: out.sort((a, b) => b.score - a.score), tables };
}

// ---------------------------------------------------------------- diff

function commonPrefixMove(from, to) {
  const a = from.split('/'), b = to.split('/');
  let k = 0;
  while (k < Math.min(a.length, b.length) && a.at(-1 - k) === b.at(-1 - k)) k++;
  if (k === 0) return `${from} → ${to}`;
  return `${a.slice(0, a.length - k).join('/') || '.'}/ → ${b.slice(0, b.length - k).join('/') || '.'}/`;
}

function diff(base, head, { map: renamed, copies }) {
  const renameMap = new Map(renamed);
  const shims = [];
  for (const [from, to] of copies)
    if (head.files.get(from)?.shim && head.files.has(to) && base.files.has(from)) {
      renameMap.set(from, to);
      shims.push(from);
    }
  const mapPath = (p) => renameMap.get(p) ?? p;
  // Area renames: most files of a base area now live in one head area that is new.
  const areaVotes = new Map();
  for (const f of base.files.values()) {
    const h = head.files.get(mapPath(f.path));
    if (!h) continue;
    const v = areaVotes.get(f.area) ?? new Map();
    v.set(h.area, (v.get(h.area) ?? 0) + 1);
    areaVotes.set(f.area, v);
  }
  const headAreas = new Set([...head.files.values()].filter((f) => !f.shim).map((f) => f.area));
  const areaRename = new Map();
  for (const [a, votes] of areaVotes) {
    const [best, n] = [...votes].sort((x, y) => y[1] - x[1])[0];
    const total = [...votes.values()].reduce((x, y) => x + y, 0);
    if (best !== a && !headAreas.has(a) && n / total >= 0.6) areaRename.set(a, best); // rename, or merge into an existing area
  }
  const mapArea = (a) => areaRename.get(a) ?? a;

  const baseFiles = new Set([...base.files.keys()].map(mapPath));
  const headFiles = new Set(head.files.keys());
  const moved = [...renameMap].filter(([a, b]) => base.files.has(a) && head.files.has(b));
  const moveGroups = new Map();
  for (const [a, b] of moved) {
    const k = commonPrefixMove(a, b);
    moveGroups.set(k, (moveGroups.get(k) ?? 0) + 1);
  }

  const be = new Map();
  for (const e of areaEdges(base).values()) {
    const from = mapArea(e.from), to = mapArea(e.to);
    if (from === to) continue;
    const k = `${from}\u0000${to}`, o = be.get(k);
    be.set(k, o ? { ...o, imports: o.imports + e.imports, api: o.api + e.api, write: o.write + e.write, read: o.read + e.read } : { ...e, from, to });
  }
  const he = areaEdges(head);
  const keys = new Set([...be.keys(), ...he.keys()]);
  const edges = [...keys].map((k) => {
    const b = be.get(k), h = he.get(k);
    const sum = (e) => (e ? e.imports + e.api + e.write + e.read : 0);
    return { from: (b ?? h).from, to: (b ?? h).to, base: b ?? null, head: h ?? null, delta: sum(h) - sum(b) };
  });

  const externalsBy = (s, m) => {
    const r = new Map();
    for (const f of s.files.values()) for (const x of f.externals) {
      if (!r.has(x)) r.set(x, new Set());
      r.get(x).add(m(f.area));
    }
    return r;
  };
  const bx = externalsBy(base, mapArea), hx = externalsBy(head, (a) => a);
  const externals = [...new Set([...bx.keys(), ...hx.keys()])]
    .map((x) => {
      const b = bx.get(x) ?? new Set(), h = hx.get(x) ?? new Set();
      return { pkg: x, gone: [...b].filter((a) => !h.has(a)), added: [...h].filter((a) => !b.has(a)), head: [...h] };
    })
    .filter((x) => x.gone.length || x.added.length);

  const fanDelta = [];
  for (const f of head.files.values()) {
    const old = [...base.files.values()].find((b) => mapPath(b.path) === f.path);
    if (old && Math.abs(f.fanInAreas - old.fanInAreas) >= 2)
      fanDelta.push({ path: f.path, before: old.fanInAreas, after: f.fanInAreas });
  }

  const fnId = (file, name) => `${file.replace(/^(.*\/)?convex\//, '').replace(/\.[^/.]+$/, '')}:${name}`;
  const fnsMoved = [...base.fns.values()]
    .map((fn) => [fn.id, fnId(mapPath(fn.file), fn.id.split(':').pop())])
    .filter(([a, b]) => a !== b && head.fns.has(b) && !head.fns.has(a));
  const movedTo = new Set(fnsMoved.map(([, b]) => b));
  return {
    areaRename,
    added: [...headFiles].filter((f) => !baseFiles.has(f)),
    removed: [...base.files.keys()].filter((f) => !headFiles.has(mapPath(f))),
    moved,
    moveGroups,
    edges,
    externals,
    fanDelta: fanDelta.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before)),
    shims,
    fnsMoved,
    fnsAdded: [...head.fns.keys()].filter((k) => !base.fns.has(k) && !movedTo.has(k)),
    fnsRemoved: [...base.fns.keys()].filter((k) => !head.fns.has(k) && !fnsMoved.some(([a]) => a === k)),
    crossBase: [...be.values()].filter((e) => !e.to.startsWith('table:')).reduce((n, e) => n + e.imports + e.api, 0),
    crossHead: [...he.values()].filter((e) => !e.to.startsWith('table:')).reduce((n, e) => n + e.imports + e.api, 0),
  };
}

// ---------------------------------------------------------------- output

function printSnapshot(s, f) {
  const fnKinds = {};
  for (const fn of s.fns.values()) fnKinds[fn.kind] = (fnKinds[fn.kind] ?? 0) + 1;
  const areas = new Set([...s.files.values()].map((x) => x.area));
  console.log(`\n=== snapshot ${s.ref}`);
  console.log(`files ${s.files.size} · areas ${areas.size} · convex functions ${s.fns.size} ${JSON.stringify(fnKinds)} · tables written ${f.tables.size}`);
  const unres = [...s.unresolved].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (unres.length) console.log(`unresolved imports (top): ${unres.map(([k, n]) => `${k}×${n}`).join(', ')}`);
  const refs = [...s.files.values(), ...s.fns.values()].flatMap((x) => [...x.calls]);
  if (refs.length) console.log(`api/internal references resolved to a function: ${refs.filter((r) => s.fns.has(r)).length}/${refs.length}  e.g. missing: ${refs.filter((r) => !s.fns.has(r)).slice(0, 3).join(', ')}`);
  if (f.tables.size) console.log(`tables by writer areas: ${[...f.tables].sort((a, b) => b[1].areas.size - a[1].areas.size).slice(0, 6).map(([t, w]) => `${t}(${w.areas.size})`).join(' ')}`);
  const byRule = new Map();
  for (const x of f.list) byRule.set(x.rule, [...(byRule.get(x.rule) ?? []), x]);
  for (const [rule, xs] of byRule) {
    console.log(`\n-- ${rule} (${xs.length})`);
    for (const x of xs.slice(0, TOP)) console.log(`  ${x.target.padEnd(58)} ${x.text}`);
  }
}

function printDiff(d) {
  console.log(`\n=== diff`);
  console.log(`files: +${d.added.length} −${d.removed.length} moved ${d.moved.length}`);
  for (const [k, n] of [...d.moveGroups].sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`  move ${k}  ×${n}`);
  if (d.areaRename.size) {
    console.log(`area renames:`);
    for (const [a, b] of d.areaRename) console.log(`  ${a} → ${b}`);
  }
  console.log(`cross-area edges (imports + api calls): ${d.crossBase} → ${d.crossHead}`);
  const changed = d.edges.filter((e) => !e.to.startsWith('table:') && (!e.base || !e.head));
  console.log(`area edges added ${changed.filter((e) => !e.base).length}, removed ${changed.filter((e) => !e.head).length}`);
  for (const e of changed.slice(0, TOP * 2)) console.log(`  ${e.base ? '−' : '+'} ${e.from} → ${e.to}`);
  if (d.externals.length) {
    console.log(`external packages that changed areas:`);
    for (const x of d.externals.slice(0, TOP))
      console.log(`  ${x.pkg.padEnd(22)} now in [${x.head.join(', ')}]${x.gone.length ? `  left [${x.gone.join(', ')}]` : ''}${x.added.length ? `  new [${x.added.join(', ')}]` : ''}`);
  }
  if (d.fanDelta.length) {
    console.log(`fan-in by area changed (≥2):`);
    for (const x of d.fanDelta.slice(0, TOP)) console.log(`  ${x.path.padEnd(58)} ${x.before} → ${x.after}`);
  }
  if (d.shims.length) console.log(`shims left at the old paths (copy + re-export): ${d.shims.length}  e.g. ${d.shims.slice(0, 4).join(', ')}`);
  if (d.fnsMoved.length) console.log(`convex functions moved: ${d.fnsMoved.length}  e.g. ${d.fnsMoved.slice(0, 3).map(([a, b]) => `${a} → ${b}`).join(', ')}`);
  if (d.fnsAdded.length || d.fnsRemoved.length)
    console.log(`convex functions: +${d.fnsAdded.length} −${d.fnsRemoved.length}  ${[...d.fnsAdded.slice(0, 5).map((x) => '+' + x), ...d.fnsRemoved.slice(0, 5).map((x) => '−' + x)].join(' ')}`);
}

function htmlData(base, head, d, fBase, fHead) {
  const nodes = new Map();
  const touch = (id, side, s) => {
    const n = nodes.get(id) ?? { id, base: false, head: false, files: 0, loc: 0, findings: [] };
    n[side] = true;
    nodes.set(id, n);
    return n;
  };
  for (const f of head.files.values()) if (!f.shim) { const n = touch(f.area, 'head'); n.files++; n.loc += f.loc; }
  if (base) for (const f of base.files.values()) touch(d.areaRename.get(f.area) ?? f.area, 'base');
  for (const e of d.edges) for (const id of [e.from, e.to]) {
    const n = touch(id, e.head ? 'head' : 'base');
    if (e.base) n.base = true;
    if (id.startsWith('table:')) n.table = true;
  }
  for (const [a, b] of d.areaRename) nodes.get(b).renamedFrom = a;
  for (const x of fHead.list) nodes.get(x.area)?.findings.push(`${x.rule}: ${x.target} — ${x.text}`);
  return { title: `${path.basename(REPO)}: ${base?.ref ?? ''} → ${head.ref}`, nodes: [...nodes.values()], edges: d.edges, findings: fHead.list.slice(0, 60), baseFindings: fBase?.list.length ?? 0 };
}

// ---------------------------------------------------------------- main

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) o[k] = true;
    else o[k] = argv[++i];
  }
  return o;
}

const head = snapshot(args.head ?? 'HEAD');
const fHead = findings(head);
let base = null, fBase = null, d = null;
if (args.base) {
  base = snapshot(args.base);
  fBase = findings(base);
  printSnapshot(base, fBase);
}
printSnapshot(head, fHead);
if (base) {
  d = diff(base, head, renames(args.base, args.head ?? 'HEAD'));
  printDiff(d);
} else {
  d = diff(head, head, new Map());
}
if (args.html) {
  const tpl = fs.readFileSync(new URL('./view.html', import.meta.url), 'utf8');
  fs.writeFileSync(args.html, tpl.replace('/*DATA*/null', JSON.stringify(htmlData(base, head, d, fBase, fHead))));
  console.log(`\nwrote ${args.html}`);
}
