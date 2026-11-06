const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function random(len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return s;
}

export function newNodeId(): string {
  return `n_${random(8)}`;
}

export function newEdgeId(): string {
  return `e_${random(8)}`;
}

export function newDefinitionId(): string {
  return `def_${random(8)}`;
}

export function newRunId(): string {
  return `run_${Date.now().toString(36)}_${random(6)}`;
}

/** Turn an arbitrary label into a valid TS identifier. */
export function sanitizeIdentifier(label: string): string {
  let id = label.replace(/[^A-Za-z0-9_$]/g, '_');
  if (!/^[A-Za-z_$]/.test(id)) id = `_${id}`;
  return id || '_fn';
}
