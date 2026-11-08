/**
 * Shared helpers for the floating panels (Palette / Inspector / CodePane /
 * RunPanel). UI-only — no engine imports.
 */

import type { DefinitionId, LiteralType } from '@codeblocks/core/modeling';

/** MIME type of palette drags — the canvas drop handler reads this key. */
export const PALETTE_DND_MIME = 'application/codeblocks';

/** Drag payload contract shared with the canvas drop handler. */
export type PaletteDragPayload =
  | { type: 'call'; defId: DefinitionId }
  | { type: 'fnref'; defId: DefinitionId }
  | { type: 'literal'; literalType: LiteralType }
  | { type: 'input' }
  | { type: 'output' };

const CATEGORY_COLORS: Record<string, string> = {
  Math: 'var(--cat-math)',
  Logic: 'var(--cat-logic)',
  Strings: 'var(--cat-strings)',
  Arrays: 'var(--cat-arrays)',
  Objects: 'var(--cat-objects)',
  Effects: 'var(--cat-effects)',
  Project: 'var(--cat-project)',
};

export function categoryColor(category: string | undefined): string {
  return CATEGORY_COLORS[category ?? ''] ?? 'var(--type-unknown)';
}

export function formatDuration(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

/** Compact relative timestamp ("just now", "4m ago", …). */
export function relativeTime(ts: number, now: number): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString();
}
