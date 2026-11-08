import type { CodeDefinition } from '../core/types';

/** Build a library definition. Library entries are code definitions. */
export const def = (
  partial: Omit<CodeDefinition, 'kind' | 'origin'>,
): CodeDefinition => ({
  kind: 'code',
  origin: 'library',
  ...partial,
});
