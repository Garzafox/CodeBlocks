/**
 * Signature parser for code definitions. It uses the TypeScript parser.
 * This is the one adapter that `src/modeling/ports.ts` imports directly (see ADR 0005).
 */

import ts from 'typescript';
import type { CodeDefinition } from '../types';

export interface CodeSignature {
  params: { name: string; typeText: string; lazy: boolean; optional: boolean }[];
  returnTypeText: string;
  found: boolean;
}

const signatureCache = new Map<string, CodeSignature>();

function findSignatureFunction(
  source: ts.SourceFile,
  name: string,
): ts.FunctionDeclaration | undefined {
  const declarations = source.statements.filter(ts.isFunctionDeclaration);
  // Prefer the function with the definition's name. Otherwise use the first
  // named function declaration.
  return (
    declarations.find((stmt) => stmt.name?.text === name) ??
    declarations.find((stmt) => stmt.name)
  );
}

function parseParameter(
  p: ts.ParameterDeclaration,
  source: ts.SourceFile,
  lazySet: Set<string>,
): CodeSignature['params'][number] {
  const name = ts.isIdentifier(p.name) ? p.name.text : p.name.getText(source);
  const lazy = lazySet.has(name);
  let typeText = p.type ? p.type.getText(source) : 'unknown';
  if (lazy) {
    // Declared as `() => T`; the connected/displayed type is T.
    const m = /^\(\s*\)\s*=>\s*(.+)$/.exec(typeText);
    if (m) typeText = m[1];
  }
  const optional = p.questionToken !== undefined || p.initializer !== undefined;
  return { name, typeText, lazy, optional };
}

/** Parse a code definition's exported function signature (syntax only — the
 * authoritative types come from the typecheck service; this provides port
 * lists and declared-type hints). */
export function parseCodeSignature(def: CodeDefinition): CodeSignature {
  const cacheKey = `${def.code} ${(def.lazyPorts ?? []).join(',')}`;
  const cached = signatureCache.get(cacheKey);
  if (cached) return cached;

  const source = ts.createSourceFile(
    `${def.name}.ts`,
    def.code,
    ts.ScriptTarget.ES2022,
    /* setParentNodes */ false,
    ts.ScriptKind.TS,
  );
  const fn = findSignatureFunction(source, def.name);
  const lazySet = new Set(def.lazyPorts ?? []);
  const sig: CodeSignature = fn
    ? {
        found: true,
        params: fn.parameters.map((p) => parseParameter(p, source, lazySet)),
        returnTypeText: fn.type ? fn.type.getText(source) : 'unknown',
      }
    : { found: false, params: [], returnTypeText: 'unknown' };

  signatureCache.set(cacheKey, sig);
  return sig;
}
