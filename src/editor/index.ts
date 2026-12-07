/**
 * Public interface of the Editor context.
 */

import { mount } from 'svelte';
import App from './App.svelte';

export function mountEditor(target: HTMLElement): void {
  mount(App, { target });
}
