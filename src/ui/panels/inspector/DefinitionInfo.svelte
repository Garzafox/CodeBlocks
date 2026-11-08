<script lang="ts">
  import { store } from '../../../core/project.svelte';
  import { isRecursive } from '../../../core/graph-ops';
  import type { Definition, DefinitionId } from '../../../core/types';
  import { categoryColor } from '../panel-utils';
  import { defErrorsFor } from './inspector-utils';

  let { def }: { def: Definition } = $props();

  const isEntry = $derived(def.id === store.project.entryDefId);

  const currentIsRecursive = $derived.by(() => {
    void store.graphVersion;
    return def.kind === 'graph' && isRecursive(store.index, def.id);
  });

  /** Recursion only *sometimes* defeats inference — tsc copes as long as some
   * non-generic call sits between the recursive value and the return. So ask
   * the compiler rather than guessing: TS7023/7024 are the tell. */
  const needsReturnType = $derived(
    currentIsRecursive &&
      defErrorsFor(def.id).some((m) => m.includes('implicitly has return type')),
  );

  // --- Definition delete feedback ------------------------------------------
  let deleteMsg = $state<string | null>(null);
  $effect(() => {
    void store.currentDefId;
    deleteMsg = null;
  });

  function tryDelete(id: DefinitionId) {
    deleteMsg = store.deleteDefinition(id)
      ? null
      : 'Cannot delete — this definition is still used by a node.';
  }

  function deleteTitle(): string {
    if (def.origin === 'library') return 'Library definitions cannot be deleted';
    if (isEntry) return 'The entry point cannot be deleted';
    return 'Delete this definition';
  }
</script>

<div class="head">
  <span class="head-kind">definition</span>
  <span class="head-id">{def.kind}</span>
</div>
<div class="group">
  <div class="lbl">Name</div>
  {#if def.origin === 'user' && !isEntry}
    <input
      class="field mono"
      type="text"
      spellcheck="false"
      value={def.name}
      onchange={(e) => store.renameDefinition(def.id, e.currentTarget.value)}
    />
  {:else}
    <div
      class="field ro mono"
      title={isEntry
        ? 'The entry point is always named main'
        : 'Library definitions cannot be renamed'}
    >
      {def.name}
    </div>
  {/if}
  {#if def.description}
    <p class="desc">{def.description}</p>
  {/if}
  <div class="meta-row">
    <span class="dot" style:background={categoryColor(def.category)}></span>
    <span>{def.category ?? 'Uncategorized'}</span>
    <span class="sep">·</span>
    <span>{def.origin} {def.kind}</span>
    {#if def.kind === 'code' && def.isEffect}
      <span class="fx" title="Effect">⚡</span>
    {/if}
  </div>
</div>

{#if def.origin === 'user' && def.kind === 'graph'}
  <div class="group">
    <div class="lbl">Returns</div>
    <input
      class="field mono"
      class:needed={needsReturnType}
      type="text"
      spellcheck="false"
      placeholder="inferred"
      value={def.returnType ?? ''}
      onchange={(e) => store.setDefinitionReturnType(def.id, e.currentTarget.value)}
    />
    {#if needsReturnType}
      <p class="hint warn">
        Required here: TypeScript cannot work out what {def.name} returns while it is calling
        itself.
      </p>
    {:else if !currentIsRecursive}
      <p class="hint">Leave blank to let TypeScript infer it from the body.</p>
    {:else if def.returnType}
      <p class="hint">
        {def.name} calls itself — this annotation is what keeps the recursion typeable.
      </p>
    {:else}
      <p class="hint">
        {def.name} calls itself. TypeScript inferred this one, but recursion often needs the
        type spelled out.
      </p>
    {/if}
  </div>
{/if}

{#if def.origin === 'user' && def.kind === 'code'}
  <div class="group">
    <div class="lbl">Code</div>
    <textarea
      class="code codedef"
      spellcheck="false"
      value={def.code}
      oninput={(e) => store.updateCodeDefinition(def.id, e.currentTarget.value)}
    ></textarea>
    {#each defErrorsFor(def.id) as msg (msg)}
      <div class="err-msg mono">{msg}</div>
    {/each}
  </div>
{:else if defErrorsFor(def.id).length > 0}
  <div class="group">
    <div class="lbl">Problems</div>
    {#each defErrorsFor(def.id) as msg (msg)}
      <div class="err-msg mono">{msg}</div>
    {/each}
  </div>
{/if}

<div class="group">
  <button
    class="action danger"
    disabled={def.origin === 'library' || isEntry}
    title={deleteTitle()}
    onclick={() => tryDelete(def.id)}>Delete definition</button
  >
  {#if deleteMsg}
    <div class="err-msg">{deleteMsg}</div>
  {/if}
</div>
