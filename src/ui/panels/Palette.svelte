<script lang="ts">
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { store } from '../../core/project.svelte';
  import './palette/palette.css';
  import BlockRow from './palette/BlockRow.svelte';
  import DefRow from './palette/DefRow.svelte';
  import SectionHeader from './palette/SectionHeader.svelte';
  import {
    BLOCKS_SECTION,
    buildSections,
    filterBlocks,
    loadCollapsed,
    saveCollapsed,
  } from './palette/palette-model';

  let query = $state('');
  let collapsed = $state<Record<string, boolean>>(loadCollapsed());

  $effect(() => {
    saveCollapsed(collapsed);
  });

  const searching = $derived(query.trim() !== '');

  function isOpen(title: string): boolean {
    return searching || !collapsed[title];
  }

  function toggleSection(title: string) {
    collapsed = { ...collapsed, [title]: !collapsed[title] };
  }

  const sections = $derived(buildSections(store.index.all(), query));
  const visibleBlocks = $derived(filterBlocks(query));

  /** Every section title currently rendered, in display order. */
  const allTitles = $derived([
    ...sections.map((s) => s.title),
    ...(visibleBlocks.length > 0 ? [BLOCKS_SECTION] : []),
  ]);

  const allCollapsed = $derived(
    allTitles.length > 0 && allTitles.every((t) => collapsed[t]),
  );

  function toggleAll() {
    const next: Record<string, boolean> = { ...collapsed };
    const collapsing = !allCollapsed;
    for (const t of allTitles) next[t] = collapsing;
    collapsed = next;
  }
</script>

<div class="panel palette">
  <div class="search-wrap">
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5" />
      <path
        d="M10.5 10.5L14 14"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
      />
    </svg>
    <input
      class="search"
      type="text"
      placeholder="Search blocks"
      spellcheck="false"
      bind:value={query}
    />
    <button
      class="collapse-all"
      title={allCollapsed ? 'Expand all sections' : 'Collapse all sections'}
      aria-label={allCollapsed ? 'Expand all sections' : 'Collapse all sections'}
      disabled={searching || allTitles.length === 0}
      onclick={toggleAll}
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        {#if allCollapsed}
          <path
            d="M4 6.5l4 3.5 4-3.5"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        {:else}
          <path
            d="M4 9.5l4-3.5 4 3.5"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        {/if}
      </svg>
    </button>
  </div>

  <div class="scroll">
    {#each sections as section (section.title)}
      <div class="section">
        <SectionHeader
          title={section.title}
          count={section.defs.length}
          open={isOpen(section.title)}
          ontoggle={() => toggleSection(section.title)}
        />
        {#if isOpen(section.title)}
          <div
            class="section-body"
            transition:slide={{ duration: 160, easing: cubicOut }}
          >
            {#each section.defs as d (d.id)}
              <DefRow def={d} />
            {/each}
          </div>
        {/if}
      </div>
    {/each}

    {#if visibleBlocks.length > 0}
      <div class="section">
        <SectionHeader
          title={BLOCKS_SECTION}
          count={visibleBlocks.length}
          open={isOpen(BLOCKS_SECTION)}
          ontoggle={() => toggleSection(BLOCKS_SECTION)}
        />
        {#if isOpen(BLOCKS_SECTION)}
          <div
            class="section-body"
            transition:slide={{ duration: 160, easing: cubicOut }}
          >
            {#each visibleBlocks as b (b.key)}
              <BlockRow block={b} />
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if sections.length === 0 && visibleBlocks.length === 0}
      <div class="empty">No blocks match &ldquo;{query}&rdquo;</div>
    {/if}
  </div>

  <div class="footer">
    <button
      class="new-btn"
      title="Create a reusable graph function"
      onclick={() => store.drillIn(store.createGraphDefinition())}>+ Function</button
    >
    <button
      class="new-btn"
      title="Create a TypeScript code node (escape hatch)"
      onclick={() => store.drillIn(store.createCodeDefinition())}>+ Code node</button
    >
  </div>
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--bg-panel);
    -webkit-backdrop-filter: blur(var(--panel-blur));
    backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    overflow: hidden;
    font-size: var(--fs-sm);
    color: var(--text-primary);
  }
  .search-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 10px 8px;
    border-bottom: 1px solid var(--border-panel);
  }
  .search-wrap svg {
    flex: none;
    color: var(--text-tertiary);
  }
  .search {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--border-panel);
    background: var(--bg-inset);
    border-radius: 7px;
    padding: 4px 8px;
    font: inherit;
    font-size: var(--fs-sm);
    color: var(--text-primary);
    outline: none;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  .search::placeholder {
    color: var(--text-tertiary);
  }
  .search:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 2px 6px 8px;
  }
  .collapse-all {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 23px;
    height: 23px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--text-tertiary);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .collapse-all:hover:not(:disabled) {
    background: var(--bg-hover);
    border-color: var(--border-panel);
    color: var(--text-primary);
  }
  .collapse-all:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .empty {
    padding: 22px 10px;
    text-align: center;
    color: var(--text-tertiary);
  }
  .footer {
    display: flex;
    gap: 6px;
    padding: 8px;
    border-top: 1px solid var(--border-panel);
  }
  .new-btn {
    flex: 1;
    padding: 5px 0;
    border: 1px solid var(--border-panel);
    border-radius: 7px;
    background: var(--bg-panel-solid);
    color: var(--text-primary);
    font-size: var(--fs-sm);
    font-weight: 500;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .new-btn:hover {
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }
</style>
