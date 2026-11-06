/**
 * Structural validation of every built-in library definition. The invariants
 * checked here are the ones codegen and port derivation depend on: stable
 * `lib.<name>` ids, unique names, a single exported function declaration named
 * exactly `name`, and code strings that stand alone syntactically. Full
 * semantic typechecking happens in the app via the typecheck service.
 */

import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { parseCodeSignature } from '../core/ports';
import { libraryById, libraryDefinitions } from './index';

const CATEGORIES = ['Math', 'Logic', 'Strings', 'Arrays', 'Objects', 'Effects'];
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function parse(code: string, fileName: string): ts.SourceFile {
  return ts.createSourceFile(
    fileName,
    code,
    ts.ScriptTarget.ES2022,
    /* setParentNodes */ false,
    ts.ScriptKind.TS,
  );
}

function parseDiagnosticsOf(source: ts.SourceFile): readonly ts.Diagnostic[] {
  // `parseDiagnostics` is an internal property, but it is the only place the
  // parser reports pure syntax errors without building a full program.
  const internal = source as unknown as { parseDiagnostics?: ts.Diagnostic[] };
  return internal.parseDiagnostics ?? [];
}

function hasModifier(node: ts.HasModifiers, kind: ts.SyntaxKind): boolean {
  return (ts.getModifiers(node) ?? []).some((m) => m.kind === kind);
}

describe('library definitions (collection)', () => {
  it('provides a rich vocabulary (60+ definitions)', () => {
    expect(libraryDefinitions.length).toBeGreaterThanOrEqual(60);
  });

  it('ids are unique and follow lib.<name>', () => {
    const ids = libraryDefinitions.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of libraryDefinitions) {
      expect(d.id).toBe(`lib.${d.name}`);
    }
  });

  it('names are unique valid identifiers (they share one program scope)', () => {
    const names = libraryDefinitions.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(IDENTIFIER);
    }
  });

  it('libraryById indexes every definition', () => {
    expect(libraryById.size).toBe(libraryDefinitions.length);
    for (const d of libraryDefinitions) {
      expect(libraryById.get(d.id)).toBe(d);
    }
  });

  it('seed-critical definitions keep their ids', () => {
    for (const id of ['lib.map', 'lib.sum', 'lib.log', 'lib.multiply']) {
      expect(libraryById.has(id)).toBe(true);
    }
  });
});

for (const d of libraryDefinitions) {
  describe(d.id, () => {
    it('is a library code definition with description and known category', () => {
      expect(d.kind).toBe('code');
      expect(d.origin).toBe('library');
      expect(d.description).toBeTruthy();
      expect(CATEGORIES).toContain(d.category);
    });

    it('parseCodeSignature finds the function and identifier-safe ports', () => {
      const sig = parseCodeSignature(d);
      expect(sig.found).toBe(true);
      for (const p of sig.params) {
        expect(p.name).toMatch(IDENTIFIER);
      }
      const paramNames = sig.params.map((p) => p.name);
      expect(new Set(paramNames).size).toBe(paramNames.length);
      for (const lazy of d.lazyPorts ?? []) {
        expect(paramNames).toContain(lazy);
      }
    });

    it('its only export is a function declaration named exactly like it', () => {
      const source = parse(d.code, `${d.name}.ts`);
      const exported = source.statements.filter(
        (s) => ts.canHaveModifiers(s) && hasModifier(s, ts.SyntaxKind.ExportKeyword),
      );
      expect(exported).toHaveLength(1);
      const only = exported[0];
      expect(ts.isFunctionDeclaration(only)).toBe(true);
      const fn = only as ts.FunctionDeclaration;
      expect(fn.name?.text).toBe(d.name);
      // isAsync must mirror the async modifier (codegen awaits based on it).
      const isAsync = hasModifier(fn, ts.SyntaxKind.AsyncKeyword);
      expect(Boolean(d.isAsync)).toBe(isAsync);
    });

    it('parses standalone with no syntax diagnostics', () => {
      const source = parse(d.code, `${d.name}.ts`);
      const diags = parseDiagnosticsOf(source).map((x) =>
        ts.flattenDiagnosticMessageText(x.messageText, '\n'),
      );
      expect(diags).toEqual([]);
    });

    it('transpiles standalone via ts.transpileModule', () => {
      const out = ts.transpileModule(d.code, {
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          strict: true,
        },
      });
      const diags = (out.diagnostics ?? []).map((x) =>
        ts.flattenDiagnosticMessageText(x.messageText, '\n'),
      );
      expect(diags).toEqual([]);
      expect(out.outputText.length).toBeGreaterThan(0);
    });
  });
}
