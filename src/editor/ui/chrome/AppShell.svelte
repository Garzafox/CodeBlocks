<script lang="ts">
  import FlowCanvas from '../canvas/FlowCanvas.svelte';
  import { getCamera } from '../canvas/camera';
  import CodePane from '../panels/CodePane.svelte';

  let panelOpen = $state(true);
  let code = $state('');
</script>

<div class="shell">
  <div class="canvas-layer">
    <FlowCanvas />
  </div>

  <header class="title-chip">
    <h1>Codemap</h1>
    <button class="toggle" onclick={() => void getCamera()?.fitAll()}>Fit</button>
    <button
      class="toggle"
      aria-pressed={panelOpen}
      onclick={() => (panelOpen = !panelOpen)}
    >
      Code
    </button>
  </header>

  <div class="empty-hint">
    <p>Nothing to show yet.</p>
    <p class="hint">Run <code>codemap serve</code> to load a snapshot or a diff.</p>
  </div>

  {#if panelOpen}
    <aside class="side-panel" aria-label="Code">
      <CodePane {code} />
    </aside>
  {/if}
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

  .title-chip {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px 6px 14px;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
  }
  .title-chip h1 {
    margin: 0 8px 0 0;
    font-size: var(--fs-lg);
    font-weight: 700;
  }

  .toggle {
    border: none;
    background: transparent;
    font-size: var(--fs-sm);
    font-weight: 600;
    color: var(--text-secondary);
    padding: 6px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .toggle:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .toggle[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .empty-hint {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 5;
    text-align: center;
    color: var(--text-tertiary);
    pointer-events: none;
  }
  .empty-hint p {
    margin: 0;
  }
  .empty-hint .hint {
    font-size: var(--fs-sm);
  }

  .side-panel {
    position: absolute;
    top: 74px;
    right: 12px;
    bottom: 168px;
    width: 320px;
    z-index: 10;
    display: flex;
    flex-direction: column;
  }
</style>
