<script lang="ts">
  import { store } from '../../../core/project.svelte';
  import type { GraphNode } from '../../../core/types';
  import { LITERAL_TYPES, switchLiteralType } from './inspector-utils';

  let { node }: { node: GraphNode } = $props();

  // --- JSON literal draft (local until it parses) --------------------------
  let jsonDraft = $state('');
  let jsonError = $state<string | null>(null);
  let jsonKey = $state('');

  $effect(() => {
    const n = node;
    if (n.literalType === 'json') {
      const key = `${store.currentDefId}:${n.id}`;
      if (key !== jsonKey) {
        jsonKey = key;
        jsonDraft = JSON.stringify(n.literalValue ?? null, null, 2) ?? 'null';
        jsonError = null;
      }
    } else if (jsonKey !== '') {
      jsonKey = '';
    }
  });

  function applyJson() {
    try {
      const parsed: unknown = JSON.parse(jsonDraft);
      jsonError = null;
      store.updateLiteral(node.id, 'json', parsed);
    } catch (err) {
      jsonError = err instanceof Error ? err.message : String(err);
    }
  }
</script>

<div class="group">
  <div class="lbl">Type</div>
  <div class="segmented">
    {#each LITERAL_TYPES as t (t)}
      <button
        class="seg"
        class:active={node.literalType === t}
        onclick={() => switchLiteralType(node, t)}>{t}</button
      >
    {/each}
  </div>
</div>
<div class="group">
  <div class="lbl">Value</div>
  {#if node.literalType === 'number'}
    <input
      class="field mono"
      type="number"
      step="any"
      value={typeof node.literalValue === 'number' ? node.literalValue : 0}
      oninput={(e) => {
        const v = Number(e.currentTarget.value);
        if (Number.isFinite(v)) store.updateLiteral(node.id, 'number', v);
      }}
    />
  {:else if node.literalType === 'string'}
    <input
      class="field mono"
      type="text"
      spellcheck="false"
      value={typeof node.literalValue === 'string' ? node.literalValue : ''}
      oninput={(e) => store.updateLiteral(node.id, 'string', e.currentTarget.value)}
    />
  {:else if node.literalType === 'boolean'}
    <label class="check">
      <input
        type="checkbox"
        checked={node.literalValue === true}
        onchange={(e) => store.updateLiteral(node.id, 'boolean', e.currentTarget.checked)}
      />
      <span class="mono">{node.literalValue === true ? 'true' : 'false'}</span>
    </label>
  {:else}
    <textarea
      class="code json"
      spellcheck="false"
      bind:value={jsonDraft}
      oninput={applyJson}></textarea>
    {#if jsonError}
      <div class="err-msg mono">{jsonError}</div>
    {/if}
  {/if}
</div>

<style>
  .segmented {
    display: flex;
    background: var(--bg-inset);
    border: 1px solid var(--border-panel);
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
  }
  .seg {
    flex: 1;
    border: 0;
    background: transparent;
    border-radius: 5px;
    padding: 3px 0;
    font-size: var(--fs-xs);
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .seg:hover {
    color: var(--text-primary);
  }
  .seg.active {
    background: var(--bg-panel-solid);
    color: var(--text-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .check {
    display: flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    user-select: none;
  }
  .check input {
    accent-color: var(--accent);
  }
</style>
