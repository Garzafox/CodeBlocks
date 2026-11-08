<script lang="ts">
  /**
   * Toolbar — floating top bar. Left: app mark + editable project name.
   * Center: breadcrumbs. Right: typecheck status pill, Run/Cancel, Export,
   * panel toggles.
   */
  import { getActions, type AppActions } from '../../core/contracts';
  import { store } from '../../core/project.svelte';
  import { projectExamples, type ProjectExample } from '../../core/examples';
  import Breadcrumbs from './Breadcrumbs.svelte';

  let {
    paletteOpen = $bindable(true),
    panelOpen = $bindable(true),
  }: { paletteOpen?: boolean; panelOpen?: boolean } = $props();

  /** Actions register at integration time — stay inert until then. */
  function act(): AppActions | null {
    try {
      return getActions();
    } catch {
      return null;
    }
  }

  const running = $derived(store.runState.status === 'running');
  const replaying = $derived(store.runState.status === 'replay');

  const errorCount = $derived.by(() => {
    const tc = store.typecheck;
    if (!tc) return 0;
    let n = 0;
    for (const errs of Object.values(tc.edgeErrors)) n += errs.length;
    for (const errs of Object.values(tc.defErrors)) n += errs.length;
    return n;
  });

  function onRunClick() {
    const actions = act();
    if (!actions) return;
    if (running) actions.cancelRun();
    else void actions.run();
  }

  function onExport() {
    void act()?.exportZip();
  }

  // --- Examples menu --------------------------------------------------------
  // Loading an example replaces the current project, which only lives in
  // localStorage — so the pick turns into a confirm step rather than firing.

  let examplesOpen = $state(false);
  let pendingExample = $state<ProjectExample | null>(null);

  function closeExamples() {
    examplesOpen = false;
    pendingExample = null;
  }

  function loadExample(example: ProjectExample) {
    store.loadProject(example.build());
    act()?.stopReplay();
    closeExamples();
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') closeExamples();
  }}
  onpointerdown={(e) => {
    if (!examplesOpen) return;
    const el = e.target;
    if (el instanceof Element && el.closest('.examples')) return;
    closeExamples();
  }}
/>

