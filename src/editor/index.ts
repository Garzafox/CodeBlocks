/**
 * Public interface of the Editor context.
 * The root files import only this file (see ADR 0003).
 */

export { default as AppShell } from './ui/chrome/AppShell.svelte';
export { initOrchestrator } from './orchestrator.svelte';
