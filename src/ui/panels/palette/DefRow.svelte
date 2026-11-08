<script lang="ts">
  import { store } from '../../../core/project.svelte';
  import type { Definition } from '../../../core/types';
  import { categoryColor } from '../panel-utils';
  import { keyActivate, placeDef, placeFnRef, startDrag } from './palette-model';

  let { def: d }: { def: Definition } = $props();
</script>

<div
  class="row"
  role="button"
  tabindex="0"
  draggable="true"
  title={d.description ?? d.name}
  ondragstart={(e) => startDrag(e, { type: 'call', defId: d.id })}
  onclick={() => placeDef(d)}
  onkeydown={(e) => keyActivate(e, () => placeDef(d))}
>
  <span class="dot" style:background={categoryColor(d.category)}></span>
  <span class="row-main">
    <span class="row-name">
      {d.name}
      {#if d.kind === 'code' && d.isEffect}
        <span class="fx" title="Effect">⚡</span>
      {/if}
    </span>
    {#if d.description}
      <span class="row-desc">{d.description}</span>
    {/if}
  </span>
  <span class="row-tools">
    <span
      class="chip"
      role="button"
      tabindex="0"
      draggable="true"
      title="Place as ƒ reference (for map / filter / reduce)"
      ondragstart={(e) => {
        e.stopPropagation();
        startDrag(e, { type: 'fnref', defId: d.id });
      }}
      onclick={(e) => {
        e.stopPropagation();
        placeFnRef(d);
      }}
      onkeydown={(e) => {
        e.stopPropagation();
        keyActivate(e, () => placeFnRef(d));
      }}>ƒ</span
    >
    {#if d.origin === 'user' && d.kind === 'graph'}
      <button
        class="chip open"
        title="Open definition"
        onclick={(e) => {
          e.stopPropagation();
          store.drillIn(d.id);
        }}
      >
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M5 3l6 5-6 5"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    {/if}
  </span>
</div>
