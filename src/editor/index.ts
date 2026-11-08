/**
 * Public interface of the Editor context.
 * The root files import only this file and the `adapters/index.ts` files (see ADR 0003 and 0005).
 */

import { mount } from 'svelte';
import App from './App.svelte';
import type { AppPorts } from './ports';

export type { AppPorts, FileDownloader, PreferenceStore, ProjectStorage } from './ports';

/** Shows the editor in `target`. The caller gives all the service ports. */
export function mountEditor(target: HTMLElement, ports: AppPorts): void {
  mount(App, { target, props: { ports } });
}
