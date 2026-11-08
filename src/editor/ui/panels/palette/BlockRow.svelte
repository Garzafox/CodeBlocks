<script lang="ts">
  import { keyActivate, placeBlock, startDrag, type Block } from './palette-model';

  let { block: b }: { block: Block } = $props();
</script>

<div
  class="row"
  role="button"
  tabindex="0"
  draggable="true"
  title={b.hint}
  ondragstart={(e) => startDrag(e, b.payload)}
  onclick={() => placeBlock(b)}
  onkeydown={(e) => keyActivate(e, () => placeBlock(b))}
>
  <span class="dot hollow" style:border-color={b.color}></span>
  <span class="row-main">
    <span class="row-name">{b.label}</span>
    <span class="row-desc">{b.hint}</span>
  </span>
</div>
