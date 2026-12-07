/**
 * Comparison: the identity of nodes across two snapshots, and the diff (ADR 0009).
 * Other code imports this context only through this file.
 */

export { diffSnapshots, type DiffInput } from './diff';
export { findIdentity, type Identity } from './identity';
