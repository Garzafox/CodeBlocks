<script lang="ts">
  /**
   * ConsoleStrip — bottom console for streaming run logs, the final
   * result/error line, and run status + duration. Collapsible: collapsed it
   * shows just the status dot + last line.
   */
  import { store, type LogLine } from '../../store.svelte';

  let collapsed = $state(true);
  let bodyEl: HTMLDivElement | null = $state(null);

  const rs = $derived(store.runState);

  function lineText(line: LogLine): string {
    return line.parts.map((p) => p.preview).join(' ');
  }

  function formatDuration(ms: number | undefined): string {
    if (ms === undefined) return '';
    if (ms < 1000) return `${Math.round(ms)} ms`;
    return `${(ms / 1000).toFixed(2)} s`;
  }

  const statusLabel = $derived.by(() => {
    switch (rs.status) {
      case 'running':
        return 'Running';
      case 'replay':
        return 'Replay';
      default:
        return rs.error ? 'Error' : rs.result !== undefined ? 'Done' : 'Idle';
    }
  });

  const statusKind = $derived.by(() => {
    if (rs.status === 'running') return 'running';
    if (rs.status === 'replay') return 'replay';
    if (rs.error) return 'error';
    if (rs.result !== undefined) return 'ok';
    return 'idle';
  });

  const lastLine = $derived.by(() => {
    const notice = store.notices[store.notices.length - 1];
    if (notice) return { kind: notice.level, text: `! ${notice.text}` };
    if (rs.error) return { kind: 'error', text: `✗ ${rs.error}` };
    if (rs.result !== undefined) return { kind: 'ok', text: `✓ ${rs.result.preview}` };
    const line = rs.logs[rs.logs.length - 1];
    if (line) return { kind: line.level, text: lineText(line) };
    return { kind: 'muted', text: 'No output yet — press Run' };
  });

  // Auto-scroll to the bottom as lines stream in.
  $effect(() => {
    void rs.logs.length;
    void store.notices.length;
    void rs.result;
    void rs.error;
    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
  });

  function clear() {
    store.runState.logs = [];
    store.notices = [];
  }
</script>

<section class="console" class:collapsed aria-label="Console">
  <div class="head">
    <button
      class="chevron-btn"
      onclick={() => (collapsed = !collapsed)}
      title={collapsed ? 'Expand console' : 'Collapse console'}
      aria-label={collapsed ? 'Expand console' : 'Collapse console'}
      aria-expanded={!collapsed}
    >
      <svg
        viewBox="0 0 16 16"
        width="12"
        height="12"
        aria-hidden="true"
        class:flip={collapsed}
      >
        <path
          d="M3.5 6 8 10.5 12.5 6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <span class="title">Console</span>
    <span class="status {statusKind}">
      <span class="dot"></span>
      {statusLabel}
    </span>

    {#if collapsed}
      <span class="last-line {lastLine.kind}">{lastLine.text}</span>
    {:else}
      <span class="spacer"></span>
    {/if}

    {#if rs.durationMs !== undefined}
      <span class="duration">{formatDuration(rs.durationMs)}</span>
    {/if}

    {#if !collapsed}
      <button
        class="clear-btn"
        onclick={clear}
        disabled={rs.logs.length === 0 && store.notices.length === 0}
        title="Clear logs"
      >
        Clear
      </button>
    {/if}
  </div>

  {#if !collapsed}
    <div class="body" bind:this={bodyEl}>
      {#each store.notices as notice (notice.key)}
        <div class="line {notice.level}">
          <span class="mark">!</span>
          <span class="text">{notice.text}</span>
        </div>
      {/each}
      {#if rs.logs.length === 0 && rs.result === undefined && !rs.error && store.notices.length === 0}
        <div class="line muted">No output yet — press Run to execute main().</div>
      {/if}
      {#each rs.logs as line, i (i)}
        <div class="line {line.level}">
          <span class="t">{Math.round(line.t)}ms</span>
          <span class="text">{lineText(line)}</span>
        </div>
      {/each}
      {#if rs.error}
        <div class="line final error">
          <span class="mark">✗</span>
          <span class="text">{rs.error}</span>
        </div>
      {:else if rs.result !== undefined}
        <div class="line final ok">
          <span class="mark">✓</span>
          <span class="text">{rs.result.preview}</span>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .console {
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    pointer-events: auto;
    overflow: hidden;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 10px;
    flex: none;
    user-select: none;
  }

  .chevron-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    flex: none;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .chevron-btn:hover {
    background: var(--bg-hover);
  }
  .chevron-btn svg {
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .chevron-btn svg.flip {
    transform: rotate(180deg);
  }

  .title {
    font-size: var(--fs-sm);
    font-weight: 700;
    flex: none;
  }

  .status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--text-secondary);
    flex: none;
  }
  .status .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--text-tertiary);
  }
  .status.running .dot {
    background: var(--exec-active);
    animation: pulse 1s ease-in-out infinite;
  }
  .status.replay .dot {
    background: var(--accent);
  }
  .status.ok .dot {
    background: var(--ok);
  }
  .status.error .dot {
    background: var(--error);
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }

  .last-line {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-secondary);
  }
  .last-line.ok {
    color: var(--ok);
  }
  .last-line.error {
    color: var(--error);
  }
  .last-line.warn {
    color: var(--warn);
  }
  .last-line.muted {
    color: var(--text-tertiary);
  }

  .spacer {
    flex: 1;
  }

  .duration {
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-tertiary);
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .clear-btn {
    border: none;
    background: transparent;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--text-secondary);
    padding: 4px 8px;
    border-radius: 7px;
    cursor: pointer;
    flex: none;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .clear-btn:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  .clear-btn:disabled {
    color: var(--text-tertiary);
    cursor: default;
  }

  .body {
    max-height: 200px;
    overflow-y: auto;
    padding: 2px 12px 10px;
    border-top: 1px solid var(--border-panel);
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    line-height: 1.7;
    color: var(--text-primary);
    white-space: pre-wrap;
    word-break: break-word;
  }
  .line.warn {
    color: var(--warn);
  }
  .line.error {
    color: var(--error);
  }
  .line.muted {
    color: var(--text-tertiary);
  }

  .line .t {
    color: var(--text-tertiary);
    flex: none;
    min-width: 48px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .line.final {
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px dashed var(--border-panel);
    font-weight: 600;
  }
  .line.final.ok {
    color: var(--ok);
  }
  .line.final .mark {
    flex: none;
    min-width: 48px;
    text-align: right;
  }
</style>
