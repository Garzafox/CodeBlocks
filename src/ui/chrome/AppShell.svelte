<script lang="ts">
  /**
   * AppShell — full-viewport layout. The canvas fills everything; all chrome
   * floats above it Freeform-style: top toolbar, left palette, right tabbed
   * panel (Inspector | Code | Runs), bottom console strip + replay transport.
   */
  import { store } from '../../core/project.svelte';
  import FlowCanvas from '../canvas/FlowCanvas.svelte';
  import Palette from '../panels/Palette.svelte';
  import Inspector from '../panels/Inspector.svelte';
  import CodePane from '../panels/CodePane.svelte';
  import RunPanel from '../panels/RunPanel.svelte';
  import ReplayBar from '../replay/ReplayBar.svelte';
  import Toolbar from './Toolbar.svelte';
  import ConsoleStrip from './ConsoleStrip.svelte';

  type Tab = 'inspector' | 'code' | 'runs';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'inspector', label: 'Inspector' },
    { id: 'code', label: 'Code' },
    { id: 'runs', label: 'Runs' },
  ];

  let paletteOpen = $state(true);
  let panelOpen = $state(true);
  let activeTab = $state<Tab>('inspector');

  const def = $derived(store.currentDef);
  const graphDef = $derived(def?.kind === 'graph' ? def : null);
  const codeDef = $derived(def?.kind === 'code' ? def : null);

  function openInspector() {
    panelOpen = true;
    activeTab = 'inspector';
  }
</script>

<div class="shell">
  <div class="canvas-layer">
    {#if graphDef}
      <FlowCanvas />
    {:else if codeDef}
      <div class="empty-surface">
        <div class="empty-card">
          <svg
            viewBox="0 0 24 24"
            width="28"
            height="28"
            aria-hidden="true"
            class="empty-glyph"
          >
            <path
              d="M8.5 7 4 12l4.5 5M15.5 7 20 12l-4.5 5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <h2>{codeDef.name}</h2>
          <p>
            This is a code definition — it has no canvas. Edit its TypeScript source in
            the Inspector.
          </p>
          <pre class="code-preview">{codeDef.code}</pre>
          <button class="open-inspector" onclick={openInspector}>Open Inspector</button>
        </div>
      </div>
    {:else}
      <div class="empty-surface">
        <div class="empty-card">
          <h2>Nothing here</h2>
          <p>This definition no longer exists.</p>
          <button class="open-inspector" onclick={() => store.popTo(0)}
            >Back to main</button
          >
        </div>
      </div>
    {/if}
  </div>

  <div class="toolbar-slot">
    <Toolbar bind:paletteOpen bind:panelOpen />
  </div>

  {#if paletteOpen}
    <aside class="palette-slot">
      <Palette />
    </aside>
  {/if}

  {#if panelOpen}
    <aside class="side-panel">
      <div class="tab-strip" role="tablist" aria-label="Side panel tabs">
        {#each TABS as tab (tab.id)}
          <button
            class="tab"
            class:active={activeTab === tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onclick={() => (activeTab = tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </div>
      <div class="tab-body">
        {#if activeTab === 'inspector'}
          <Inspector />
        {:else if activeTab === 'code'}
          <CodePane />
        {:else}
          <RunPanel />
        {/if}
      </div>
    </aside>
  {/if}

  <div class="bottom-dock">
    <ReplayBar />
    <ConsoleStrip />
  </div>
</div>

<style>
  .shell {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  .canvas-layer {
    position: absolute;
    inset: 0;
    z-index: 0;
  }

  /* ----- code-definition / missing-definition surface ----- */

  .empty-surface {
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-canvas);
  }

  .empty-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    max-width: 440px;
    padding: 28px 32px;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    text-align: center;
  }

  .empty-glyph {
    color: var(--accent);
  }

  .empty-card h2 {
    margin: 0;
    font-size: var(--fs-lg);
    font-weight: 700;
    font-family: var(--font-mono);
  }

  .empty-card p {
    margin: 0;
    font-size: var(--fs-sm);
    color: var(--text-secondary);
    line-height: 1.5;
  }

  .code-preview {
    align-self: stretch;
    margin: 4px 0 0;
    padding: 10px 12px;
    max-height: 180px;
    overflow: auto;
    background: var(--bg-inset);
    border: 1px solid var(--border-panel);
    border-radius: 9px;
    font-size: var(--fs-xs);
    line-height: 1.6;
    color: var(--text-secondary);
    text-align: left;
    white-space: pre;
  }

  .open-inspector {
    margin-top: 4px;
    border: none;
    background: var(--accent);
    color: var(--text-invert);
    font-size: var(--fs-sm);
    font-weight: 600;
    padding: 7px 14px;
    border-radius: 9px;
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .open-inspector:hover {
    background: var(--accent-strong);
  }

  /* ----- floating chrome ----- */

  .toolbar-slot {
    position: absolute;
    top: 10px;
    left: 12px;
    right: 12px;
    z-index: 30;
    pointer-events: none;
  }
  .toolbar-slot :global(> *) {
    pointer-events: auto;
  }

  .palette-slot {
    position: absolute;
    top: 74px;
    left: 12px;
    bottom: 64px;
    width: 248px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    overflow: hidden;
  }
  .palette-slot :global(> *) {
    flex: 1;
    min-height: 0;
  }

  .side-panel {
    position: absolute;
    top: 74px;
    right: 12px;
    bottom: 64px;
    width: 320px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    overflow: hidden;
  }

  .tab-strip {
    display: flex;
    gap: 2px;
    padding: 6px;
    flex: none;
    border-bottom: 1px solid var(--border-panel);
    user-select: none;
  }

  .tab {
    flex: 1;
    border: none;
    background: transparent;
    font-size: var(--fs-sm);
    font-weight: 600;
    color: var(--text-secondary);
    padding: 6px 0;
    border-radius: 8px;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .tab:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .tab.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .tab-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }
  .tab-body :global(> *) {
    flex: 1;
    min-height: 0;
  }

  .bottom-dock {
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: 12px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 10px;
    pointer-events: none;
  }
</style>
