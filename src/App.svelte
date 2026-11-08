<script lang="ts">
  import { onMount } from 'svelte';
  import { AppShell, initOrchestrator } from './editor';

  onMount(() => initOrchestrator());
</script>

<AppShell />
