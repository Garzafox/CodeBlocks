<script lang="ts">
  import { onDestroy } from 'svelte';
  import AppShell from './ui/chrome/AppShell.svelte';
  import { initOrchestrator } from './orchestrator.svelte';
  import type { AppPorts } from './ports';

  let { ports }: { ports: AppPorts } = $props();

  // The actions must exist before the panels render (the palette reads them).
  // svelte-ignore state_referenced_locally
  const dispose = initOrchestrator(ports);
  onDestroy(dispose);
</script>

<AppShell />