<header class="toolbar">
  <div class="side left">
    <span class="app-mark" title="CodeBlocks">
      <svg viewBox="0 0 18 18" width="17" height="17" aria-hidden="true">
        <rect x="1.5" y="1.5" width="6.4" height="6.4" rx="1.8" fill="var(--accent)" />
        <rect
          x="10.1"
          y="1.5"
          width="6.4"
          height="6.4"
          rx="1.8"
          fill="var(--cat-arrays)"
          opacity="0.85"
        />
        <rect
          x="1.5"
          y="10.1"
          width="6.4"
          height="6.4"
          rx="1.8"
          fill="var(--cat-effects)"
          opacity="0.85"
        />
        <rect
          x="10.1"
          y="10.1"
          width="6.4"
          height="6.4"
          rx="1.8"
          fill="var(--cat-project)"
          opacity="0.85"
        />
      </svg>
      <span class="app-name">CodeBlocks</span>
    </span>
    <span class="divider"></span>
    <input
      class="project-name"
      bind:value={store.project.name}
      spellcheck="false"
      aria-label="Project name"
      title="Rename project"
    />

    <div class="examples">
      <button
        class="menu-btn"
        class:on={examplesOpen}
        onclick={() => (examplesOpen ? closeExamples() : (examplesOpen = true))}
        title="Load an example project"
        aria-haspopup="menu"
        aria-expanded={examplesOpen}
      >
        Examples
        <svg viewBox="0 0 16 16" width="9" height="9" aria-hidden="true">
          <path
            d="M3.5 6 8 10.5 12.5 6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      {#if examplesOpen}
        <div class="menu" role="menu">
          {#if pendingExample}
            <div class="confirm">
              <p class="confirm-text">
                Load <strong>{pendingExample.name}</strong>? This replaces the current
                project.
              </p>
              <div class="confirm-row">
                <button class="mini" onclick={closeExamples}>Cancel</button>
                <button class="mini primary" onclick={() => loadExample(pendingExample!)}>
                  Replace
                </button>
              </div>
            </div>
          {:else}
            {#each projectExamples as example (example.id)}
              <button
                class="menu-item"
                role="menuitem"
                onclick={() => (pendingExample = example)}
              >
                <span class="mi-name">{example.name}</span>
                <span class="mi-desc">{example.description}</span>
              </button>
            {/each}
          {/if}
        </div>
      {/if}
    </div>
  </div>

  <div class="center">
    <Breadcrumbs />
  </div>

  <div class="side right">
    {#if errorCount > 0}
      <span class="pill error" title="Typecheck errors">
        <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
          <path
            d="M8 1.8 15 13.6H1Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
          <path
            d="M8 6.4v3.2"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
          />
          <circle cx="8" cy="11.6" r="0.9" fill="currentColor" />
        </svg>
        {errorCount}
      </span>
    {:else if store.typecheck}
      <span class="pill ok" title="No type errors">
        <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
          <path
            d="M3 8.4 6.5 12 13 4.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
    {/if}

    <button
      class="run-btn"
      class:cancel={running}
      onclick={onRunClick}
      disabled={replaying}
      title={running ? 'Cancel run' : 'Run main()'}
    >
      {#if running}
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <rect x="3.5" y="3.5" width="9" height="9" rx="2" fill="currentColor" />
        </svg>
        Cancel
      {:else}
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M4.5 2.9c0-.86.93-1.4 1.68-.97l8 4.6a1.12 1.12 0 0 1 0 1.94l-8 4.6a1.12 1.12 0 0 1-1.68-.97Z"
            fill="currentColor"
          />
        </svg>
        Run
      {/if}
    </button>

    <button
      class="tool-btn"
      onclick={onExport}
      title="Export project as zip"
      aria-label="Export project as zip"
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path
          d="M8 2v7.2m0 0L5 6.4m3 2.8 3-2.8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path
          d="M2.8 11v1.4a1.6 1.6 0 0 0 1.6 1.6h7.2a1.6 1.6 0 0 0 1.6-1.6V11"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
        />
      </svg>
    </button>

    <span class="divider"></span>

    <button
      class="tool-btn"
      class:on={paletteOpen}
      onclick={() => (paletteOpen = !paletteOpen)}
      title="Toggle palette"
      aria-label="Toggle palette"
      aria-pressed={paletteOpen}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <rect
          x="1.8"
          y="2.6"
          width="12.4"
          height="10.8"
          rx="2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <path d="M6.2 2.6v10.8" stroke="currentColor" stroke-width="1.4" />
        <path
          d="M3.4 5.2h1.4M3.4 7.4h1.4"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>
    </button>

    <button
      class="tool-btn"
      class:on={panelOpen}
      onclick={() => (panelOpen = !panelOpen)}
      title="Toggle side panel"
      aria-label="Toggle side panel"
      aria-pressed={panelOpen}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <rect
          x="1.8"
          y="2.6"
          width="12.4"
          height="10.8"
          rx="2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <path d="M9.8 2.6v10.8" stroke="currentColor" stroke-width="1.4" />
        <path
          d="M11.2 5.2h1.4M11.2 7.4h1.4"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</header>

<style>
  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    height: var(--toolbar-h);
    padding: 0 12px;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    pointer-events: auto;
    user-select: none;
  }

  .side {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
  }
  .side.right {
    justify-content: flex-end;
  }

  .center {
    display: flex;
    justify-content: center;
    flex: 1.2;
    min-width: 0;
  }

  .app-mark {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex: none;
  }
  .app-name {
    font-size: var(--fs-md);
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .divider {
    width: 1px;
    height: 20px;
    background: var(--border-panel);
    flex: none;
  }

  .project-name {
    border: 1px solid transparent;
    background: transparent;
    font-family: inherit;
    font-size: var(--fs-sm);
    color: var(--text-secondary);
    padding: 4px 8px;
    border-radius: 7px;
    min-width: 60px;
    max-width: 180px;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .project-name:hover {
    background: var(--bg-hover);
  }
  .project-name:focus {
    outline: none;
    background: var(--bg-panel-solid);
    border-color: var(--accent);
    color: var(--text-primary);
  }

  .examples {
    position: relative;
    flex: none;
  }

  .menu-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: 1px solid transparent;
    background: transparent;
    font-family: inherit;
    font-size: var(--fs-sm);
    font-weight: 500;
    color: var(--text-secondary);
    padding: 4px 8px;
    border-radius: 7px;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .menu-btn:hover,
  .menu-btn.on {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .menu {
    position: absolute;
    top: calc(100% + 7px);
    left: 0;
    z-index: 20;
    width: 268px;
    padding: 5px;
    background: var(--bg-panel-solid);
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .menu-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    border-radius: 7px;
    padding: 7px 9px;
    cursor: pointer;
    color: var(--text-primary);
    transition: background var(--dur-fast) var(--ease-out);
  }
  .menu-item:hover {
    background: var(--bg-hover);
  }
  .mi-name {
    font-size: var(--fs-sm);
    font-weight: 600;
  }
  .mi-desc {
    font-size: var(--fs-xs);
    line-height: 1.4;
    color: var(--text-tertiary);
    white-space: normal;
  }

  .confirm {
    padding: 8px 9px 7px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .confirm-text {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: 1.45;
    color: var(--text-secondary);
  }
  .confirm-text strong {
    color: var(--text-primary);
  }
  .confirm-row {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .mini {
    border: 1px solid var(--border-panel);
    background: var(--bg-panel-solid);
    border-radius: 7px;
    padding: 4px 10px;
    font-family: inherit;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .mini:hover {
    background: var(--bg-hover);
  }
  .mini.primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--text-invert);
  }
  .mini.primary:hover {
    background: var(--accent-strong);
  }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 3px 8px;
    border-radius: 999px;
    flex: none;
  }
  .pill.error {
    color: var(--error);
    background: var(--error-soft);
  }
  .pill.ok {
    color: var(--ok);
    background: var(--ok-soft);
  }

  .run-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: none;
    background: var(--accent);
    color: var(--text-invert);
    font-size: var(--fs-sm);
    font-weight: 600;
    padding: 6px 12px;
    border-radius: 9px;
    cursor: pointer;
    flex: none;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .run-btn:hover:not(:disabled) {
    background: var(--accent-strong);
  }
  .run-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .run-btn.cancel {
    background: var(--error);
  }
  .run-btn.cancel:hover {
    background: #c93a3f;
  }

  .tool-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    flex: none;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .tool-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .tool-btn.on {
    color: var(--accent);
    background: var(--accent-soft);
  }
</style>
