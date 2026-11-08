/**
 * Palette data and pure logic: building blocks, sections and the stored
 * collapse state. UI only.
 */

import { store } from '../../../core/project.svelte';
import type { Definition } from '../../../core/types';
import { PALETTE_DND_MIME, type PaletteDragPayload } from '../panel-utils';

export const BLOCKS_SECTION = 'Building blocks';
const COLLAPSE_KEY = 'codeblocks.palette.collapsed.v1';

// --- Collapse state ---------------------------------------------------------
// Persisted so the palette keeps its shape across reloads. While a search is
// active every section opens, so matches can never hide behind a collapsed
// header; the stored state returns when the query is cleared.

export function loadCollapsed(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
  } catch {
    // Corrupt or unavailable storage — start fully expanded.
  }
  return {};
}

export function saveCollapsed(collapsed: Record<string, boolean>): void {
  try {
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed));
  } catch {
    // Quota/private-mode failures are non-fatal.
  }
}

// --- Sections ---------------------------------------------------------------

export interface Section {
  title: string;
  defs: Definition[];
}

function definitionMatches(d: Definition, q: string): boolean {
  return (
    q === '' ||
    d.name.toLowerCase().includes(q) ||
    (d.description ?? '').toLowerCase().includes(q) ||
    (d.category ?? '').toLowerCase().includes(q)
  );
}

/** Library definitions grouped by category, then the project's own. */
export function buildSections(all: Definition[], query: string): Section[] {
  const q = query.trim().toLowerCase();
  const byCat = new Map<string, Definition[]>();
  for (const d of all) {
    if (d.origin !== 'library' || !definitionMatches(d, q)) continue;
    const cat = d.category ?? 'Library';
    const list = byCat.get(cat) ?? [];
    list.push(d);
    byCat.set(cat, list);
  }
  const out: Section[] = [...byCat].map(([title, defs]) => ({ title, defs }));
  const user = all.filter((d) => d.origin === 'user' && definitionMatches(d, q));
  if (user.length > 0) out.push({ title: 'Project', defs: user });
  return out;
}

// --- Building blocks --------------------------------------------------------

export interface Block {
  key: string;
  label: string;
  hint: string;
  color: string;
  payload: PaletteDragPayload;
  place: (x: number, y: number) => void;
}

export const BLOCKS: Block[] = [
  {
    key: 'lit-number',
    label: 'Number',
    hint: 'Constant number',
    color: 'var(--type-number)',
    payload: { type: 'literal', literalType: 'number' },
    place: (x, y) => {
      store.addLiteralNode('number', 0, x, y);
    },
  },
  {
    key: 'lit-string',
    label: 'String',
    hint: 'Constant text',
    color: 'var(--type-string)',
    payload: { type: 'literal', literalType: 'string' },
    place: (x, y) => {
      store.addLiteralNode('string', '', x, y);
    },
  },
  {
    key: 'lit-boolean',
    label: 'Boolean',
    hint: 'true / false',
    color: 'var(--type-boolean)',
    payload: { type: 'literal', literalType: 'boolean' },
    place: (x, y) => {
      store.addLiteralNode('boolean', true, x, y);
    },
  },
  {
    key: 'lit-json',
    label: 'JSON',
    hint: 'Array or object constant',
    color: 'var(--type-object)',
    payload: { type: 'literal', literalType: 'json' },
    place: (x, y) => {
      store.addLiteralNode('json', [], x, y);
    },
  },
  {
    key: 'input',
    label: 'Input',
    hint: 'Function parameter',
    color: 'var(--accent)',
    payload: { type: 'input' },
    place: (x, y) => {
      store.addInputNode('x', 'number', x, y);
    },
  },
  {
    key: 'output',
    label: 'Output',
    hint: 'Return value (one per function)',
    color: 'var(--accent)',
    payload: { type: 'output' },
    place: (x, y) => {
      store.addOutputNode(x, y);
    },
  },
];

export function filterBlocks(query: string): Block[] {
  const q = query.trim().toLowerCase();
  if (q === '') return BLOCKS;
  return BLOCKS.filter(
    (b) => b.label.toLowerCase().includes(q) || b.hint.toLowerCase().includes(q),
  );
}

// --- Placing and dragging ---------------------------------------------------

let placeSeq = 0;

/** A sensible spot for click-to-place: to the right of the current graph,
 * with a small stagger so repeated clicks don't stack. */
function placePos(): { x: number; y: number } {
  let x = 240;
  let y = 180;
  const def = store.currentDef;
  if (def?.kind === 'graph' && def.body.nodes.length > 0) {
    x = Math.max(...def.body.nodes.map((n) => n.x)) + 240;
    y = Math.round(def.body.nodes.reduce((s, n) => s + n.y, 0) / def.body.nodes.length);
  }
  const k = placeSeq++ % 5;
  return { x: x + k * 24, y: y + k * 24 };
}

export function startDrag(e: DragEvent, payload: PaletteDragPayload): void {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData(PALETTE_DND_MIME, JSON.stringify(payload));
  e.dataTransfer.setData('text/plain', payload.type);
  e.dataTransfer.effectAllowed = 'copy';
}

export function placeDef(d: Definition): void {
  const { x, y } = placePos();
  store.addCallNode(d.id, x, y);
}

export function placeFnRef(d: Definition): void {
  const { x, y } = placePos();
  store.addFnRefNode(d.id, x, y);
}

export function placeBlock(b: Block): void {
  const { x, y } = placePos();
  b.place(x, y);
}

export function keyActivate(e: KeyboardEvent, fn: () => void): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fn();
  }
}
