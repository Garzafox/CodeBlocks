<script lang="ts">
  import { store } from '../../core/project.svelte';
  import { declaredPortType, nodePorts } from '../../core/ports';
  import { isRecursive } from '../../core/graph-ops';
  import type { DefinitionId, GraphNode, LiteralType, NodeId } from '../../core/types';
  import { categoryColor } from './panel-utils';

  const LITERAL_TYPES: LiteralType[] = ['number', 'string', 'boolean', 'json'];

  const currentBody = $derived.by(() => {
    const def = store.currentDef;
    return def && def.kind === 'graph' ? def.body : null;
  });

  const selNode = $derived.by((): GraphNode | null => {
    if (store.selection.nodes.length !== 1 || store.selection.edges.length !== 0) {
      return null;
    }
    return currentBody?.nodes.find((n) => n.id === store.selection.nodes[0]) ?? null;
  });

  const selEdge = $derived.by(() => {
    if (store.selection.edges.length !== 1 || store.selection.nodes.length !== 0) {
      return null;
    }
    return currentBody?.edges.find((e) => e.id === store.selection.edges[0]) ?? null;
  });

  const litNode = $derived(selNode?.kind === 'literal' ? selNode : null);
  const inputNode = $derived(selNode?.kind === 'input' ? selNode : null);
  const callNode = $derived(
    selNode && (selNode.kind === 'call' || selNode.kind === 'fnref') ? selNode : null,
  );
  const nodeDef = $derived(callNode?.defId ? store.index.get(callNode.defId) : undefined);
  const edgeErrors = $derived(
    selEdge ? (store.typecheck?.edgeErrors[selEdge.id] ?? []) : [],
  );

  // --- JSON literal draft (local until it parses) --------------------------
  let jsonDraft = $state('');
  let jsonError = $state<string | null>(null);
  let jsonKey = $state('');

  $effect(() => {
    const n = litNode;
    if (n && n.literalType === 'json') {
      const key = `${store.currentDefId}:${n.id}`;
      if (key !== jsonKey) {
        jsonKey = key;
        jsonDraft = JSON.stringify(n.literalValue ?? null, null, 2) ?? 'null';
        jsonError = null;
      }
    } else if (jsonKey !== '') {
      jsonKey = '';
    }
  });

  function applyJson(n: GraphNode) {
    try {
      const parsed: unknown = JSON.parse(jsonDraft);
      jsonError = null;
      store.updateLiteral(n.id, 'json', parsed);
    } catch (err) {
      jsonError = err instanceof Error ? err.message : String(err);
    }
  }

  function switchLiteralType(n: GraphNode, t: LiteralType) {
    if (n.literalType === t) return;
    const v = n.literalValue;
    let next: unknown;
    switch (t) {
      case 'number':
        next = typeof v === 'number' ? v : Number(v);
        if (typeof next !== 'number' || !Number.isFinite(next)) next = 0;
        break;
      case 'string':
        next = typeof v === 'string' ? v : (JSON.stringify(v) ?? '');
        break;
      case 'boolean':
        next = Boolean(v);
        break;
      case 'json':
        next = v === undefined ? null : v;
        break;
    }
    store.updateLiteral(n.id, t, next);
  }

  function portTypeText(node: GraphNode, portId: string): string {
    return store.typecheck?.portTypes[`${store.currentDefId}:${node.id}:${portId}`] ?? '';
  }

  /** Definition-level problems: codegen's own (structural, and phrased with
   * the fix) ahead of the raw compiler diagnostics they explain. */
  function defErrorsFor(id: DefinitionId): string[] {
    const structural = store.codegenProblems
      .filter((p) => p.defId === id && p.nodeId === undefined)
      .map((p) => p.message);
    return [...structural, ...(store.typecheck?.defErrors[id] ?? [])];
  }

  function nodeLabel(id: NodeId): string {
    const n = currentBody?.nodes.find((x) => x.id === id);
    if (!n) return id;
    switch (n.kind) {
      case 'call':
      case 'fnref':
        return (n.defId && store.index.get(n.defId)?.name) || n.kind;
      case 'literal':
        return `literal (${n.literalType ?? '?'})`;
      case 'input':
        return `input ${n.portName ?? ''}`.trim();
      case 'output':
        return 'output';
    }
  }

  const currentIsRecursive = $derived.by(() => {
    void store.graphVersion;
    const def = store.currentDef;
    return def?.kind === 'graph' && isRecursive(store.index, def.id);
  });

  /** Recursion only *sometimes* defeats inference — tsc copes as long as some
   * non-generic call sits between the recursive value and the return. So ask
   * the compiler rather than guessing: TS7023/7024 are the tell. */
  const needsReturnType = $derived(
    currentIsRecursive &&
      defErrorsFor(store.currentDefId).some((m) =>
        m.includes('implicitly has return type'),
      ),
  );

  // --- Definition delete feedback ------------------------------------------
  let deleteMsg = $state<string | null>(null);
  $effect(() => {
    void store.currentDefId;
    deleteMsg = null;
  });

  function tryDelete(id: DefinitionId) {
    deleteMsg = store.deleteDefinition(id)
      ? null
      : 'Cannot delete — this definition is still used by a node.';
  }
