import { describe, expect, it } from 'vitest';
import {
  fibonacciProject,
  serializeProject,
  type GraphDefinition,
} from '@codeblocks/core/modeling';
import { ProjectStore } from './store.svelte';

function mainOf(store: ProjectStore): GraphDefinition {
  const def = store.project.definitions[store.project.entryDefId];
  if (def.kind !== 'graph') throw new Error('the entry must be a graph definition');
  return def;
}

describe('ProjectStore', () => {
  it('rejects an input node in the entry definition', () => {
    const store = new ProjectStore();
    const before = JSON.stringify(store.project);
    expect(store.addInputNode('x', 'number', 0, 0)).toBeUndefined();
    expect(JSON.stringify(store.project)).toBe(before);
  });

  it('adds an input node to another graph definition and numbers a used name', () => {
    const store = new ProjectStore();
    const id = store.createGraphDefinition('helper');
    store.drillIn(id);
    expect(store.addInputNode('x', 'number', 0, 0)).toBeDefined();
    const def = store.project.definitions[id] as GraphDefinition;
    expect(
      def.body.nodes.filter((n) => n.kind === 'input').map((n) => n.portName),
    ).toEqual(['x', 'x2']);
  });

  it('rejects a second output node', () => {
    const store = new ProjectStore();
    expect(mainOf(store).body.nodes.some((n) => n.kind === 'output')).toBe(true);
    expect(store.addOutputNode(0, 0)).toBeUndefined();
  });

  it('keeps the name when a definition is renamed to its own name', () => {
    const store = new ProjectStore();
    const id = store.createGraphDefinition('helper');
    store.renameDefinition(id, 'helper');
    expect(store.project.definitions[id].name).toBe('helper');
    store.renameDefinition(id, 'main');
    expect(store.project.definitions[id].name).toBe('main2');
  });

  it('bumps graphVersion for a structural change but not for a move', () => {
    const store = new ProjectStore();
    const node = mainOf(store).body.nodes[0];
    const version = store.graphVersion;
    store.moveNode(node.id, 1, 2);
    expect(store.graphVersion).toBe(version);
    expect(mainOf(store).body.nodes[0]).toMatchObject({ x: 1, y: 2 });
    expect(store.deleteNodes([node.id])).toBe(true);
    expect(store.graphVersion).toBe(version + 1);
  });

  it('loads a valid project and rejects a project that breaks a rule', () => {
    const store = new ProjectStore();
    expect(store.loadProject(fibonacciProject()).ok).toBe(true);
    expect(store.project.name).toBe('Fibonacci');

    const bad = JSON.parse(serializeProject(fibonacciProject())).project;
    bad.definitions[bad.entryDefId].name = 'start';
    const result = store.loadProject(bad);
    expect(result.ok ? null : result.error.code).toBe('entryIsMain');
    expect(store.project.name).toBe('Fibonacci');
  });
});
