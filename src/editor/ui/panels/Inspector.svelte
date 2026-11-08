<script lang="ts">
  import { store } from '../../store.svelte';
  import type { GraphNode } from '@codeblocks/core/modeling';
  import './inspector/inspector.css';
  import CallNodeInfo from './inspector/CallNodeInfo.svelte';
  import DefinitionInfo from './inspector/DefinitionInfo.svelte';
  import EdgeInfo from './inspector/EdgeInfo.svelte';
  import InputNodeEditor from './inspector/InputNodeEditor.svelte';
  import LiteralEditor from './inspector/LiteralEditor.svelte';

  const currentBody = $derived.by(() => {
    const def = store.currentDef;
    return def && def.kind === 'graph' ? def.body : null;
  });

  const selNode = $derived.by((): GraphNode | null => {
    if (store.selection.nodes.length !== 1 || store.selection.edges.length !== 0) {
      return null;
    }
    return currentBody?.nodes.find((n) => n.id === store.selection.nodes[0]) ?? null;
  });

  const selEdge = $derived.by(() => {
    if (store.selection.edges.length !== 1 || store.selection.nodes.length !== 0) {
      return null;
    }
    return currentBody?.edges.find((e) => e.id === store.selection.edges[0]) ?? null;
  });
</script>

<div class="panel inspector">
  <div class="scroll">
    {#if selNode}
      <div class="head">
        <span class="head-kind"
          >{selNode.kind === 'fnref' ? 'ƒ reference' : selNode.kind}</span
        >
        <span class="head-id">{selNode.id}</span>
      </div>

      {#if selNode.kind === 'literal'}
        <LiteralEditor node={selNode} />
      {:else if selNode.kind === 'input'}
        <InputNodeEditor node={selNode} />
      {:else if selNode.kind === 'call' || selNode.kind === 'fnref'}
        <CallNodeInfo node={selNode} />
      {:else if selNode.kind === 'output'}
        <div class="group">
          <p class="hint">
            Return value of {store.currentDef?.name ?? 'this function'} — the connected expression
            becomes the function's result.
          </p>
        </div>
      {/if}
    {:else if selEdge}
      <EdgeInfo edge={selEdge} body={currentBody} />
    {:else if store.currentDef}
      <DefinitionInfo def={store.currentDef} />
    {:else}
      <div class="empty">Nothing selected.</div>
    {/if}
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
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
</style>