</script>

<div class="panel inspector">
  <div class="scroll">
    {#if selNode}
      <div class="head">
        <span class="head-kind"
          >{selNode.kind === 'fnref' ? 'ƒ reference' : selNode.kind}</span
        >
        <span class="head-id">{selNode.id}</span>
      </div>

      {#if litNode}
        <div class="group">
          <div class="lbl">Type</div>
          <div class="segmented">
            {#each LITERAL_TYPES as t (t)}
              <button
                class="seg"
                class:active={litNode.literalType === t}
                onclick={() => switchLiteralType(litNode, t)}>{t}</button
              >
            {/each}
          </div>
        </div>
        <div class="group">
          <div class="lbl">Value</div>
          {#if litNode.literalType === 'number'}
            <input
              class="field mono"
              type="number"
              step="any"
              value={typeof litNode.literalValue === 'number' ? litNode.literalValue : 0}
              oninput={(e) => {
                const v = Number(e.currentTarget.value);
                if (Number.isFinite(v)) store.updateLiteral(litNode.id, 'number', v);
              }}
            />
          {:else if litNode.literalType === 'string'}
            <input
              class="field mono"
              type="text"
              spellcheck="false"
              value={typeof litNode.literalValue === 'string' ? litNode.literalValue : ''}
              oninput={(e) =>
                store.updateLiteral(litNode.id, 'string', e.currentTarget.value)}
            />
          {:else if litNode.literalType === 'boolean'}
            <label class="check">
              <input
                type="checkbox"
                checked={litNode.literalValue === true}
                onchange={(e) =>
                  store.updateLiteral(litNode.id, 'boolean', e.currentTarget.checked)}
              />
              <span class="mono">{litNode.literalValue === true ? 'true' : 'false'}</span>
            </label>
          {:else}
            <textarea
              class="code json"
              spellcheck="false"
              bind:value={jsonDraft}
              oninput={() => applyJson(litNode)}></textarea>
            {#if jsonError}
              <div class="err-msg mono">{jsonError}</div>
            {/if}
          {/if}
        </div>
      {:else if inputNode}
        <div class="group">
          <div class="lbl">Name</div>
          <input
            class="field mono"
            type="text"
            spellcheck="false"
            value={inputNode.portName ?? ''}
            onchange={(e) =>
              store.updateInputNode(
                inputNode.id,
                e.currentTarget.value,
                inputNode.declaredType ?? 'unknown',
              )}
          />
          <div class="lbl">Declared type</div>
          <input
            class="field mono"
            type="text"
            spellcheck="false"
            placeholder="unknown"
            value={inputNode.declaredType ?? ''}
            onchange={(e) =>
              store.updateInputNode(
                inputNode.id,
                inputNode.portName ?? 'x',
                e.currentTarget.value.trim() || 'unknown',
              )}
          />
          <p class="hint">
            Becomes a parameter of {store.currentDef?.name ?? 'this function'}.
          </p>
        </div>
      {:else if callNode}
        <div class="group">
          {#if nodeDef}
            <div class="def-head">
              <span class="dot" style:background={categoryColor(nodeDef.category)}></span>
              <span class="def-name">{nodeDef.name}</span>
              {#if nodeDef.kind === 'code' && nodeDef.isEffect}
                <span class="fx" title="Effect">⚡</span>
              {/if}
            </div>
            {#if nodeDef.description}
              <p class="desc">{nodeDef.description}</p>
            {/if}
            <div class="meta-row">
              <span>{nodeDef.category ?? 'Uncategorized'}</span>
              <span class="sep">·</span>
              <span>{nodeDef.origin} {nodeDef.kind}</span>
              {#if callNode.kind === 'fnref'}
                <span class="sep">·</span>
                <span>passed as a function value</span>
              {/if}
            </div>
            {#if nodeDef.origin === 'user' && nodeDef.kind === 'graph'}
              <button class="action" onclick={() => store.drillIn(nodeDef.id)}>
                Open definition
              </button>
            {/if}
          {:else}
            <div class="err-msg">Missing definition ({callNode.defId ?? 'none'}).</div>
          {/if}
        </div>

        {#if nodeDef}
          {@const ports = nodePorts(callNode, store.index)}
          <div class="group">
            <div class="lbl">Ports</div>
            {#each [...ports.inputs, ...ports.outputs] as p (p.direction + ':' + p.id)}
              {@const typeText =
                portTypeText(callNode, p.id) ||
                declaredPortType(callNode, p, store.index) ||
                'unknown'}
              <div class="port-row">
                <span class="pdir" class:out={p.direction === 'out'}>{p.direction}</span>
                <span class="pname">
                  {p.label}
                  {#if p.lazy}<span class="lazy" title="Lazy — only evaluated when taken"
                      >lazy</span
                    >{/if}
                </span>
                <span class="ptype mono" title={typeText}>{typeText}</span>
              </div>
            {/each}
          </div>
        {/if}

        {#if nodeDef && nodeDef.origin === 'user' && nodeDef.kind === 'code'}
          <div class="group">
            <div class="lbl">Code</div>
            <textarea
              class="code codedef"
              spellcheck="false"
              value={nodeDef.code}
              oninput={(e) =>
                store.updateCodeDefinition(nodeDef.id, e.currentTarget.value)}></textarea>
            {#each defErrorsFor(nodeDef.id) as msg (msg)}
              <div class="err-msg mono">{msg}</div>
            {/each}
          </div>
        {/if}
      {:else if selNode.kind === 'output'}
        <div class="group">
          <p class="hint">
            Return value of {store.currentDef?.name ?? 'this function'} — the wired expression
            becomes the function's result.
          </p>
        </div>
      {/if}
    {:else if selEdge}
      <div class="head">
        <span class="head-kind">wire</span>
        <span class="head-id">{selEdge.id}</span>
      </div>
      <div class="group">
        <div class="wire-route mono">
          {nodeLabel(selEdge.from.node)}.{selEdge.from.port}
          <span class="arrow">→</span>
          {nodeLabel(selEdge.to.node)}.{selEdge.to.port}
        </div>
        {#if edgeErrors.length > 0}
          {#each edgeErrors as msg (msg)}
            <div class="err-msg mono">{msg}</div>
          {/each}
        {:else}
          <div class="ok-msg">Wire is well-typed.</div>
        {/if}
      </div>
    {:else if store.currentDef}
      {@const def = store.currentDef}
      <div class="head">
        <span class="head-kind">definition</span>
        <span class="head-id">{def.kind}</span>
      </div>
      <div class="group">
        <div class="lbl">Name</div>
        {#if def.origin === 'user' && def.id !== store.project.entryDefId}
          <input
            class="field mono"
            type="text"
            spellcheck="false"
            value={def.name}
            onchange={(e) => store.renameDefinition(def.id, e.currentTarget.value)}
          />
        {:else}
          <div
            class="field ro mono"
            title={def.id === store.project.entryDefId
              ? 'The entry point is always named main'
              : 'Library definitions cannot be renamed'}
          >
            {def.name}
          </div>
        {/if}
        {#if def.description}
          <p class="desc">{def.description}</p>
        {/if}
        <div class="meta-row">
          <span class="dot" style:background={categoryColor(def.category)}></span>
          <span>{def.category ?? 'Uncategorized'}</span>
          <span class="sep">·</span>
          <span>{def.origin} {def.kind}</span>
          {#if def.kind === 'code' && def.isEffect}
            <span class="fx" title="Effect">⚡</span>
          {/if}
        </div>
      </div>

      {#if def.origin === 'user' && def.kind === 'graph'}
        <div class="group">
          <div class="lbl">Returns</div>
          <input
            class="field mono"
            class:needed={needsReturnType}
            type="text"
            spellcheck="false"
            placeholder="inferred"
            value={def.returnType ?? ''}
            onchange={(e) => store.setDefinitionReturnType(def.id, e.currentTarget.value)}
          />
          {#if needsReturnType}
            <p class="hint warn">
              Required here: TypeScript cannot work out what {def.name} returns while it is
              calling itself.
            </p>
          {:else if !currentIsRecursive}
            <p class="hint">Leave blank to let TypeScript infer it from the body.</p>
          {:else if def.returnType}
            <p class="hint">
              {def.name} calls itself — this annotation is what keeps the recursion typeable.
            </p>
          {:else}
            <p class="hint">
              {def.name} calls itself. TypeScript inferred this one, but recursion often needs
              the type spelled out.
            </p>
          {/if}
        </div>
      {/if}

      {#if def.origin === 'user' && def.kind === 'code'}
        <div class="group">
          <div class="lbl">Code</div>
          <textarea
            class="code codedef"
            spellcheck="false"
            value={def.code}
            oninput={(e) => store.updateCodeDefinition(def.id, e.currentTarget.value)}
          ></textarea>
          {#each defErrorsFor(def.id) as msg (msg)}
            <div class="err-msg mono">{msg}</div>
          {/each}
        </div>
      {:else if defErrorsFor(def.id).length > 0}
        <div class="group">
          <div class="lbl">Problems</div>
          {#each defErrorsFor(def.id) as msg (msg)}
            <div class="err-msg mono">{msg}</div>
          {/each}
        </div>
      {/if}

      <div class="group">
        <button
          class="action danger"
          disabled={def.origin === 'library' || def.id === store.project.entryDefId}
          title={def.origin === 'library'
            ? 'Library definitions cannot be deleted'
            : def.id === store.project.entryDefId
              ? 'The entry point cannot be deleted'
              : 'Delete this definition'}
          onclick={() => tryDelete(def.id)}>Delete definition</button
        >
        {#if deleteMsg}
          <div class="err-msg">{deleteMsg}</div>
        {/if}
      </div>
    {:else}
      <div class="empty">Nothing selected.</div>
    {/if}
  </div>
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

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px 8px;
    border-bottom: 1px solid var(--border-panel);
  }
  .head-kind {
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--text-tertiary);
  }
  .head-id {
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-tertiary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group {
    padding: 10px 12px;
    border-bottom: 1px solid var(--border-panel);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .group:last-child {
    border-bottom: none;
  }

  .lbl {
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-tertiary);
  }

  .mono {
    font-family: var(--font-mono);
  }

  .field {
    width: 100%;
    border: 1px solid var(--border-panel);
    background: var(--bg-inset);
    border-radius: 7px;
    padding: 5px 8px;
    font-size: var(--fs-sm);
    color: var(--text-primary);
    outline: none;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  .field:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .field.ro {
    color: var(--text-secondary);
    cursor: default;
  }
  .field.needed {
    border-color: var(--warn);
    background: var(--bg-inset);
  }
  .field.needed:focus {
    border-color: var(--accent);
  }

  .segmented {
    display: flex;
    background: var(--bg-inset);
    border: 1px solid var(--border-panel);
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
  }
  .seg {
    flex: 1;
    border: 0;
    background: transparent;
    border-radius: 5px;
    padding: 3px 0;
    font-size: var(--fs-xs);
    font-weight: 500;
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .seg:hover {
    color: var(--text-primary);
  }
  .seg.active {
    background: var(--bg-panel-solid);
    color: var(--text-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .check {
    display: flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    user-select: none;
  }
  .check input {
    accent-color: var(--accent);
  }

  .code {
    width: 100%;
    resize: vertical;
    border: 1px solid var(--border-panel);
    background: var(--bg-inset);
    border-radius: 7px;
    padding: 7px 8px;
    font-family: var(--font-mono);
    font-size: var(--fs-sm);
    line-height: 1.5;
    color: var(--text-primary);
    outline: none;
    tab-size: 2;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  .code:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .code.json {
    min-height: 96px;
  }
  .code.codedef {
    min-height: 200px;
    white-space: pre;
  }

  .err-msg {
    padding: 5px 8px;
    border-radius: 6px;
    background: var(--error-soft);
    color: var(--error);
    font-size: var(--fs-xs);
    line-height: 1.4;
    overflow-wrap: break-word;
  }
  .ok-msg {
    color: var(--ok);
    font-size: var(--fs-xs);
  }

  .hint,
  .desc {
    margin: 0;
    font-size: var(--fs-xs);
    color: var(--text-secondary);
    line-height: 1.45;
  }
  .hint.warn {
    color: var(--warn);
    font-weight: 500;
  }

  .def-head {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .def-name {
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .fx {
    font-size: 10px;
    line-height: 1;
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .meta-row {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: var(--fs-xs);
    color: var(--text-tertiary);
  }
  .sep {
    opacity: 0.7;
  }

  .port-row {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 2px 0;
    min-width: 0;
  }
  .pdir {
    flex: none;
    width: 26px;
    text-align: center;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    border-radius: 4px;
    padding: 1px 0;
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .pdir.out {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .pname {
    font-weight: 500;
    display: flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  .lazy {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--warn);
    border: 1px solid currentColor;
    border-radius: 4px;
    padding: 0 3px;
  }
  .ptype {
    margin-left: auto;
    min-width: 0;
    max-width: 55%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fs-xs);
    color: var(--text-secondary);
  }

  .action {
    align-self: flex-start;
    border: 1px solid var(--border-panel);
    background: var(--bg-panel-solid);
    border-radius: 7px;
    padding: 4px 10px;
    font-size: var(--fs-sm);
    font-weight: 500;
    color: var(--accent-strong);
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .action:hover {
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }
  .action.danger {
    color: var(--error);
  }
  .action:disabled {
    color: var(--text-tertiary);
    cursor: default;
  }
  .action:disabled:hover {
    background: var(--bg-panel-solid);
    border-color: var(--border-panel);
  }

  .wire-route {
    font-size: var(--fs-xs);
    color: var(--text-primary);
    overflow-wrap: break-word;
  }
  .arrow {
    color: var(--text-tertiary);
    padding: 0 2px;
  }

  .empty {
    padding: 26px 12px;
    text-align: center;
    color: var(--text-tertiary);
  }
</style>
