<script lang="ts">
  let {
    title,
    count,
    open,
    ontoggle,
  }: { title: string; count: number; open: boolean; ontoggle: () => void } = $props();
</script>

<button class="section-title" aria-expanded={open} onclick={ontoggle}>
  <svg
    class="chev"
    class:open
    width="9"
    height="9"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M6 3.5l5 4.5-5 4.5"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
  <span class="section-name">{title}</span>
  <span class="section-count">{count}</span>
</button>
