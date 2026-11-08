/**
 * `TscTypeService` — the real TypeScript compiler running over the generated
 * display files, entirely in memory. Implements `TypeService` from
 * modeling/contracts:
 *
 *  - `update()` refreshes incremental script snapshots (versions bump only
 *    when content changes), collects syntactic + semantic diagnostics, maps
 *    errors intersecting `SpanMap.edgeSpans` onto edges, attributes the rest
 *    to definitions, and reports pretty-printed port types from
 *    `outPortPositions` (checker type at the `v_<node>` identifier) and
 *    `callPositions` (resolved call signature parameter types; zero-arg
 *    thunk params — lazy ports — report the thunk's return type).
 *  - `checkCandidate()` runs the same pipeline against a second, persistent
 *    scratch service instance so the state produced by `update` is never
 *    disturbed.
 */

import ts from 'typescript';
import {
  adapterFail,
  causeText,
  ok,
  type GeneratedFile,
  type Result,
  type SpanMap,
  type TypecheckResult,
  type TypeService,
  type TypeServiceError,
} from '../../modeling';
import { loadLibFiles } from './tsc-libs';

const ENV_PATH = '/env.d.ts';

/** Ambient effect surface for generated code (no DOM lib). Matches what the
 * library effect definitions need — keep minimal. */
const ENV_TEXT = [
  '// Ambient effect surface available to generated code (no DOM).',
  'declare function fetch(',
  '  url: string,',
  '  init?: unknown,',
  '): Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;',
  'declare var console: {',
  '  log(...args: unknown[]): void;',
  '  warn(...args: unknown[]): void;',
  '  error(...args: unknown[]): void;',
  '};',
  'declare function setTimeout(',
  '  cb: (...args: unknown[]) => void,',
  '  ms?: number,',
  '): number;',
  '',
].join('\n');

const COMPILER_OPTIONS: ts.CompilerOptions = {
  lib: ['lib.es2022.d.ts'],
  strict: true,
  noEmit: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
  types: [],
  skipLibCheck: true,
};

interface Doc {
  text: string;
  version: number;
  snapshot: ts.IScriptSnapshot;
}

function emptyResult(): TypecheckResult {
  return { edgeErrors: {}, portTypes: {}, defErrors: {}, fileDiagnostics: {} };
}

/** One language service over an in-memory file map. */
class Checker {
  private readonly docs = new Map<string, Doc>();
  private readonly libs: Record<string, string>;
  private readonly staticSnapshots = new Map<string, ts.IScriptSnapshot>();
  private readonly service: ts.LanguageService;
  private lastResult: TypecheckResult = emptyResult();

  constructor(libs: Record<string, string>) {
    this.libs = libs;
    const host: ts.LanguageServiceHost = {
      getCompilationSettings: () => COMPILER_OPTIONS,
      getScriptFileNames: () => [...this.docs.keys(), ENV_PATH],
      getScriptVersion: (fileName) => this.docs.get(fileName)?.version.toString() ?? '1',
      getScriptSnapshot: (fileName) => this.snapshotFor(fileName),
      getCurrentDirectory: () => '/',
      getDefaultLibFileName: (options) => '/' + ts.getDefaultLibFileName(options),
      useCaseSensitiveFileNames: () => true,
      fileExists: (fileName) => this.textFor(fileName) !== undefined,
      readFile: (fileName) => this.textFor(fileName),
      resolveModuleNameLiterals: (literals, containingFile) =>
        literals.map((lit) => ({
          resolvedModule: this.resolveModule(lit.text, containingFile),
        })),
    };
    this.service = ts.createLanguageService(host, ts.createDocumentRegistry(true, '/'));
  }

  run(files: GeneratedFile[], spans: SpanMap): Result<TypecheckResult, TypeServiceError> {
    try {
      this.sync(files);
      const program = this.service.getProgram();
      if (!program) return ok(this.lastResult);
      const checker = program.getTypeChecker();
      const result = emptyResult();

      this.collectDiagnostics(files, spans, result);
      collectOutPortTypes(program, checker, spans, result);
      collectCallPortTypes(program, checker, spans, result);

      this.lastResult = result;
      return ok(result);
    } catch (cause) {
      return adapterFail('failed', causeText(cause), cause);
    }
  }

