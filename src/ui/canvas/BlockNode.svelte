<script lang="ts">
  import { Handle, Position, type NodeProps } from '@xyflow/svelte';
  import { store } from '../../core/project.svelte';
  import {
    literalPreview,
    nodeStateKey,
    portTypeKey,
    typeColorOf,
    type BlockFlowNode,
  } from './adapter';

  let { id, data, selected }: NodeProps<BlockFlowNode> = $props();

  const kind = $derived(data.node.kind);
  const stateKey = $derived(nodeStateKey(data.defId, id));
  const active = $derived(store.debug.activeNodes.includes(stateKey));
  const visited = $derived(!active && store.debug.visitedNodes.includes(stateKey));
  const hasError = $derived(
    store.debug.errorNodes.includes(stateKey) ||
      data.refMissing === true ||
      store.codegenProblems.some((p) => p.defId === data.defId && p.nodeId === id),
  );

  function typeTextOf(portId: string): string {
    return (
      store.typecheck?.portTypes[portTypeKey(data.defId, id, portId)] ??
      data.declaredTypes[portId] ??
      'unknown'
    );
  }

  function drillIn(event: MouseEvent) {
    event.stopPropagation();
    if (data.node.defId) store.drillIn(data.node.defId);
  }
</script>

{#snippet drillButton()}
  <button class="drill nodrag nopan" title="Open definition" onclick={drillIn}>
    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
      <circle
        cx="5"
        cy="5"
        r="3.4"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <path
        d="M7.6 7.6 L10.4 10.4"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </svg>
  </button>
{/snippet}

{#snippet outHandle()}
  <Handle
    id="out"
    type="source"
    position={Position.Right}
    class="port-handle out-handle"
    style={`border-color: ${typeColorOf(typeTextOf('out'))}`}
    title={typeTextOf('out')}
  />
{/snippet}

{#if kind === 'call'}
  <div
    class="card call"
    class:selected
    class:active
    class:visited
    class:has-error={hasError}
  >
    <header>
      <span class="cat-dot" style={`background: ${data.tint}`}></span>
      <span class="name">{data.refName ?? 'missing'}</span>
      {#if data.refIsEffect}
        <svg class="bolt" viewBox="0 0 10 12" width="9" height="11" aria-label="effect">
          <path
            d="M6 0.5 L1.5 6.6 H4.3 L3.6 11.5 L8.5 5.2 H5.4 Z"
            fill="var(--cat-effects)"
          />
        </svg>
      {/if}
      <span class="spacer"></span>
      {#if data.drillable}
        {@render drillButton()}
      {/if}
    </header>
    {#if data.ports.inputs.length > 0}
      <div class="ports">
        {#each data.ports.inputs as port (port.id)}
          <div class="port-row" title={typeTextOf(port.id)}>
            <Handle
              id={port.id}
              type="target"
              position={Position.Left}
              class={`port-handle in-handle${port.lazy ? ' lazy' : ''}`}
              style={`border-color: ${typeColorOf(typeTextOf(port.id))}`}
            />
            <span class="port-label">{port.label}</span>
          </div>
        {/each}
      </div>
    {/if}
    {@render outHandle()}
  </div>
{:else if kind === 'fnref'}
  <div
    class="chip fnref"
    class:selected
    class:active
    class:visited
    class:has-error={hasError}
    title={typeTextOf('out')}
  >
    <span class="fn-glyph">ƒ</span>
    <span class="name">{data.refName ?? 'missing'}</span>
    {#if data.drillable}
      {@render drillButton()}
    {/if}
    {@render outHandle()}
  </div>
{:else if kind === 'literal'}
  <div
    class="card literal"
    class:selected
    class:active
    class:visited
    class:has-error={hasError}
    title={typeTextOf('out')}
  >
    <span class="literal-type">{data.node.literalType}</span>
    <span class="literal-value">{literalPreview(data.node)}</span>
    {@render outHandle()}
  </div>
{:else if kind === 'input'}
  <div
    class="chip pill input-pill"
    class:selected
    class:active
    class:visited
    class:has-error={hasError}
    title={typeTextOf('out')}
  >
    <span class="pill-tag">in</span>
    <span class="name">{data.node.portName ?? 'input'}</span>
    <span class="pill-type">{data.node.declaredType ?? 'unknown'}</span>
    {@render outHandle()}
  </div>
{:else}
  <div
    class="chip pill output-pill"
    class:selected
    class:active
    class:visited
    class:has-error={hasError}
    title={typeTextOf('in')}
  >
    <Handle
      id="in"
      type="target"
      position={Position.Left}
      class="port-handle in-handle"
      style={`border-color: ${typeColorOf(typeTextOf('in'))}`}
    />
    <span class="pill-tag">out</span>
    <span class="name">output</span>
  </div>
{/if}

<style>
  .card,
  .chip {
    position: relative;
    background: var(--node-bg);
    border: 1px solid var(--border-node);
    box-shadow: var(--node-shadow);
    font-family: var(--font-ui);
    font-size: var(--fs-sm);
    color: var(--text-primary);
    transition:
      box-shadow var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .card {
    border-radius: var(--node-radius);
    min-width: 150px;
  }
  .card:hover,
  .chip:hover {
    border-color: var(--border-strong);
  }

  /* --- execution / error / selection states (order matters) --------------- */
  .visited {
    border-color: var(--exec-visited);
  }
  .has-error {
    border-color: transparent;
    box-shadow:
      0 0 0 1.5px var(--error),
      var(--node-shadow);
  }
  .active {
    border-color: transparent;
    box-shadow:
      0 0 0 2px var(--exec-active),
      0 0 16px 2px var(--exec-active-glow);
  }
  .selected {
    border-color: transparent;
    box-shadow: var(--node-shadow-selected);
  }

  /* --- call card ---------------------------------------------------------- */
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    height: var(--node-header-h);
    padding: 0 10px;
  }
  .card.call .ports {
    border-top: 1px solid var(--border-panel);
  }
  .cat-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .name {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bolt {
    flex: none;
    margin-top: 1px;
  }
  .spacer {
    flex: 1;
  }
  .drill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    margin: 0;
    flex: none;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-tertiary);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .drill:hover {
    background: var(--bg-hover);
    color: var(--accent);
  }

  .ports {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 0;
  }
  .port-row {
    position: relative;
    display: flex;
    align-items: center;
    height: 20px;
    padding: 0 12px;
  }
  .port-label {
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    white-space: nowrap;
  }

  /* --- literal ------------------------------------------------------------ */
  .card.literal {
    min-width: 90px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 6px 12px 7px;
  }
  .literal-type {
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-tertiary);
  }
  .literal-value {
    font-family: var(--font-mono);
    font-size: var(--fs-md);
    color: var(--text-primary);
    white-space: nowrap;
  }

  /* --- chips & pills ------------------------------------------------------ */
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    padding: 5px 12px;
  }
  .fn-glyph {
    font-family: var(--font-mono);
    font-style: italic;
    font-weight: 600;
    color: var(--type-function);
  }
  .chip .drill {
    margin-right: -4px;
  }
  .pill-tag {
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-invert);
    background: var(--cat-project);
    border-radius: 999px;
    padding: 1.5px 6px;
    flex: none;
  }
  .output-pill .pill-tag {
    background: var(--accent);
  }
  .pill-type {
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-tertiary);
  }

  /* --- handles ------------------------------------------------------------
   * The xyflow base CSS centers handle-left/right on the edge of the nearest
   * positioned ancestor (.port-row for inputs, the card/chip for out/in). We
   * only restyle the dot and preserve the base centering transform on hover. */
  :global(.svelte-flow__handle.port-handle) {
    width: 8px;
    height: 8px;
    min-width: 8px;
    min-height: 8px;
    background: var(--node-bg);
    border-width: 2px;
    border-style: solid;
    border-radius: 50%;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  :global(.svelte-flow__handle.port-handle.lazy) {
    border-style: dashed;
  }
  :global(.svelte-flow__handle-left.port-handle:hover),
  :global(.svelte-flow__handle-left.port-handle.connectingfrom),
  :global(.svelte-flow__handle-left.port-handle.connectionindicator) {
    transform: translate(-50%, -50%) scale(1.35);
  }
  :global(.svelte-flow__handle-right.port-handle:hover),
  :global(.svelte-flow__handle-right.port-handle.connectingfrom),
  :global(.svelte-flow__handle-right.port-handle.connectionindicator) {
    transform: translate(50%, -50%) scale(1.35);
  }
</style>
