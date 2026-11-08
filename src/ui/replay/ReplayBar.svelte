<script lang="ts">
  /**
   * ReplayBar — floating bottom-center transport, visible while
   * store.runState.status === 'replay'. Play/pause, single-step, scrubber
   * over the event index, speed cycle, run label, exit.
   */
  import { getActions } from '../../core/contracts';
  import { store } from '../../core/project.svelte';
  import { replayController, type ReplayTransportState } from './ReplayController';

  const SPEEDS = [0.5, 1, 2, 4];

  let transport = $state<ReplayTransportState>(replayController.getState());

  $effect(() =>
    replayController.subscribe(() => {
      transport = replayController.getState();
    }),
  );

  const visible = $derived(store.runState.status === 'replay');

  function togglePlay() {
    if (transport.playing) replayController.pause();
    else replayController.play();
  }

  function step() {
    void replayController.stepOnce();
  }

  function onScrub(e: Event & { currentTarget: HTMLInputElement }) {
    const value = Number(e.currentTarget.value);
    replayController.seek(value / Math.max(1, transport.total));
  }

  function cycleSpeed() {
    const i = SPEEDS.indexOf(transport.speed);
    replayController.setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
  }

  function exit() {
    try {
      getActions().stopReplay();
    } catch {
      replayController.stop();
    }
  }

  function startedLabel(t: number | null): string {
    if (t === null) return '';
    return new Date(t).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function speedLabel(s: number): string {
    return s === 0.5 ? '0.5×' : `${s}×`;
  }
</script>

{#if visible}
  <div class="replay-bar" role="toolbar" aria-label="Replay transport">
    <span class="badge">Replay</span>

    <button
      class="icon-btn primary"
      onclick={togglePlay}
      title={transport.playing ? 'Pause' : 'Play'}
      aria-label={transport.playing ? 'Pause' : 'Play'}
    >
      {#if transport.playing}
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <rect x="3.5" y="2.5" width="3.2" height="11" rx="1.1" fill="currentColor" />
          <rect x="9.3" y="2.5" width="3.2" height="11" rx="1.1" fill="currentColor" />
        </svg>
      {:else}
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="M4.5 2.9c0-.86.93-1.4 1.68-.97l8 4.6a1.12 1.12 0 0 1 0 1.94l-8 4.6a1.12 1.12 0 0 1-1.68-.97Z"
            fill="currentColor"
          />
        </svg>
      {/if}
    </button>

    <button
      class="icon-btn"
      onclick={step}
      disabled={transport.finished}
      title="Step one event"
      aria-label="Step one event"
    >
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path
          d="M3 3.2c0-.78.85-1.27 1.53-.88l6.2 3.8a1.03 1.03 0 0 1 0 1.76l-6.2 3.8A1.03 1.03 0 0 1 3 12.8Z"
          fill="currentColor"
        />
        <rect x="11.8" y="2.5" width="1.9" height="11" rx="0.9" fill="currentColor" />
      </svg>
    </button>

    <input
      class="scrubber"
      type="range"
      min="0"
      max={Math.max(1, transport.total)}
      step="1"
      value={transport.index}
      oninput={onScrub}
      aria-label="Scrub replay position"
    />

    <span class="counter"
      >{transport.index}<span class="dim">/{transport.total}</span></span
    >

    <button class="speed-btn" onclick={cycleSpeed} title="Playback speed">
      {speedLabel(transport.speed)}
    </button>

    <span class="run-label" title="Run start time"
      >{startedLabel(transport.startedAt)}</span
    >

    <button
      class="icon-btn quit"
      onclick={exit}
      title="Exit replay"
      aria-label="Exit replay"
    >
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path
          d="M3.5 3.5l9 9m0-9l-9 9"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          fill="none"
        />
      </svg>
    </button>
  </div>
{/if}

<style>
  .replay-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 auto;
    padding: 8px 12px;
    background: var(--bg-panel);
    backdrop-filter: blur(var(--panel-blur));
    -webkit-backdrop-filter: blur(var(--panel-blur));
    border: 1px solid var(--border-panel);
    border-radius: var(--panel-radius);
    box-shadow: var(--panel-shadow);
    pointer-events: auto;
    user-select: none;
  }

  .badge {
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
    background: var(--accent-soft);
    padding: 3px 8px;
    border-radius: 999px;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-primary);
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .icon-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }
  .icon-btn:disabled {
    color: var(--text-tertiary);
    cursor: default;
  }
  .icon-btn.primary {
    background: var(--accent);
    color: var(--text-invert);
  }
  .icon-btn.primary:hover {
    background: var(--accent-strong);
  }
  .icon-btn.quit {
    color: var(--text-secondary);
  }

  .scrubber {
    width: 180px;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .counter {
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-primary);
    min-width: 58px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .counter .dim {
    color: var(--text-tertiary);
  }

  .speed-btn {
    border: 1px solid var(--border-panel);
    background: transparent;
    color: var(--text-primary);
    font-size: var(--fs-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: 4px 8px;
    min-width: 42px;
    border-radius: 8px;
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .speed-btn:hover {
    background: var(--bg-hover);
  }

  .run-label {
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