  /** Diagnostics → edgeErrors / defErrors / fileDiagnostics. */
  private collectDiagnostics(
    files: GeneratedFile[],
    spans: SpanMap,
    result: TypecheckResult,
  ): void {
    const ctx: AttributionContext = {
      edgesByPath: groupEdgeSpans(spans),
      pathToDefId: buildPathToDefId(spans),
      result,
    };
    for (const file of files) {
      const fileName = '/' + file.path;
      const diags = [
        ...this.service.getSyntacticDiagnostics(fileName),
        ...this.service.getSemanticDiagnostics(fileName),
      ];
      if (diags.length === 0) continue;
      result.fileDiagnostics[file.path] = diags.map((d) => {
        const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
        const start = d.start ?? 0;
        const length = d.length ?? 0;
        if (d.category === ts.DiagnosticCategory.Error) {
          attributeError(d, message, file.path, ctx);
        }
        return { message, start, length };
      });
    }
  }

  // --- Snapshot management ------------------------------------------------

  private sync(files: GeneratedFile[]): void {
    const seen = new Set<string>();
    for (const f of files) {
      const fileName = '/' + f.path;
      seen.add(fileName);
      const doc = this.docs.get(fileName);
      if (!doc) {
        this.docs.set(fileName, {
          text: f.content,
          version: 1,
          snapshot: ts.ScriptSnapshot.fromString(f.content),
        });
      } else if (doc.text !== f.content) {
        doc.text = f.content;
        doc.version += 1;
        doc.snapshot = ts.ScriptSnapshot.fromString(f.content);
      }
    }
    for (const fileName of [...this.docs.keys()]) {
      if (!seen.has(fileName)) this.docs.delete(fileName);
    }
  }

  private textFor(fileName: string): string | undefined {
    const doc = this.docs.get(fileName);
    if (doc) return doc.text;
    if (fileName === ENV_PATH) return ENV_TEXT;
    if (fileName.startsWith('/lib.') && fileName.endsWith('.d.ts')) {
      return this.libs[fileName.slice(1)];
    }
    return undefined;
  }

  private snapshotFor(fileName: string): ts.IScriptSnapshot | undefined {
    const doc = this.docs.get(fileName);
    if (doc) return doc.snapshot;
    const cached = this.staticSnapshots.get(fileName);
    if (cached) return cached;
    const text = this.textFor(fileName);
    if (text === undefined) return undefined;
    const snapshot = ts.ScriptSnapshot.fromString(text);
    this.staticSnapshots.set(fileName, snapshot);
    return snapshot;
  }

  /** Relative-only resolution between the in-memory generated files. */
  private resolveModule(
    name: string,
    containingFile: string,
  ): ts.ResolvedModuleFull | undefined {
    if (!name.startsWith('./') && !name.startsWith('../')) return undefined;
    const baseDir = containingFile.slice(0, containingFile.lastIndexOf('/'));
    const resolved: string[] = [];
    for (const part of (baseDir + '/' + name).split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') resolved.pop();
      else resolved.push(part);
    }
    const fileName = '/' + resolved.join('/') + '.ts';
    if (!this.docs.has(fileName)) return undefined;
    return { resolvedFileName: fileName, extension: ts.Extension.Ts };
  }
}

// --- Helpers ---------------------------------------------------------------

/** `${defId}:${nodeId}` span keys → a path→defId lookup for defErrors. */
function buildPathToDefId(spans: SpanMap): Map<string, string> {
  const map = new Map<string, string>();
  const add = (key: string, path: string): void => {
    const sep = key.indexOf(':');
    if (sep <= 0) return;
    const defId = key.slice(0, sep);
    if (!map.has(path)) map.set(path, defId);
  };
  for (const [k, v] of Object.entries(spans.nodeSpans)) add(k, v.path);
  for (const [k, v] of Object.entries(spans.outPortPositions)) add(k, v.path);
  for (const [k, v] of Object.entries(spans.callPositions)) add(k, v.path);
  return map;
}

function groupEdgeSpans(
  spans: SpanMap,
): Map<string, { edgeId: string; start: number; end: number }[]> {
  const map = new Map<string, { edgeId: string; start: number; end: number }[]>();
  for (const [edgeId, s] of Object.entries(spans.edgeSpans)) {
    let list = map.get(s.path);
    if (!list) map.set(s.path, (list = []));
    list.push({ edgeId, start: s.start, end: s.start + s.length });
  }
  return map;
}

/** Deepest AST node containing `pos`. */
function findNodeAt(sf: ts.SourceFile, pos: number): ts.Node | undefined {
  const find = (node: ts.Node): ts.Node | undefined => {
    if (pos < node.getStart(sf) || pos >= node.getEnd()) return undefined;
    return ts.forEachChild(node, find) ?? node;
  };
  return ts.forEachChild(sf, find);
}

/** Pretty-print a resolved input-port type. Lazy ports are declared as
 * zero-arg thunks `() => T`; display the payload type `T` instead. */
