# 4. Aggregates, commands and invariants

Status: superseded by ADR 0009. Codemap has no aggregates, commands or invariants.

## Context

The graph rules were not in one place.
The Svelte store changed `body.nodes` and `body.edges` directly.
The orchestrator also changed `def.body.edges` to test a candidate edge.
The rules in `graph-ops.ts` were advice that a caller could skip.
The store was also the Svelte reactive state, so the rules depended on Svelte.

## Decision

### Aggregates

- **Project** is the aggregate root. It owns its definitions.
- **GraphDefinition** is an aggregate inside the project. Its body belongs to it.
- Only Modeling changes a project or a body. Other code reads them.

### Commands

All changes are pure functions in Modeling. Each takes the project and returns a
`Result<Project, DomainError>`. `Result` is in `packages/core/src/modeling/result.ts`. `DomainError` is in `packages/core/src/modeling/errors.ts`.

- A command never changes its input. It builds a new project and shares the parts that did not change.
- A rejected command returns an error. The caller keeps the old project. A rejected command leaves the state unchanged.
- The caller gives the ids of new nodes, edges and definitions. This keeps the commands pure and testable.

| Command | File | Rejected when |
|---|---|---|
| `addNode` | `graph-commands.ts` | The definition is unknown or is code. The id is in use. A second output node. An input node in the entry. An input name in use. |
| `connect` | `graph-commands.ts` | The id is in use. A node or a port does not exist. A self edge. A node cycle. The edge on the same target port is replaced, not rejected. |
| `removeNodes` | `graph-commands.ts` | A node does not exist. It removes the edges of the nodes too. |
| `removeEdges` | `graph-commands.ts` | An edge does not exist. |
| `moveNode`, `updateLiteral`, `updateInputNode`, `setReturnType` | `graph-commands.ts` | The definition or the node does not exist, or has the wrong kind. |
| `addDefinition` | `project-commands.ts` | The id or the name is in use. A graph definition breaks a graph rule. |
| `renameDefinition` | `project-commands.ts` | The definition does not exist, or is the entry. A used name gets a number. |
| `deleteDefinition` | `project-commands.ts` | The definition does not exist, is the entry, or another definition uses it. |
| `updateCode` | `project-commands.ts` | The definition does not exist or is a graph. |

### Invariants

The names are the names in `spec/model.qnt`. `packages/core/src/modeling/invariants.ts` checks them.

| Name | Rule |
|---|---|
| `uniqueNames` | Definition names are unique in a project. |
| `entryIsMain` | The entry is a graph definition named `main`. It has no input node. |
| `acyclic` | A body has no node cycle. |
| `oneEdgePerInputPort` | An input port has at most one edge. |
| `atMostOneOutput` | A body has at most one output node. |
| `edgesWellFormed` | An edge joins two nodes of the body. It starts at an output port and ends at an input port. |
| `uniqueIds` | Node ids and edge ids are unique in a body. |
| `uniqueInputNames` | The input nodes of a body have different names. |
| `definitionKeysMatchIds` | Each key of `definitions` is the id of its definition. |

The first six rules are in the specification (`codeHasNoBody` is true by the type of a code definition).
`uniqueIds`, `uniqueInputNames` and `definitionKeysMatchIds` are rules of the code. The specification does not model ids and names.

### Where the rules apply

- Each command checks its own preconditions. A command does not run the full check.
- The loader runs the full check. `deserializeProject` rejects a project that breaks a rule with a `DomainError`.
- The property tests run the full check after each accepted command.
  They prove that the preconditions of the commands are enough.

### The store

`src/editor/store.svelte.ts` is a thin store. It keeps the reactive state, creates ids, calls the commands,
and keeps the new project when the result is ok. It does not change a body itself.
The orchestrator uses the store to test a candidate edge. It does not change `def.body.edges`.
An ESLint rule enforces this: outside Modeling, no code assigns to `body.nodes` or `body.edges`,
or calls `push`, `splice` or a similar method on them.

## Tests

All random tests use `fast-check` with a fixed seed (`packages/core/src/testing/property.ts`).
A failure prints the seed and the shrunk counterexample. Set `FC_SEED` to replay a run with a seed,
and `FC_RUNS` to change the number of runs.

| Test | File | What it checks |
|---|---|---|
| Property-based | `packages/core/src/modeling/commands.property.test.ts` | Random command sequences keep all invariants. Each rule has a test against a separate oracle. The loader rejects a project that breaks a rule. |
| Model-based | `src/editor/store.model.test.ts` | The store and a plain model of `spec/model.qnt` agree after each command (see ADR 0001). |
| Differential | `packages/core/src/compilation/codegen/differential.test.ts` | A graph interpreter and the generated code give the same result for random valid graphs. This covers topological order, lazy `select` scoping and async propagation. |

The three tests add about 1.4 seconds of test time. They run in parallel with the other test files.

## Rule fixes in this change

The code and the specification disagreed in these places. We fixed the code.

1. `addInputNode` could add an input node to the entry. `addNode` now rejects it.
2. `deserializeProject` and `loadProject` checked only the shape. They now run the invariants.
3. `renameDefinition` to the own name gave `name2`. The definition itself does not count as a used name now.

## What the invariants do not cover

- **Ports of a call node.** The ports come from the callee. When the callee changes
  (a renamed input, new code), an edge can end at a port that no longer exists.
  This is old behavior. `connect` checks the ports at the time of the change. The full check does not,
  because a saved project must still load. Codegen and the type checker report the problem.
  The specification fixes the ports of a call node to `a` and `b`, so it does not model this.
- **Types of ports.** The type service checks them (Compilation).
- **The call graph.** Recursion is allowed.

## Consequences

- A new rule is a change in four places: the command, the invariant check, the property test and `spec/model.qnt`.
- The store applies a new project with one assignment. A change to one definition causes a new object for it.
  The store replaces only that definition in the project, so other definitions keep their identity.
