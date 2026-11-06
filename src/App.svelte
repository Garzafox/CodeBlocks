<script lang="ts">
  import { onMount } from 'svelte';
  import AppShell from './ui/chrome/AppShell.svelte';
  import { initOrchestrator } from './orchestrator.svelte';

  onMount(() => initOrchestrator());
</script>

<AppShell />
