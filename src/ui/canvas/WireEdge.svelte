<script lang="ts">
  import { BaseEdge, EdgeLabel, getBezierPath, type EdgeProps } from '@xyflow/svelte';
  import { OUT_PORT } from '../../core/types';
  import { store } from '../../core/project.svelte';
  import { portTypeKey, typeColorOf, type WireFlowEdge } from './adapter';

  let {
    id,
    source,
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    data,
    selected,
  }: EdgeProps<WireFlowEdge> = $props();

  const bezier = $derived(
    getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition }),
  );

  const errors = $derived(store.typecheck?.edgeErrors[id] ?? []);
  const typeText = $derived(
    data
      ? (store.typecheck?.portTypes[portTypeKey(data.defId, source, OUT_PORT)] ??
          data.declaredTypeText)
      : undefined,
  );
  const stroke = $derived(errors.length > 0 ? 'var(--error)' : typeColorOf(typeText));
  const value = $derived(data ? store.portValue(data.defId, source) : undefined);

  const edgeStyle = $derived(
    [
      `stroke: ${stroke}`,
      `stroke-width: ${selected ? 2.25 : 1.5}px`,
      errors.length > 0 ? 'stroke-dasharray: 6 4' : '',
      'transition: stroke 140ms cubic-bezier(0.22, 1, 0.36, 1)',
    ]
      .filter(Boolean)
      .join('; '),
  );
</script>

<BaseEdge {id} path={bezier[0]} style={edgeStyle} />

{#if value}
  <EdgeLabel x={bezier[1]} y={bezier[2]} transparent>
    <div class="value-chip nodrag nopan" title={value.preview}>
      {value.preview}
    </div>
  </EdgeLabel>
{/if}

<style>
  .value-chip {
    background: var(--bg-panel-solid);
    border: 1px solid var(--border-panel);
    border-radius: 6px;
    box-shadow: var(--node-shadow);
    padding: 2px 7px;
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--text-primary);
    max-width: 180px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
