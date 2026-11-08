<script lang="ts">
  /**
   * Examples menu. Loading an example replaces the current project, which
   * only lives in localStorage, so the pick turns into a confirm step.
   */
  import { store } from '../../core/project.svelte';
  import { projectExamples, type ProjectExample } from '../../core/examples';
  import { act } from './actions';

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

<style>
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
</style>
