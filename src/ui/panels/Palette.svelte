<script lang="ts">
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { store } from '../../core/project.svelte';
  import type { Definition } from '../../core/types';
  import {
    categoryColor,
    PALETTE_DND_MIME,
    type PaletteDragPayload,
  } from './panel-utils';

  const BLOCKS_SECTION = 'Building blocks';
  const COLLAPSE_KEY = 'codeblocks.palette.collapsed.v1';

  let query = $state('');
  let placeSeq = 0;

  // --- Collapsible sections -------------------------------------------------
  // Persisted so the palette keeps its shape across reloads. While a search is
  // active every section opens, so matches can never hide behind a collapsed
  // header; the stored state returns when the query is cleared.

  function loadCollapsed(): Record<string, boolean> {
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

  let collapsed = $state<Record<string, boolean>>(loadCollapsed());

  $effect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed));
    } catch {
      // Quota/private-mode failures are non-fatal.
    }
  });

  const searching = $derived(query.trim() !== '');

  function isOpen(title: string): boolean {
    return searching || !collapsed[title];
  }

  function toggleSection(title: string) {
    collapsed = { ...collapsed, [title]: !collapsed[title] };
  }

  interface Section {
    title: string;
    defs: Definition[];
  }

  const sections = $derived.by((): Section[] => {
    const q = query.trim().toLowerCase();
    const matches = (d: Definition) =>
      q === '' ||
      d.name.toLowerCase().includes(q) ||
      (d.description ?? '').toLowerCase().includes(q) ||
      (d.category ?? '').toLowerCase().includes(q);
    const all = store.index.all();
    const byCat = new Map<string, Definition[]>();
    for (const d of all) {
      if (d.origin !== 'library' || !matches(d)) continue;
      const cat = d.category ?? 'Library';
      const list = byCat.get(cat) ?? [];
      list.push(d);
      byCat.set(cat, list);
    }
    const out: Section[] = [...byCat].map(([title, defs]) => ({ title, defs }));
    const user = all.filter((d) => d.origin === 'user' && matches(d));
    if (user.length > 0) out.push({ title: 'Project', defs: user });
    return out;
  });

  interface Block {
    key: string;
    label: string;
    hint: string;
    color: string;
    payload: PaletteDragPayload;
    place: (x: number, y: number) => void;
  }

  const blocks: Block[] = [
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

  const visibleBlocks = $derived.by((): Block[] => {
    const q = query.trim().toLowerCase();
    if (q === '') return blocks;
    return blocks.filter(
      (b) => b.label.toLowerCase().includes(q) || b.hint.toLowerCase().includes(q),
    );
  });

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

  function startDrag(e: DragEvent, payload: PaletteDragPayload) {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(PALETTE_DND_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.type);
    e.dataTransfer.effectAllowed = 'copy';
  }

  function placeDef(d: Definition) {
    const { x, y } = placePos();
    store.addCallNode(d.id, x, y);
  }

  function placeFnRef(d: Definition) {
    const { x, y } = placePos();
    store.addFnRefNode(d.id, x, y);
  }

  function placeBlock(b: Block) {
    const { x, y } = placePos();
    b.place(x, y);
  }

  function keyActivate(e: KeyboardEvent, fn: () => void) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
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
        <button
          class="section-title"
          aria-expanded={isOpen(section.title)}
          onclick={() => toggleSection(section.title)}
        >
          <svg
            class="chev"
            class:open={isOpen(section.title)}
            width="9"
            height="9"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 3.5l5 4.5-5 4.5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="section-name">{section.title}</span>
          <span class="section-count">{section.defs.length}</span>
        </button>
        {#if isOpen(section.title)}
          <div
            class="section-body"
            transition:slide={{ duration: 160, easing: cubicOut }}
          >
            {#each section.defs as d (d.id)}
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
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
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
            {/each}
          </div>
        {/if}
      </div>
    {/each}

    {#if visibleBlocks.length > 0}
      <div class="section">
        <button
          class="section-title"
          aria-expanded={isOpen(BLOCKS_SECTION)}
          onclick={() => toggleSection(BLOCKS_SECTION)}
        >
          <svg
            class="chev"
            class:open={isOpen(BLOCKS_SECTION)}
            width="9"
            height="9"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 3.5l5 4.5-5 4.5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="section-name">{BLOCKS_SECTION}</span>
          <span class="section-count">{visibleBlocks.length}</span>
        </button>
        {#if isOpen(BLOCKS_SECTION)}
          <div
            class="section-body"
            transition:slide={{ duration: 160, easing: cubicOut }}
          >
            {#each visibleBlocks as b (b.key)}
              <div
                class="row"
                role="button"
                tabindex="0"
                draggable="true"
                title={b.hint}
                ondragstart={(e) => startDrag(e, b.payload)}
                onclick={() => placeBlock(b)}
                onkeydown={(e) => keyActivate(e, () => placeBlock(b))}
              >
                <span class="dot hollow" style:border-color={b.color}></span>
                <span class="row-main">
                  <span class="row-name">{b.label}</span>
                  <span class="row-desc">{b.hint}</span>
                </span>
              </div>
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

  .section-title {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 100%;
    margin-top: 6px;
    padding: 5px 6px 4px;
    border: none;
    border-radius: 7px;
    background: transparent;
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--text-tertiary);
    text-align: left;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .section-title:hover {
    background: var(--bg-hover);
    color: var(--text-secondary);
  }
  .section-title:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .section-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .section-count {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0;
    color: var(--text-tertiary);
    opacity: 0.75;
  }
  .chev {
    flex: none;
    color: var(--text-tertiary);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .chev.open {
    transform: rotate(90deg);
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

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 8px;
    cursor: grab;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .row:hover {
    background: var(--bg-hover);
  }
  .row:active {
    background: var(--bg-active);
    cursor: grabbing;
  }
  .row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .dot.hollow {
    background: transparent;
    border: 2px solid var(--type-unknown);
  }

  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
  }
  .row-name {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-sm);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .fx {
    font-size: 10px;
    line-height: 1;
  }
  .row-desc {
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row-tools {
    display: flex;
    align-items: center;
    gap: 4px;
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .row:hover .row-tools,
  .row:focus-within .row-tools {
    opacity: 1;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 19px;
    height: 19px;
    padding: 0;
    border: 1px solid var(--border-panel);
    border-radius: 5px;
    background: var(--bg-panel-solid);
    color: var(--text-secondary);
    font-family: var(--font-mono);
    font-size: 11px;
    line-height: 1;
    cursor: grab;
    transition:
      color var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .chip:hover {
    color: var(--accent);
    border-color: var(--accent);
  }
  button.chip.open {
    cursor: pointer;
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
