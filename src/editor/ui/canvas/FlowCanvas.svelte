<script lang="ts">
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import FlowCanvasInner from './FlowCanvasInner.svelte';
</script>

<!-- useSvelteFlow (viewport control, screenToFlowPosition) requires a
     provider above the SvelteFlow instance — this wrapper is the public
     canvas component; the real work happens in FlowCanvasInner. -->
<SvelteFlowProvider>
  <FlowCanvasInner />
</SvelteFlowProvider>
