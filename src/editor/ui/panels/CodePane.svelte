<script module lang="ts">
  import { createHighlighter, type Highlighter } from 'shiki';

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
  interface Seg {
    text: string;
    color?: string;
  }

  let { code }: { code: string } = $props();

  let hl = $state<Highlighter | null>(null);
  loadHighlighter()
    .then((h) => {
      hl = h;
    })
    .catch(() => {});

  const lines = $derived.by((): Seg[][] => {
    const raw = code.split('\n');
    const highlighter = hl;
    if (!highlighter) return raw.map((text) => [{ text }]);
    try {
      return highlighter
        .codeToTokens(code, { lang: 'typescript', theme: 'github-light' })
        .tokens.map((line) => line.map((t) => ({ text: t.content, color: t.color })));
    } catch {
      return raw.map((text) => [{ text }]);
    }
  });
</script>

<div class="panel codepane">
  {#if code === ''}
    <div class="empty">
      <p>The source of the selected module appears here.</p>
    </div>
  {:else}
    <div class="code-scroll">
      <div class="code-block" role="presentation">
        {#each lines as segs, i (i)}
          <div class="code-line">
            <span class="gutter">{i + 1}</span>
            <span class="line-text"
              >{#each segs as seg, si (si)}<span style:color={seg.color}>{seg.text}</span
                >{/each}{#if segs.length === 0}&nbsp;{/if}</span
            >
          </div>
        {/each}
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

  .line-text {
    flex: 1;
    padding-right: 16px;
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
</style>
