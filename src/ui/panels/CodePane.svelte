<script module lang="ts">
  import { createHighlighter, type Highlighter } from 'shiki';

  /** Module-level singleton — the highlighter loads once per app. */
  let highlighterPromise: Promise<Highlighter> | null = null;
  function loadHighlighter(): Promise<Highlighter> {
    highlighterPromise ??= createHighlighter({
      themes: ['github-light'],
      langs: ['typescript'],
    });
    return highlighterPromise;
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { store } from '../../core/project.svelte';

  interface Seg {
    text: string;
    color?: string;
    err?: boolean;
  }
  interface CodeLine {
    segs: Seg[];
    messages: string[];
  }
  interface RawToken {
    text: string;
    color?: string;
    offset: number;
  }

  let hl = $state<Highlighter | null>(null);
  loadHighlighter()
    .then((h) => {
      hl = h;
    })
    .catch(() => {
      /* plain <pre> fallback stays */
    });

  let openPath = $state<string | null>(null);
  let codeEl = $state<HTMLElement | null>(null);

  const files = $derived(store.generatedFiles);
  const openFile = $derived(files.find((f) => f.path === openPath) ?? null);
  const diags = $derived(
    openPath ? (store.typecheck?.fileDiagnostics[openPath] ?? []) : [],
  );
  const replayLine = $derived(
    store.replayCodeLine && store.replayCodeLine.path === openPath
      ? store.replayCodeLine.line
      : null,
  );

  // Keep a valid file open (prefer main.ts on first load).
  $effect(() => {
    if (files.length === 0) {
      if (openPath !== null) openPath = null;
      return;
    }
    if (!openPath || !files.some((f) => f.path === openPath)) {
      openPath = (files.find((f) => f.path === 'main.ts') ?? files[0]).path;
    }
  });

  // Replay drives the pane: auto-open the file being stepped.
  $effect(() => {
    const target = store.replayCodeLine;
    if (target && target.path !== openPath && files.some((f) => f.path === target.path)) {
      openPath = target.path;
    }
  });

  // Scroll the replayed line into view smoothly.
  $effect(() => {
    const line = replayLine;
    if (line == null) return;
    void openPath;
    tick().then(() => {
      const el = codeEl?.querySelector(`[data-line='${line}']`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  function diagCount(path: string): number {
    return store.typecheck?.fileDiagnostics[path]?.length ?? 0;
  }

  /** Split one token into plain/error segments where diagnostics overlap. */
  function splitToken(
    t: RawToken,
    lineDiags: { start: number; length: number }[],
  ): Seg[] {
    if (t.text.length === 0) return [];
    const marks: [number, number][] = [];
    for (const d of lineDiags) {
      const len = Math.max(d.length, 1);
      const s = Math.max(d.start, t.offset) - t.offset;
      const e = Math.min(d.start + len, t.offset + t.text.length) - t.offset;
      if (s < e) marks.push([s, e]);
    }
    if (marks.length === 0) return [{ text: t.text, color: t.color }];
    const cuts = new Set<number>([0, t.text.length]);
    for (const [s, e] of marks) {
      cuts.add(s);
      cuts.add(e);
    }
    const pts = [...cuts].sort((a, b) => a - b);
    const segs: Seg[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a >= b) continue;
      const err = marks.some(([s, e]) => s <= a && b <= e);
      segs.push({ text: t.text.slice(a, b), color: t.color, err: err || undefined });
    }
    return segs;
  }

  const lines = $derived.by((): CodeLine[] => {
    const content = openFile?.content ?? '';
    const raw = content.split('\n');

    let tokenLines: RawToken[][] | null = null;
    const highlighter = hl;
    if (highlighter) {
      try {
        const result = highlighter.codeToTokens(content, {
          lang: 'typescript',
          theme: 'github-light',
        });
        tokenLines = result.tokens.map((line) =>
          line.map((t) => ({ text: t.content, color: t.color, offset: t.offset })),
        );
      } catch {
        tokenLines = null;
      }
    }

    const out: CodeLine[] = [];
    let offset = 0;
    for (let i = 0; i < raw.length; i++) {
      const text = raw[i];
      const start = offset;
      const end = start + text.length;
      offset = end + 1;
      const lineDiags = diags.filter((d) => {
        const len = Math.max(d.length, 1);
        return d.start < end + 1 && d.start + len > start;
      });
      const tokens = tokenLines?.[i] ?? [{ text, offset: start }];
      out.push({
        segs: tokens.flatMap((t) => splitToken(t, lineDiags)),
        messages: lineDiags.map((d) => d.message),
      });
    }
    return out;
  });
</script>

<div class="panel codepane">
  {#if files.length === 0}
    <div class="empty">
      <p>Generated code appears here.</p>
      <p class="hint">The graph is the source of truth — these files are read-only.</p>
    </div>
  {:else}
    <div class="split">
      <div class="filelist">
        {#each files as f (f.path)}
          <button
            class="file"
            class:active={f.path === openPath}
            title={f.path}
            onclick={() => (openPath = f.path)}
          >
            <span class="fname">{f.path}</span>
            {#if diagCount(f.path) > 0}
              <span class="badge">{diagCount(f.path)}</span>
            {/if}
          </button>
        {/each}
      </div>
      <div class="code-scroll" bind:this={codeEl}>
        <div class="code-block" role="presentation">
          {#each lines as line, i (i)}
            <div
              class="code-line"
              class:has-err={line.messages.length > 0}
              class:replay={i === replayLine}
              data-line={i}
              title={line.messages.length > 0 ? line.messages.join('\n') : undefined}
            >
              <span class="gutter">
                {#if line.messages.length > 0}<span class="gutter-dot"></span>{/if}
                {i + 1}
              </span>
              <span class="line-text"
                >{#each line.segs as seg, si (si)}<span
                    class="tok"
                    class:squiggle={seg.err}
                    style:color={seg.color}>{seg.text}</span
                  >{/each}{#if line.segs.length === 0}&nbsp;{/if}</span
              >
            </div>
          {/each}
        </div>
      </div>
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

  .split {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .filelist {
    flex: none;
    width: 150px;
    min-height: 0;
    overflow-y: auto;
    border-right: 1px solid var(--border-panel);
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .file {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 4px 7px;
    border: 0;
    border-radius: 6px;
    background: none;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    text-align: left;
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .file:hover {
    background: var(--bg-hover);
  }
  .file.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .fname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .badge {
    flex: none;
    background: var(--error);
    color: var(--text-invert);
    border-radius: 8px;
    font-size: 9px;
    font-weight: 600;
    line-height: 14px;
    padding: 0 5px;
  }

  .code-scroll {
    flex: 1;
    min-width: 0;
    overflow: auto;
    padding: 8px 0;
  }
  .code-block {
    min-width: max-content;
  }

  .code-line {
    display: flex;
    font-family: var(--font-mono);
    font-size: var(--fs-sm);
    line-height: 1.55;
    white-space: pre;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .code-line.replay {
    background: var(--accent-soft);
    box-shadow: inset 2px 0 0 var(--accent);
  }

  .gutter {
    flex: none;
    position: relative;
    width: 46px;
    padding-right: 12px;
    text-align: right;
    font-size: var(--fs-xs);
    line-height: inherit;
    color: var(--text-tertiary);
    user-select: none;
  }
  .code-line.has-err .gutter {
    color: var(--error);
  }
  .gutter-dot {
    position: absolute;
    left: 7px;
    top: 50%;
    transform: translateY(-50%);
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--error);
  }

  .line-text {
    flex: 1;
    padding-right: 16px;
  }
  .tok.squiggle {
    background: var(--error-soft);
    text-decoration: underline wavy var(--error);
    text-decoration-skip-ink: none;
    text-underline-offset: 3px;
  }

  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    color: var(--text-tertiary);
    text-align: center;
    padding: 20px;
  }
  .empty p {
    margin: 0;
  }
  .empty .hint {
    font-size: var(--fs-xs);
  }
</style>
