<script lang="ts">
  import { store } from '../../store.svelte';
  import { getActions, type AppActions } from '../app-actions';
  import type { RunStatus } from '@codeblocks/core/modeling';
  import { formatDuration, relativeTime } from './panel-utils';

  // Ticks so relative timestamps stay fresh.
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(timer);
  });

  /** Actions may not be registered yet during early boot — fail quietly. */
  function act(fn: (a: AppActions) => void) {
    try {
      fn(getActions());
    } catch {
      /* AppActions not registered yet */
    }
  }

  const STATUS_COLOR: Record<RunStatus, string> = {
    ok: 'var(--ok)',
    error: 'var(--error)',
    timeout: 'var(--warn)',
    cancelled: 'var(--text-tertiary)',
  };

  function previewText(
    status: RunStatus,
    resultPreview?: string,
    error?: string,
  ): string {
    if (status === 'ok') return resultPreview ?? 'undefined';
    return error ?? status;
  }
</script>

<div class="panel runpanel">
  {#if store.runSummaries.length === 0}
    <div class="empty">
      <p>Run your graph to record a trace.</p>
      <p class="hint">
        Every run captures the value on each edge so you can replay it step by step.
      </p>
    </div>
  {:else}
    <div class="list">
      {#each store.runSummaries as run (run.id)}
        <div class="run" class:replaying={store.replayRunId === run.id}>
          <span class="dot" style:background={STATUS_COLOR[run.status]} title={run.status}
          ></span>
          <div class="body">
            <div class="meta">
              <span>{relativeTime(run.startedAt, now)}</span>
              <span class="sep">·</span>
              <span>{formatDuration(run.durationMs)}</span>
              <span class="sep">·</span>
              <span>{run.eventCount} events</span>
              {#if run.unsaved}
                <span class="sep">·</span>
                <span
                  title="The history could not save this run. It stays until you close the tab."
                >
                  not saved
                </span>
              {/if}
            </div>
            <div
              class="preview"
              class:is-error={run.status !== 'ok'}
              title={previewText(run.status, run.resultPreview, run.error)}
            >
              {previewText(run.status, run.resultPreview, run.error)}
            </div>
          </div>
          <div class="tools">
            <button
              class="icon"
              class:on={run.pinned}
              title={run.pinned ? 'Unpin' : 'Pin — kept when old runs are evicted'}
              onclick={() =>
                act((a) => {
                  a.setRunPinned(run.id, !run.pinned).catch(() => {});
                })}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  d="M9.2 1.6a1 1 0 0 1 1.5-.1l3.8 3.8a1 1 0 0 1-.1 1.5l-2.1 1.7-.7 3a1 1 0 0 1-1.7.5L7.6 9.7l-4.2 4.2a.7.7 0 0 1-1-1l4.2-4.2-2.3-2.3a1 1 0 0 1 .5-1.7l3-.7 1.4-2.4z"
                />
              </svg>
            </button>
            <button
              class="icon danger"
              title="Delete run"
              onclick={() =>
                act((a) => {
                  a.deleteRun(run.id).catch(() => {});
                })}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 4l8 8M12 4l-8 8"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
            {#if store.replayRunId === run.id}
              <button
                class="replay-btn stop"
                title="Stop replay"
                onclick={() => act((a) => a.stopReplay())}
              >
                Stop
              </button>
            {:else}
              <button
                class="replay-btn"
                title="Replay this run on the canvas"
                disabled={store.runState.status === 'running'}
                onclick={() =>
                  act((a) => {
                    a.startReplay(run.id).catch(() => {});
                  })}
              >
                <svg
                  width="9"
                  height="9"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    d="M4.5 2.8v10.4a.6.6 0 0 0 .92.5l8.2-5.2a.6.6 0 0 0 0-1L5.42 2.3a.6.6 0 0 0-.92.5z"
                  />
                </svg>
                Replay
              </button>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--bg-panel);
    -webkit-backdrop-filter: blur(var(--panel-blur));
    backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    overflow: hidden;
    font-size: var(--fs-sm);
    color: var(--text-primary);
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .run {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .run:hover {
    background: var(--bg-hover);
  }
  .run.replaying {
    background: var(--accent-soft);
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
  }
  .sep {
    color: var(--text-tertiary);
  }
  .preview {
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .preview.is-error {
    color: var(--error);
  }

  .tools {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text-tertiary);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .icon:hover {
    background: var(--bg-active);
    color: var(--text-primary);
  }
  .icon.on {
    color: var(--accent);
  }
  .icon.danger:hover {
    color: var(--error);
    background: var(--error-soft);
  }

  .replay-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: 0;
    border-radius: 7px;
    background: var(--accent);
    color: var(--text-invert);
    font-size: var(--fs-xs);
    font-weight: 600;
    padding: 4px 9px;
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .replay-btn:hover {
    background: var(--accent-strong);
  }
  .replay-btn:disabled {
    background: var(--text-tertiary);
    cursor: default;
  }
  .replay-btn.stop {
    background: var(--error);
  }

  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 20px;
    text-align: center;
    color: var(--text-tertiary);
  }
  .empty p {
    margin: 0;
  }
  .empty .hint {
    font-size: var(--fs-xs);
    max-width: 220px;
    line-height: 1.45;
  }
</style>
