<script lang="ts">
  /**
   * Breadcrumbs — the drill-in trail. Maps store.viewStack to definition
   * names via store.index; clicking a crumb pops back to that depth. A
   * subtle layers glyph keeps the "you can drill in/out" affordance visible
   * even at root.
   */
  import { store } from '../../core/project.svelte';

  const crumbs = $derived(
    store.viewStack.map((id) => ({
      id,
      name: store.index.get(id)?.name ?? id,
    })),
  );
</script>

<nav class="crumbs" aria-label="Definition breadcrumbs">
  <span
    class="depth-glyph"
    class:deep={crumbs.length > 1}
    title="Drill-in depth: {crumbs.length}"
  >
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <rect
        x="1.5"
        y="5.5"
        width="9"
        height="9"
        rx="2"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
      />
      <path
        d="M5.5 3h7a2 2 0 0 1 2 2v7"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </svg>
  </span>

  {#each crumbs as crumb, i (i)}
    {#if i > 0}
      <svg class="chevron" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
        <path
          d="M6 3.5 10.5 8 6 12.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    {/if}
    <button
      class="crumb"
      class:current={i === crumbs.length - 1}
      onclick={() => store.popTo(i)}
      title={i === crumbs.length - 1 ? crumb.name : `Back to ${crumb.name}`}
    >
      {crumb.name}
    </button>
  {/each}
</nav>

<style>
  .crumbs {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
  }

  .depth-glyph {
    display: inline-flex;
    align-items: center;
    color: var(--text-tertiary);
    margin-right: 6px;
    flex: none;
  }
  .depth-glyph.deep {
    color: var(--accent);
  }

  .chevron {
    color: var(--text-tertiary);
    flex: none;
  }

  .crumb {
    border: none;
    background: transparent;
    font-size: var(--fs-sm);
    color: var(--text-secondary);
    padding: 4px 7px;
    border-radius: 7px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 160px;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .crumb:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .crumb.current {
    font-weight: 700;
    color: var(--text-primary);
    cursor: default;
  }
  .crumb.current:hover {
    background: transparent;
  }
</style>
