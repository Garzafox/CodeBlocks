/** The program reads files from memory, so no checkout is needed. */

import { posix } from 'node:path';
import ts from 'typescript';
import { err, ok, type Result } from '../../schema';
import type {
  ModuleFacts,
  ModuleScanner,
  PathAlias,
  PortError,
  RawImport,
  ScanInput,
  ScanResult,
} from '../ports';

export type TsProgram = ts.Program;

const TS_EXTENSION = /\.(ts|tsx|mts|cts|js|mjs|jsx)$/;
const SCRIPT_TAG = /<script[^>]*>([\s\S]*?)<\/script>/g;

function codeOf(path: string, text: string): string {
  if (!path.endsWith('.svelte')) return text;
  return [...text.matchAll(SCRIPT_TAG)].map((match) => match[1]).join('\n');
}

const scriptKind = (path: string): ts.ScriptKind =>
  /\.(tsx|jsx)$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;

const isExported = (statement: ts.Statement): boolean =>
  ts.canHaveModifiers(statement) &&
  (ts.getModifiers(statement) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

function countExports(statement: ts.Statement): number {
  if (ts.isExportDeclaration(statement))
    return statement.exportClause ? namedCount(statement) : 1;
  if (ts.isExportAssignment(statement)) return 1;
  if (!isExported(statement)) return 0;
  return ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.length
    : 1;
}

function namedCount(statement: ts.ExportDeclaration): number {
  const clause = statement.exportClause;
  return clause && ts.isNamedExports(clause) ? clause.elements.length : 1;
}

const stringOf = (node: ts.Node | undefined): string | undefined =>
  node && ts.isStringLiteralLike(node) ? node.text : undefined;

function importOf(node: ts.Node, sf: ts.SourceFile): RawImport | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    const specifier = stringOf(node.moduleSpecifier);
    return specifier === undefined ? undefined : { specifier, via: 'static' };
  }
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const specifier = stringOf(node.arguments[0]);
    return specifier === undefined ? undefined : { specifier, via: 'dynamic' };
  }
  if (isUrlFromImportMeta(node, sf)) {
    return {
      specifier: stringOf((node as ts.NewExpression).arguments?.[0]) ?? '',
      via: 'url',
    };
  }
  return undefined;
}

function isUrlFromImportMeta(node: ts.Node, sf: ts.SourceFile): boolean {
  if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression)) return false;
  if (node.expression.text !== 'URL' || node.arguments?.length !== 2) return false;
  return (
    stringOf(node.arguments[0]) !== undefined &&
    node.arguments[1].getText(sf) === 'import.meta.url'
  );
}

function collectImports(sf: ts.SourceFile): RawImport[] {
  const found: RawImport[] = [];
  const visit = (node: ts.Node): void => {
    const imported = importOf(node, sf);
    if (imported) found.push(imported);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function reexportsOf(sf: ts.SourceFile): string[] {
  const reexports = sf.statements.filter(
    (statement): statement is ts.ExportDeclaration =>
      ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined,
  );
  const onlyLinks = sf.statements.every(
    (statement) =>
      ts.isImportDeclaration(statement) ||
      reexports.includes(statement as ts.ExportDeclaration),
  );
  if (!onlyLinks) return [];
  return reexports.flatMap((statement) => stringOf(statement.moduleSpecifier) ?? []);
}

function factsOf(path: string, text: string): ModuleFacts {
  const code = codeOf(path, text);
  const sf = ts.createSourceFile(
    path,
    code,
    ts.ScriptTarget.ES2022,
    true,
    scriptKind(path),
  );
  return {
    path,
    loc: code.split('\n').filter((line) => line.trim() !== '').length,
    exports: sf.statements.reduce((sum, statement) => sum + countExports(statement), 0),
    imports: collectImports(sf).filter(({ specifier }) => specifier !== ''),
    reexports: reexportsOf(sf),
  };
}

function readTsconfig(text: string | undefined): {
  options: ts.CompilerOptions;
  aliases: PathAlias[];
} {
  const base: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true,
    noLib: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  };
  const json =
    text === undefined
      ? undefined
      : ts.parseConfigFileTextToJson('tsconfig.json', text).config;
  const raw = (json?.compilerOptions ?? {}) as {
    baseUrl?: string;
    paths?: Record<string, string[]>;
  };
  const converted = ts.convertCompilerOptionsFromJson(
    { paths: raw.paths, baseUrl: raw.baseUrl },
    '/',
  ).options;
  const baseUrl = raw.baseUrl ?? '.';
  const aliases = Object.entries(raw.paths ?? {}).map(([pattern, targets]) => ({
    pattern,
    targets: targets.map((target) => posix.normalize(posix.join(baseUrl, target))),
  }));
  return {
    options: {
      ...converted,
      ...base,
      paths: converted.paths,
      baseUrl: converted.baseUrl,
    },
    aliases,
  };
}

function createProgram(
  sources: ReadonlyMap<string, string>,
  options: ts.CompilerOptions,
): ts.Program {
  const relative = (name: string): string => posix.normalize(name).replace(/^\//, '');
  const roots = [...sources.keys()].filter((path) => TS_EXTENSION.test(path));
  const host: ts.CompilerHost = {
    getSourceFile: (name, languageVersion) => {
      const path = relative(name);
      const text = sources.get(path);
      return text === undefined
        ? undefined
        : ts.createSourceFile(name, text, languageVersion, true, scriptKind(path));
    },
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '/',
    getDirectories: () => [],
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => sources.has(relative(name)),
    readFile: (name) => sources.get(relative(name)),
    directoryExists: () => true,
  };
  return ts.createProgram({ rootNames: roots, options, host });
}

export class TsModuleScanner implements ModuleScanner<TsProgram> {
  scan(input: ScanInput): Result<ScanResult<TsProgram>, PortError> {
    try {
      const { options, aliases } = readTsconfig(input.tsconfig);
      const modules = [...input.sources].map(([path, text]) => factsOf(path, text));
      return ok({ program: createProgram(input.sources, options), modules, aliases });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err({ message: `Cannot scan the source files: ${reason}` });
    }
  }
}
