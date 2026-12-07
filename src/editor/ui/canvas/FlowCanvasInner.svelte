<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    SvelteFlow,
    useSvelteFlow,
    type Edge,
    type Node,
  } from '@xyflow/svelte';
  import { registerCamera } from './camera';

  const { fitView } = useSvelteFlow();

  let nodes = $state.raw<Node[]>([]);
  let edges = $state.raw<Edge[]>([]);

  onMount(() => {
    registerCamera({
      async focusNode(nodeId, opts) {
        await fitView({
          nodes: [{ id: nodeId }],
          duration: opts?.duration ?? 650,
          padding: opts?.padding ?? 0.35,
          maxZoom: opts?.tight ? 1.75 : 1.25,
          interpolate: 'smooth',
        });
      },
      async fitAll(opts) {
        await fitView({
          duration: opts?.duration ?? 650,
          padding: opts?.padding ?? 0.2,
          maxZoom: 1.25,
          interpolate: 'smooth',
        });
      },
    });
    return () => registerCamera(null);
  });
</script>

<div class="canvas-host" role="presentation">
  <SvelteFlow
    bind:nodes
    bind:edges
    nodesConnectable={false}
    deleteKey={null}
    fitView
    fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
    minZoom={0.15}
    maxZoom={2.5}
    panOnScroll
    zoomOnScroll={false}
    colorMode="light"
    class="flow-canvas"
  >
    <Background
      variant={BackgroundVariant.Dots}
      bgColor="var(--bg-canvas)"
      patternColor="var(--bg-canvas-dots)"
      gap={24}
      size={1.5}
    />
    <Controls position="bottom-left" showLock={false} class="canvas-controls" />
    <MiniMap
      position="bottom-right"
      width={180}
      height={120}
      nodeStrokeWidth={0}
      maskColor="var(--bg-hover)"
      class="canvas-minimap"
      pannable
      zoomable
    />
  </SvelteFlow>
</div>

<style>
  .canvas-host {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }

  .canvas-host :global(.flow-canvas) {
    width: 100%;
    height: 100%;
  }

  /* Selection rectangle */
  .canvas-host :global(.svelte-flow__selection) {
    background: var(--accent-soft);
    border: 1px solid var(--accent);
    border-radius: 4px;
  }

  /* Zoom controls */
  .canvas-host :global(.svelte-flow__controls) {
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid var(--border-panel);
    box-shadow: var(--panel-shadow);
    margin: 16px;
  }
  .canvas-host :global(.svelte-flow__controls-button) {
    width: 28px;
    height: 28px;
    background: var(--bg-panel-solid);
    border: none;
    border-bottom: 1px solid var(--border-panel);
    color: var(--text-secondary);
    transition: background var(--dur-fast) var(--ease-out);
  }
  .canvas-host :global(.svelte-flow__controls-button:last-child) {
    border-bottom: none;
  }
  .canvas-host :global(.svelte-flow__controls-button:hover) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .canvas-host :global(.svelte-flow__controls-button svg) {
    fill: currentColor;
  }

  /* Minimap */
  .canvas-host :global(.svelte-flow__minimap) {
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid var(--border-panel);
    box-shadow: var(--panel-shadow);
    background: var(--bg-panel-solid);
    margin: 16px;
  }
  .canvas-host :global(.svelte-flow__minimap-node) {
    opacity: 0.5;
  }
  .canvas-host :global(.svelte-flow__minimap-mask) {
    stroke: var(--border-strong);
    stroke-width: 1px;
  }

  /* Attribution kept, restyled to whisper */
  .canvas-host :global(.svelte-flow__attribution) {
    background: transparent;
    color: var(--text-tertiary);
    font-size: 9px;
  }
</style>
