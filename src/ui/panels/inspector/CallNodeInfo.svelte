<script lang="ts">
  import { store } from '../../../core/project.svelte';
  import { declaredPortType, nodePorts } from '../../../core/ports';
  import type { GraphNode } from '../../../core/types';
  import { categoryColor } from '../panel-utils';
  import { defErrorsFor, portTypeText } from './inspector-utils';

  let { node }: { node: GraphNode } = $props();

  const nodeDef = $derived(node.defId ? store.index.get(node.defId) : undefined);
</script>

<div class="group">
  {#if nodeDef}
    <div class="def-head">
      <span class="dot" style:background={categoryColor(nodeDef.category)}></span>
      <span class="def-name">{nodeDef.name}</span>
      {#if nodeDef.kind === 'code' && nodeDef.isEffect}
        <span class="fx" title="Effect">⚡</span>
      {/if}
    </div>
    {#if nodeDef.description}
      <p class="desc">{nodeDef.description}</p>
    {/if}
    <div class="meta-row">
      <span>{nodeDef.category ?? 'Uncategorized'}</span>
      <span class="sep">·</span>
      <span>{nodeDef.origin} {nodeDef.kind}</span>
      {#if node.kind === 'fnref'}
        <span class="sep">·</span>
        <span>passed as a function value</span>
      {/if}
    </div>
    {#if nodeDef.origin === 'user' && nodeDef.kind === 'graph'}
      <button class="action" onclick={() => store.drillIn(nodeDef.id)}>
        Open definition
      </button>
    {/if}
  {:else}
    <div class="err-msg">Missing definition ({node.defId ?? 'none'}).</div>
  {/if}
</div>

{#if nodeDef}
  {@const ports = nodePorts(node, store.index)}
  <div class="group">
    <div class="lbl">Ports</div>
    {#each [...ports.inputs, ...ports.outputs] as p (p.direction + ':' + p.id)}
      {@const typeText =
        portTypeText(node, p.id) || declaredPortType(node, p, store.index) || 'unknown'}
      <div class="port-row">
        <span class="pdir" class:out={p.direction === 'out'}>{p.direction}</span>
        <span class="pname">
          {p.label}
          {#if p.lazy}<span class="lazy" title="Lazy — only evaluated when taken"
              >lazy</span
            >{/if}
        </span>
        <span class="ptype mono" title={typeText}>{typeText}</span>
      </div>
    {/each}
  </div>
{/if}

{#if nodeDef && nodeDef.origin === 'user' && nodeDef.kind === 'code'}
  <div class="group">
    <div class="lbl">Code</div>
    <textarea
      class="code codedef"
      spellcheck="false"
      value={nodeDef.code}
      oninput={(e) => store.updateCodeDefinition(nodeDef.id, e.currentTarget.value)}
    ></textarea>
    {#each defErrorsFor(nodeDef.id) as msg (msg)}
      <div class="err-msg mono">{msg}</div>
    {/each}
  </div>
{/if}

<style>
  .port-row {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 2px 0;
    min-width: 0;
  }
  .pdir {
    flex: none;
    width: 26px;
    text-align: center;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    border-radius: 4px;
    padding: 1px 0;
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .pdir.out {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .pname {
    font-weight: 500;
    display: flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  .lazy {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--warn);
    border: 1px solid currentColor;
    border-radius: 4px;
    padding: 0 3px;
  }
  .ptype {
    margin-left: auto;
    min-width: 0;
    max-width: 55%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fs-xs);
    color: var(--text-secondary);
  }
</style>
