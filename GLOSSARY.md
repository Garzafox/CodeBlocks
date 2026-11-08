# Glossary

This file defines the words of CodeBlocks.
Use these words in code, comments, UI text and docs.
Each entry has one definition and a list of words to avoid.
A spell check in CI fails when the code uses one of these banned words: wire (and its forms), vertex, vertices, cable, cables and stdlib.
For the other words to avoid, the code review checks the use (see ADR 0002).

## Model

**Project**
The root aggregate. It holds a name, the user definitions and the entry definition.
_Avoid_: program, document, workspace.

**Definition**
A named function in a project or in the library. It is a code definition or a graph definition.
_Avoid_: function (for the model object), component, block definition.

**Code definition**
A definition that holds the source of one TypeScript function.
_Avoid_: script, text node.

**Graph definition**
A definition that holds a body. It is an aggregate inside the project.
_Avoid_: subgraph, flow.

**Entry definition**
The graph definition named `main`. It has no input node. A run starts here.
_Avoid_: root function, main graph.

**Body**
The nodes and the edges of one graph definition. A body has no node cycle.
_Avoid_: canvas (the canvas is only the view), diagram.

**Node**
One element in a body. It has a kind: call, literal, input, output or fnref.
_Avoid_: vertex, step, operation.

**Call node**
A node that calls a definition. Its input ports are the parameters of the callee.
_Avoid_: instance, invocation.

**Literal node**
A node that holds a constant value. It has no input port.
_Avoid_: constant node, value node.

**Input node**
A node that is a parameter of the graph definition. It has no input port.
_Avoid_: parameter node, argument node.

**Output node**
A node that holds the return value of the graph definition. A body has at most one.
_Avoid_: return node, result node.

**Fnref node**
A node that is a reference to a definition, used as a value. It has no input port.
_Avoid_: function node, callback node.

**Port**
A point on a node where an edge can end. It is an input port or an output port.
Every node, except the output node, has one output port named `out`.
_Avoid_: pin, socket, slot.

**Edge**
A directed link from the output port of one node to the input port of another node.
An input port has at most one edge. The target port identifies the edge in the specification.
_Avoid_: wire, connection, link, arrow, cable.

**Lazy port**
An input port of a code definition that takes a thunk. Only the taken branch runs.
_Avoid_: deferred port, thunk port.

**Recursion**
A definition that calls itself, directly or through other definitions.
The call graph can have a cycle. A body never has one.
_Avoid_: loop (a loop is not possible in a body).

## Libraries

**Library**
The built-in code definitions. They have the origin `library` and the id prefix `lib.`.
_Avoid_: standard library, stdlib, built-ins.

## Compilation

**Generated file**
A TypeScript file that codegen makes from a project. It is read-only.
_Avoid_: output file, compiled file.

**Span map**
A table that maps nodes and edges to places in the generated files.
_Avoid_: source map (a source map is a different thing).

## Execution

**Run**
One execution of the entry definition in a worker. It ends with one status:
`ok`, `error`, `cancelled` or `timeout`.
_Avoid_: job, session, execution (for one run).

**Trace**
The ordered list of trace events that one run produces.
_Avoid_: log (a log is one kind of trace event), recording.

**Trace event**
One record in a trace, for example `node-start`, `port-value` or `log`.
_Avoid_: message, signal.

**Run history**
The saved run records. It keeps at most 20 unpinned runs.
_Avoid_: run log, archive.

**Replay**
The playback of a saved run on the canvas. It uses the project snapshot of that run.
_Avoid_: rerun, re-execution (a replay does not run code).

## Aggregates and rules

**Aggregate**
A group of objects with one root. Only the root changes the group. The project and the graph definition are aggregates.
_Avoid_: entity group, module.

**Command**
A function in Modeling that changes an aggregate. It returns a result: the new aggregate or a domain error.
_Avoid_: mutation, action (an action is an Editor term).

**Domain error**
The error value that a command returns when it rejects a change. A rejected command leaves the aggregate unchanged.
_Avoid_: exception.

**Invariant**
A rule that is true for each valid aggregate. The list is in ADR 0004.
_Avoid_: constraint, validation rule.

## Contexts

**Modeling**
The context that owns the project, the definitions, the bodies and the rules of the graph.

**Compilation**
The context that turns a project into TypeScript and gives the types of the ports and edges.

**Execution**
The context that runs the code in a worker, records the trace and keeps the run history.

**Editor**
The context that shows the project: canvas, panels, replay and the reactive store.

The allowed dependencies between contexts are in ADR 0003.

## Infrastructure

**Service port**
An interface that the domain uses to reach infrastructure, for example `RunHistory`. It uses domain terms only.
In this glossary, "port" alone means a node port.
_Avoid_: gateway, repository, driver.

**Adapter**
The class that implements a service port with one technology, for example `IndexedDbRunHistory`.
It lives in an `adapters/` folder and converts library errors to error values.
_Avoid_: driver, wrapper, provider.

**Fake**
An in-memory implementation of a service port, for tests, for example `InMemoryRunHistory`.
_Avoid_: mock, stub (a fake has real behavior).

**Composition root**
The one file that creates the adapters and connects them: `src/main.ts`.
_Avoid_: bootstrap, container.