function displayPortType(checker: ts.TypeChecker, type: ts.Type): string {
  const signatures = type.getCallSignatures();
  if (
    signatures.length === 1 &&
    signatures[0].parameters.length === 0 &&
    type.getProperties().length === 0
  ) {
    return checker.typeToString(
      signatures[0].getReturnType(),
      undefined,
      ts.TypeFormatFlags.NoTruncation,
    );
  }
  return checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation);
}

// --- Adapter ---------------------------------------------------------------

/** Makes a checker, or reports that the lib files are missing. */
function createChecker(): Result<Checker, TypeServiceError> {
  const libs = loadLibFiles();
  return libs.ok ? ok(new Checker(libs.value)) : libs;
}

/** The `TypeService` adapter. It uses the real TypeScript language service. */
export class TscTypeService implements TypeService {
  private primary: Result<Checker, TypeServiceError> | null = null;
  private scratch: Result<Checker, TypeServiceError> | null = null;

  update(
    files: GeneratedFile[],
    spans: SpanMap,
  ): Result<TypecheckResult, TypeServiceError> {
    this.primary ??= createChecker();
    return this.primary.ok ? this.primary.value.run(files, spans) : this.primary;
  }

  checkCandidate(
    files: GeneratedFile[],
    spans: SpanMap,
    candidateEdgeId: string,
  ): Result<string | null, TypeServiceError> {
    this.scratch ??= createChecker();
    if (!this.scratch.ok) return this.scratch;
    const result = this.scratch.value.run(files, spans);
    if (!result.ok) return result;
    return ok(result.value.edgeErrors[candidateEdgeId]?.[0] ?? null);
  }
}

type EdgeSpansByPath = ReturnType<typeof groupEdgeSpans>;

interface AttributionContext {
  edgesByPath: EdgeSpansByPath;
  pathToDefId: Map<string, string>;
  result: TypecheckResult;
}

/** The edges whose span holds the error. */
function owningEdges(
  d: ts.Diagnostic,
  edges: { edgeId: string; start: number; end: number }[],
) {
  if (d.start === undefined) return [];
  const start = d.start;
  const length = d.length ?? 0;
  const end = start + length;
  return edges.filter((e) =>
    length === 0 ? start >= e.start && start <= e.end : start < e.end && end > e.start,
  );
}

/** Attach one compiler error to the edge it sits on, or else to its definition. */
function attributeError(
  d: ts.Diagnostic,
  message: string,
  path: string,
  ctx: AttributionContext,
): void {
  const { edgesByPath, pathToDefId, result } = ctx;
  const owners = owningEdges(d, edgesByPath.get(path) ?? []);
  if (owners.length > 0) {
    for (const o of owners) (result.edgeErrors[o.edgeId] ??= []).push(message);
    return;
  }
  const defId =
    pathToDefId.get(path) ??
    // The entry wrapper has no node spans of its own; attribute its
    // errors to the def generated at definitions/main.ts.
    (path === 'main.ts' ? pathToDefId.get('definitions/main.ts') : undefined);
  if (defId) (result.defErrors[defId] ??= []).push(message);
}

function collectOutPortTypes(
  program: ts.Program,
  checker: ts.TypeChecker,
  spans: SpanMap,
  result: TypecheckResult,
): void {
  for (const [key, loc] of Object.entries(spans.outPortPositions)) {
    try {
      const sf = program.getSourceFile('/' + loc.path);
      const node = sf ? findNodeAt(sf, loc.pos) : undefined;
      if (!node) continue;
      const type = checker.getTypeAtLocation(node);
      result.portTypes[`${key}:out`] = checker.typeToString(
        type,
        undefined,
        ts.TypeFormatFlags.NoTruncation,
      );
    } catch {
      // Skip this port; never throw to callers.
    }
  }
}

function enclosingCall(node: ts.Node): ts.CallExpression | undefined {
  let call: ts.Node | undefined = node;
  while (call && !ts.isCallExpression(call)) call = call.parent;
  return call;
}

function collectCallPortTypes(
  program: ts.Program,
  checker: ts.TypeChecker,
  spans: SpanMap,
  result: TypecheckResult,
): void {
  for (const [key, loc] of Object.entries(spans.callPositions)) {
    try {
      const sf = program.getSourceFile('/' + loc.path);
      const node = sf ? findNodeAt(sf, loc.pos) : undefined;
      const call = node ? enclosingCall(node) : undefined;
      const signature = call ? checker.getResolvedSignature(call) : undefined;
      if (!call || !signature) continue;
      for (const param of signature.parameters) {
        const type = checker.getTypeOfSymbolAtLocation(param, call);
        result.portTypes[`${key}:${param.name}`] = displayPortType(checker, type);
      }
    } catch {
      // Skip this call; never throw to callers.
    }
  }
}
