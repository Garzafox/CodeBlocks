# 1. Quint specification of the domain rules and the run lifecycle

Status: accepted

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

The specification includes a failed save. A failed save means the run is not in the history.
The code logs this error and does not retry.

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
7. Use short sentences in comments. Keep each file short.

To get more confidence, increase `--max-samples` or `--max-steps` in the `spec:*` scripts for one local run.
Do not commit limits that make the check take more than two minutes.

## Link to the code

The plain model in the store's model-based test must use the same command names, preconditions
and invariant names as `spec/model.qnt`. When the code and the specification disagree,
change one of them in the same pull request.

## Consequences

- A new rule has two homes: the code and the specification. Both must change together.
- The specification can find a design error before it becomes code.
- The random simulation can miss a rare bad state. A failing check is proof of a bug. A passing check is not proof of none.
