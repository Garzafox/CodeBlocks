# Glossary

This file defines the words of Codemap.
Use these words in code, comments, UI text and docs.
Each entry has one definition and a list of words to avoid.
A spell check in CI fails when the code uses one of these banned words: wire (and its forms), vertex, vertices, cable, cables and stdlib.
For the other words to avoid, the code review checks the use (see ADR 0002).

ADR 0009 converted CodeBlocks into Codemap. The authoring terms are at the end of this file, under "Removed terms".

## Code base structure

**Snapshot**
The nodes and the edges of one code base, taken at a git ref or at the working tree.
A snapshot holds no areas.
_Avoid_: graph, scan, index, model.

**Node**
One thing in a snapshot: a module, an external package, a Convex function, a table or a route.
_Avoid_: vertex, vertices, element, entity.

**Module**
One source file in the code base. A folder is never a module.
_Avoid_: file (for the node), component (a component is one kind of UI module), package.

**External package**
An npm package or a Node built-in, for example `node:fs`, that a module imports. An external package is in no area.
_Avoid_: dependency, library, vendor, third-party module.

**Convex function**
An exported Convex query, mutation, action or HTTP action, public or internal. It is declared in one module.
_Avoid_: endpoint, handler, function (alone), procedure.

**Table**
A Convex table that a Convex function reads or writes. A table is in no area.
_Avoid_: collection, document (a document is one row).

**Route**
A TanStack Start file route: a URL path, declared in one module.
_Avoid_: page, screen, URL.

**Edge**
A directed dependency from one node to another node. It has one kind: import, call, read or write.
_Avoid_: wire, connection, link, arrow, cable, dependency (for the graph object).

**Import edge**
An edge from a module to a module or an external package that it imports.

**Call edge**
An edge from a module or a Convex function to a Convex function that it references through `api` or `internal`.
_Avoid_: invocation, request.

**Read edge**
An edge from a Convex function or a module to a table that it reads.

**Write edge**
An edge from a Convex function or a module to a table that it inserts, patches, replaces or deletes.

**Extractor**
The part of Analysis that reads the code of one framework into nodes and edges, for example the Convex extractor and the TanStack extractor.
_Avoid_: adapter (an adapter implements a service port), plugin, parser.

## Areas

**Area**
A named group of modules. A name with `/` puts the area in an area group.
_Avoid_: layer, folder, cluster, domain, package.

**Area group**
The areas whose names start with the same prefix and `/`. For example, `convex/billing` is in the area group `convex`.
_Avoid_: super-area, parent area, namespace.

**Area config**
The file in the code base that maps globs of module paths to area names, in order.
_Avoid_: area map (the area map is the result).

**Default area**
The area that Codemap gives to a module that no glob of the area config matches. It comes from the folder path of the module.
_Avoid_: heuristic area, fallback area.

**Area map**
The area of each module, from the area config and the default areas.
One diff, one list of findings and one view use one area map.
_Avoid_: layout, partition, area config (the config is the input).

## Comparison

**Base**
The older snapshot of a diff.
_Avoid_: before, old, left.

**Head**
The newer snapshot of a diff. It can be the working tree.
_Avoid_: after, new, right.

**Diff**
The structural difference between the base and the head, under the area map of the head.
_Avoid_: delta, change set, comparison (Comparison is the context).

**Identity**
The link between a node of the base and a node of the head that are the same thing.
_Avoid_: match, mapping.

**Move**
A node that keeps its identity from the base to the head, but has a new path or a new module.
_Avoid_: rename (a rename is one kind of move), relocation.

**Area move**
A move that puts a module in a different area of the area map.
_Avoid_: area change, area rename.

**Shim**
A module at the old path of a move that only re-exports the new path. Only a diff can find a shim.
_Avoid_: barrel (a barrel re-exports many modules on purpose and is never a shim), alias, stub.

## Findings

**Rule**
A deterministic check of a snapshot or of a diff, for example `hub`, `area-cycle`, `scattered-writes` or `shim`.
_Avoid_: lint, check (alone), heuristic, policy.

**Finding**
One problem that a rule reports at one node or one group of nodes. It has a score, and no severity level.
_Avoid_: issue (an issue is a GitHub issue), warning, smell, violation, problem.

**Score**
The number that tells how large a finding is, for example the number of areas that import a hub.
_Avoid_: severity, weight, rank.

## Contexts

**Analysis**
The context that takes a snapshot, runs the extractors and makes the area map.

**Comparison**
The context that finds the identity of nodes across two snapshots and makes the diff.

**Findings**
The context that runs the rules on a snapshot or on a diff, and makes the diff of findings.

**Viewer**
The context that shows a snapshot, a diff and the findings in the browser.

**Schema**
The shared types of the versioned JSON documents: snapshot, area map, diff, findings and area config.

The allowed dependencies between contexts are in ADR 0009.

## Infrastructure

**Service port**
An interface that the domain uses to reach infrastructure. It uses domain terms only.
_Avoid_: gateway, repository, driver.

**Adapter**
The class that implements a service port with one technology.
It lives in an `adapters/` folder and converts library errors to error values.
_Avoid_: driver, wrapper, provider, extractor (an extractor reads framework code).

**Fake**
An in-memory implementation of a service port, for tests.
_Avoid_: mock, stub (a fake has real behavior).

**Composition root**
The one file that creates the adapters and connects them.
_Avoid_: bootstrap, container.

## Removed terms

ADR 0009 removed the authoring features. Do not use these terms for Codemap.
Old issues, commits and ADRs 0001, 0003, 0004 and 0007 still use them.

- **Project**, **Definition**, **Code definition**, **Graph definition**, **Entry definition**, **Body**: the authoring model.
- **Call node**, **Literal node**, **Input node**, **Output node**, **Fnref node**, **Port**, **Lazy port**: the parts of a body. "Node" now has the Codemap meaning.
- **Recursion**: a property of the authoring call graph.
- **Library**: the built-in code definitions.
- **Generated file**, **Span map**: the outputs of codegen.
- **Run**, **Trace**, **Trace event**, **Run history**, **Replay**: the execution of a project.
- **Aggregate**, **Command**, **Domain error**, **Invariant**: the rules of ADR 0004.
- **Modeling**, **Compilation**, **Execution**, **Editor**: the contexts of ADR 0003.
