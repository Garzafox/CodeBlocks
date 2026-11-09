# 1. Quint specification of the domain rules and the run lifecycle

Status: superseded by ADR 0009. Codemap has no authoring aggregates and no run lifecycle, so the Quint specs go away.

## Context

Tests check samples of the possible states. They cannot show that a design has no bad state.
Two parts of CodeBlocks have rules that are easy to break by accident:

- The aggregate rules of the project and of the graph bodies.
- The run lifecycle, where a cancel or a timeout can happen at the same time as the normal end of a run.

## Decision

We describe these two parts in [Quint](https://quint-lang.org). The files are in `spec/`.

| File | Module | Content |
|---|---|---|
| `spec/model.qnt` | `model` | Project and graph aggregates. |
| `spec/run.qnt` | `lifecycle` | Run lifecycle, trace events, run history. |

### What `spec/model.qnt` covers

Commands: `addNode`, `connect`, `removeNode`, `removeEdge`, `addDefinition`.
Each command has explicit preconditions. A rejected command leaves the state unchanged.

Invariants:

- `uniqueNames`: definition names are unique.
- `entryIsMain`: the entry is a graph definition named `main`, and it has no input node.
- `acyclic`: a body has no node cycle.
- `oneEdgePerInputPort`: an input port has at most one edge.
- `atMostOneOutput`: a body has at most one output node.
- `edgesWellFormed`: an edge joins existing nodes, from an output port to an input port.
- `codeHasNoBody`: only a graph definition has a body.

### What `spec/run.qnt` covers

The worker sends messages in order. The main thread ends a run on the first of these causes:
a `done` message, an `error` message, a worker failure, a timeout, or a cancel.
The checker tries all interleavings of these causes.

Invariants:

- `exactlyOneStatus`: the end of a run happens once, and the run has one final status.
- `noEventAfterEnd`: the listener receives no trace event after the run ended.
- `noInventedEvents`: the listener never receives more events than the worker sent.
- `atMostOneRunning`: at most one run is active.
- `historyHasNoDuplicate`: the history contains each run at most once.
- `historyMatchesRuns`: the history contains only ended runs, with their final status.
- `historyIsComplete`: each saved run is in the history, unless the user or the size limit removed it.
- `saveOnlyAfterEnd`: the code saves a run only after it ended.
- `failedSaveIsKept`: a run whose save failed stays in memory, unless the user deleted it.
- `keptOnlyIfSaveFailed`: only a run whose save failed is kept in memory, and it is not in the history.

The specification includes a failed save. A failed save means the run is not in the history.
The orchestrator shows a message to the user and keeps the run in memory (`kept`).
The user can still see, replay, pin and delete the run until the tab closes. The code does not retry.
The action `discardKept` is the delete of such a run.
`RunArchive` (`src/editor/run-archive.ts`) holds the kept runs. `src/editor/orchestrator.test.ts` checks this behavior with a failing `InMemoryRunHistory`.

### What the specification does not cover

- The TypeScript code. The specification describes the design, not the implementation.
- Types and the type checker. Type rules for edges belong to the type service.
- Code generation and the meaning of a graph.
- The call graph between definitions. Recursion is allowed.
- Node data: position, literal values, port names, declared types.
- Pinned runs, and time (real durations and the real timeout value).
- The UI.

### How we check it

We use `quint run`, a random simulation with a fixed seed and fixed limits.
We do not use `quint verify` (Apalache). Apalache needs a Java runtime, and the project does not use Java.
The simulation does not prove the rules for all states. It checks many random command sequences in the small state space.
The limits are small on purpose: three definitions, four nodes, three runs, three events per run.
Each check takes less than one minute.

We install Quint as a dev dependency (`@informalsystems/quint`, exact version).
The lock file pins the version. CI and local runs then use the same checker.

The coverage checks `noBodyWithThreeEdges`, `noThreeDefinitions`, `noLateDone` and `noLateEvent`
must report a violation. A violation shows that the search reaches the state.

## How to change the specification

1. Change the rule in the code and in the specification in the same pull request.
2. Run `npm run spec:check`. The command must report no violation.
3. If an invariant fails, read the printed trace. Fix the command or the rule that caused it.
4. When you add a command, add its preconditions to the `all` block of the action. Add the action to `step`.
5. When you add a state variable, add it to each action. Quint requires every action to set every variable.
6. Prove that the invariant protects the rule. Remove one precondition on purpose and run the check.
   The check must report a violation. Restore the precondition.
7. Change the model in `src/editor/store.model.test.ts` in the same way. Run `npm test`.
8. Use short sentences in comments. Keep each file short.

To get more confidence, increase `--max-samples` or `--max-steps` in the `spec:*` scripts for one local run.
Do not commit limits that make the check take more than two minutes.

## Link to the code

The model-based test `src/editor/store.model.test.ts` links `spec/model.qnt` to the code.
It runs random command sequences with `fast-check` on a plain model and on the real `ProjectStore`.
After each command, the model and the store must be equal.

The plain model in the test uses the same command names, preconditions and invariant names as the specification.
When the code and the specification disagree, change one of them in the same pull request.

### How the specification maps to the store

| Specification | Store |
|---|---|
| Definition id `0`, `1`, `2` | A definition id that the store chooses. The test keeps a map. |
| Node id `0` to `3` | A node id that the store chooses. The test keeps a map for each definition. |
| `addNode(d, n, kind)` | `addCallNode`, `addLiteralNode`, `addInputNode`, `addOutputNode` or `addFnRefNode` |
| `connect(d, src, dst, port)` | `connect`, which returns an edge id or `undefined` |
| `removeNode(d, n)` | `deleteNodes([id])` |
| `removeEdge(d, dst, port)` | `deleteEdges([id])`. The specification identifies an edge by its target. The test finds the edge id by the target port. |
| `addDefinition(d, name, isGraph)` | `createGraphDefinition(name)` or `createCodeDefinition(name)` |
| A call node with the ports `a` and `b` | A call node of `lib.add` |
| Invariants | `projectViolations` in Modeling, and the same invariants written again in the test model |

The test checks four things after each command:

1. The model and the store agree to accept or to reject the command.
2. A rejected command leaves the store unchanged (the test compares the state before and after).
3. The state of the store, seen with the abstractions above, is equal to the state of the model.
4. The model keeps all the invariants of the specification, and the store keeps the invariants of Modeling.

The test has coverage checks like the ones in the specification:
a body reaches three edges, and the project reaches three definitions.

### Preconditions that the store does not have

The store makes its own ids and unique names. These preconditions of the specification have no command in the store:

- A fresh node id or definition id. The test skips a command with an id that is not fresh.
- An existing definition. The test cannot open a definition that does not exist.
- A free definition name. The store gives a used name a number. The test runs this case
  on the `addDefinition` command of Modeling, which rejects the used name.

The test limits the number of skipped commands.

### Differences that we resolved

- The specification said that a new definition has an empty body. The editor creates a graph definition
  with one input node and one output node. We changed the specification: a new graph definition has the nodes `0` (input) and `1` (output).
  A new code definition has an empty body.
- The editor allowed an input node in the entry. We changed the code (`addNode` rejects it).

### Known gap

The specification fixes the ports of a call node to `a` and `b`. In the code, the ports come from the callee.
A change of the callee can remove a port that an edge uses. The specification does not model this (see ADR 0004).

## Consequences

- A new rule has two homes: the code and the specification. Both must change together.
- The specification can find a design error before it becomes code.
- The random simulation can miss a rare bad state. A failing check is proof of a bug. A passing check is not proof of none.
