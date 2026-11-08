<script lang="ts">
  import { store } from '../../../core/project.svelte';
  import type { GraphNode } from '../../../core/types';

  let { node }: { node: GraphNode } = $props();
</script>

<div class="group">
  <div class="lbl">Name</div>
  <input
    class="field mono"
    type="text"
    spellcheck="false"
    value={node.portName ?? ''}
    onchange={(e) =>
      store.updateInputNode(
        node.id,
        e.currentTarget.value,
        node.declaredType ?? 'unknown',
      )}
  />
  <div class="lbl">Declared type</div>
  <input
    class="field mono"
    type="text"
    spellcheck="false"
    placeholder="unknown"
    value={node.declaredType ?? ''}
    onchange={(e) =>
      store.updateInputNode(
        node.id,
        node.portName ?? 'x',
        e.currentTarget.value.trim() || 'unknown',
      )}
  />
  <p class="hint">
    Becomes a parameter of {store.currentDef?.name ?? 'this function'}.
  </p>
</div>
