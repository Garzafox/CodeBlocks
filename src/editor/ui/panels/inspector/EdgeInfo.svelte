<script lang="ts">
  import { store } from '../../../store.svelte';
  import type { GraphBody, GraphEdge } from '@codeblocks/core/modeling';
  import { nodeLabel } from './inspector-utils';

  let { edge, body }: { edge: GraphEdge; body: GraphBody | null } = $props();

  const edgeErrors = $derived(store.typecheck?.edgeErrors[edge.id] ?? []);
</script>

<div class="head">
  <span class="head-kind">edge</span>
  <span class="head-id">{edge.id}</span>
</div>
<div class="group">
  <div class="edge-route mono">
    {nodeLabel(body, edge.from.node)}.{edge.from.port}
    <span class="arrow">→</span>
    {nodeLabel(body, edge.to.node)}.{edge.to.port}
  </div>
  {#if edgeErrors.length > 0}
    {#each edgeErrors as msg (msg)}
      <div class="err-msg mono">{msg}</div>
    {/each}
  {:else}
    <div class="ok-msg">Edge is well-typed.</div>
  {/if}
</div>

<style>
  .edge-route {
    font-size: var(--fs-xs);
    color: var(--text-primary);
    overflow-wrap: break-word;
  }
  .arrow {
    color: var(--text-tertiary);
    padding: 0 2px;
  }
</style>
