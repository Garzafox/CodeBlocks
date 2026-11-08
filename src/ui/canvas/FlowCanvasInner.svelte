<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    SvelteFlow,
    useSvelteFlow,
    type Connection,
    type EdgeTypes,
    type Node,
    type NodeTypes,
  } from '@xyflow/svelte';
  import { store } from '../../core/project.svelte';
  import { getActions } from '../../core/contracts';
  import { structuralConnectProblem } from '../../core/graph-ops';
  import type { GraphDefinition } from '../../core/types';
  import { registerCamera } from '../replay/camera';
  import BlockNode from './BlockNode.svelte';
  import WireEdge from './WireEdge.svelte';
  import {
    buildFlowEdges,
    buildFlowNodes,
    connectionEndpoints,
    literalDefault,
    parsePalettePayload,
    PALETTE_MIME,
    type BlockFlowNode,
    type BlockNodeData,
    type PalettePayload,
    type WireFlowEdge,
  } from './adapter';

  const nodeTypes = { block: BlockNode } as unknown as NodeTypes;
  const edgeTypes = { wire: WireEdge } as unknown as EdgeTypes;

  const { screenToFlowPosition, fitView } = useSvelteFlow<BlockFlowNode, WireFlowEdge>();

  let nodes = $state.raw<BlockFlowNode[]>([]);
  let edges = $state.raw<WireFlowEdge[]>([]);
  /** Bumped to force a rebuild when the store rejected an interaction that
   * xyflow already applied optimistically (e.g. a refused connection). */
  let rebuildTick = $state(0);

  const currentGraphDef = $derived.by((): GraphDefinition | undefined => {
    const def = store.currentDef;
    return def?.kind === 'graph' ? def : undefined;
  });
  const currentCodeDef = $derived.by(() => {
    const def = store.currentDef;
    return def?.kind === 'code' ? def : undefined;
  });
  const replaying = $derived(store.runState.status === 'replay');
  const interactive = $derived(!replaying && currentGraphDef !== undefined);

  // -------------------------------------------------------------------------
  // Store → flow arrays. Rebuild on structural (graphVersion), navigation
  // (currentDefId) and render-source (replayProject) changes. Dynamic state
  // (typecheck, debug values) is read live by BlockNode/WireEdge, so replay
  // event streams don't churn the arrays. Positions of in-flight drags and
  // current selection are preserved via the previous arrays.
  // -------------------------------------------------------------------------
  $effect(() => {
    void store.graphVersion;
    void store.currentDefId;
    void store.replayProject;
    void rebuildTick;
    const def = currentGraphDef;
    const defId = store.currentDefId;
    const index = store.index;
    untrack(() => {
      if (!def) {
        nodes = [];
        edges = [];
        return;
      }
      nodes = buildFlowNodes(defId, def.body, index, nodes);
      edges = buildFlowEdges(defId, def.body, index, edges);
    });
  });

  // The `fitView` prop fires at init while the node array is still empty
  // (nodes are built in the effect above) — frame the graph once real nodes
  // exist and have been measured.
  let didInitialFit = false;
  $effect(() => {
    if (didInitialFit || nodes.length === 0) return;
    didInitialFit = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        void fitView({ padding: 0.2, maxZoom: 1 });
      });
    });
  });

  // Refit when navigating between definitions (drill-in / breadcrumbs). The
  // replay controller drives the camera itself through the camera facade.
  let lastFitDefId: string | null = null;
  $effect(() => {
    const defId = store.currentDefId;
    if (lastFitDefId === null) {
      lastFitDefId = defId; // initial view handled by the fitView prop
      return;
    }
    if (defId === lastFitDefId) return;
    lastFitDefId = defId;
    if (untrack(() => store.runState.status) === 'replay') return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        void fitView({ duration: 450, padding: 0.2, maxZoom: 1.25 });
      });
    });
  });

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

  // -------------------------------------------------------------------------
  // Interactions → store
  // -------------------------------------------------------------------------

  function handleDragStop({ nodes: dragged }: { nodes: BlockFlowNode[] }) {
    for (const n of dragged) store.moveNode(n.id, n.position.x, n.position.y);
  }

  function handleConnect(connection: Connection) {
    const { from, to } = connectionEndpoints(connection);
    const created = store.connect(from, to);
    // The store is the source of truth: its bump rebuilds the arrays with the
    // real edge. If it refused, force a rebuild to drop xyflow's ghost edge.
    if (!created) rebuildTick++;
  }

  function isValidConnection(edgeOrConnection: WireFlowEdge | Connection): boolean {
    const def = currentGraphDef;
    if (!def || replaying) return false;
    const { from, to } = connectionEndpoints(edgeOrConnection);
    if (structuralConnectProblem(def.body, store.index, from, to) !== null) return false;
    try {
      return getActions().canConnect(from, to);
    } catch {
      return true; // actions not registered yet — allow structural-only
    }
  }

  function handleDelete({
    nodes: deletedNodes,
    edges: deletedEdges,
  }: {
    nodes: BlockFlowNode[];
    edges: WireFlowEdge[];
  }) {
    if (deletedEdges.length > 0) store.deleteEdges(deletedEdges.map((e) => e.id));
    if (deletedNodes.length > 0) store.deleteNodes(deletedNodes.map((n) => n.id));
  }

  function handleSelectionChange({
    nodes: selectedNodes,
    edges: selectedEdges,
  }: {
    nodes: BlockFlowNode[];
    edges: WireFlowEdge[];
  }) {
    const next = {
      nodes: selectedNodes.map((n) => n.id),
      edges: selectedEdges.map((e) => e.id),
    };
    const cur = store.selection;
    const same =
      cur.nodes.length === next.nodes.length &&
      cur.edges.length === next.edges.length &&
      next.nodes.every((id, i) => cur.nodes[i] === id) &&
      next.edges.every((id, i) => cur.edges[i] === id);
    if (!same) store.selection = next;
  }

  // -------------------------------------------------------------------------
  // Palette drop (HTML5 DnD)
  // -------------------------------------------------------------------------

  function handleDragOver(event: DragEvent) {
    if (event.dataTransfer?.types.includes(PALETTE_MIME)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function placePayload(payload: PalettePayload, x: number, y: number) {
    switch (payload.type) {
      case 'call':
        if (payload.defId) store.addCallNode(payload.defId, x, y);
        break;
      case 'fnref':
        if (payload.defId) store.addFnRefNode(payload.defId, x, y);
        break;
      case 'literal': {
        const type = payload.literalType ?? 'number';
        store.addLiteralNode(type, literalDefault(type), x, y);
        break;
      }
      case 'input':
        store.addInputNode('x', 'number', x, y);
        break;
      case 'output':
        store.addOutputNode(x, y);
        break;
    }
  }

  function handleDrop(event: DragEvent) {
    const payload = parsePalettePayload(event.dataTransfer);
    if (!payload || !interactive) return;
    event.preventDefault();
    const pos = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    placePayload(payload, Math.round(pos.x - 75), Math.round(pos.y - 16));
  }

  function minimapColor(n: Node): string {
    return (n.data as BlockNodeData).tint ?? 'var(--type-unknown)';
  }
</script>

<div
  class="canvas-host"
  ondragover={handleDragOver}
  ondrop={handleDrop}
  role="presentation"
>
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    {edgeTypes}
    {isValidConnection}
    onconnect={handleConnect}
    ondelete={handleDelete}
    onnodedragstop={handleDragStop}
    onselectionchange={handleSelectionChange}
    defaultEdgeOptions={{ type: 'wire' }}
    deleteKey={interactive ? ['Backspace', 'Delete'] : null}
    nodesDraggable={interactive}
    nodesConnectable={interactive}
    elementsSelectable={interactive}
    connectionLineStyle="stroke: var(--accent); stroke-width: 1.5px; stroke-dasharray: 5 4;"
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
      nodeColor={minimapColor}
      nodeStrokeWidth={0}
      maskColor="var(--bg-hover)"
      class="canvas-minimap"
      pannable
      zoomable
    />
  </SvelteFlow>

  {#if currentCodeDef}
    <div class="code-note">
      <span class="code-note-glyph">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="M5.5 4.5 L2.5 8 L5.5 11.5 M10.5 4.5 L13.5 8 L10.5 11.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <div>
        <div class="code-note-name">{currentCodeDef.name}</div>
        <div class="code-note-hint">Code definition — edit it in the Code panel.</div>
      </div>
    </div>
  {/if}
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

  /* Wires */
  .canvas-host :global(.svelte-flow__edge-path) {
    stroke-linecap: round;
  }
  .canvas-host :global(.svelte-flow__edge.selectable:hover .svelte-flow__edge-path) {
    stroke-width: 2.25px;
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

  /* Code-definition notice */
  .code-note {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 18px;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    pointer-events: none;
  }
  .code-note-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent);
    flex: none;
  }
  .code-note-name {
    font-weight: 600;
    font-size: var(--fs-md);
    font-family: var(--font-mono);
    color: var(--text-primary);
  }
  .code-note-hint {
    font-size: var(--fs-sm);
    color: var(--text-secondary);
  }
</style>
