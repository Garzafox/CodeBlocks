# 9. Convert CodeBlocks into Codemap

Status: accepted. Supersedes ADR 0001, 0003, 0004 and 0007. Amends ADR 0002 and 0008.

## Context

CodeBlocks was a visual dataflow authoring tool. PRD #17 converts this repo into **Codemap**.
Codemap is a CLI and a browser viewer. It answers three questions about a TypeScript code base:

1. **Diff:** what changed in the structure between two git refs?
2. **Findings:** where does the structure have problems?
3. **Map:** how do the parts connect across the client and the server?

The main target is Convex + TanStack Start. There, the useful path is route → module → Convex function → table.

The authoring domain (project, definition, body, run) has no place in Codemap.
`GLOSSARY.md`, ADR 0003 and ADR 0004 described that domain. Without new terms, the code and the issues mix two vocabularies.

A throwaway prototype (branch `prototype/codemap`, commit `35362b6`) tested the model on CodeBlocks PR #15 and #16 and on xuntas #241.
These lessons from the prototype set the decisions below:

- A move looks like hundreds of removed edges if the identity of a node does not continue across refs.
- Areas from the folder depth were bad. The fan-in by area changed when the areas changed, and the real coupling did not change.
- A barrel and a shim look the same in one snapshot.
- A flat graph of 117 areas is a hairball. The viewer needs groups.

## Decision

### 1. The ADRs that stay and the ADRs that go

| ADR | Status | Reason |
|---|---|---|
| 0001 Quint specification | Superseded | The specs model the authoring aggregates and the run lifecycle. Both go away. |
| 0002 Glossary and the term "edge" | Stays, amended | The glossary, the spell check and the banned words stay. "Edge" now has the Codemap meaning. |
| 0003 Bounded contexts | Superseded | Section 3 replaces the contexts. The method of ADR 0003 (one public `index.ts`, dependency-cruiser) stays. |
| 0004 Aggregates, commands and invariants | Superseded | Codemap has no aggregates. A snapshot is a value that nobody changes. |
| 0005 Ports and adapters | Stays | Git, the file system and the type checker are infrastructure behind service ports. |
| 0006 Result errors and trust boundaries | Stays | The area config and the JSON documents are trust boundaries. |
| 0007 Sandbox for the code of the user | Superseded | Codemap reads code. It never runs the code of the code base. Section 5 keeps this true. |
| 0008 The engine is a package | Stays, amended | The workspace layout stays. Section 4 gives the new package names. |

The authoring features go away: modeling, codegen, the run worker, the library and the Quint specs.
The Editor shell, the workspace setup and the CI checks stay.

### 2. The terms

`GLOSSARY.md` defines the Codemap terms. The main terms are:

- A **snapshot** holds the **nodes** and the **edges** of one code base at a git ref or at the working tree.
- A node is a **module** (one source file), an **external package**, a **Convex function**, a **table** or a **route**.
- An edge has one kind: import, call, read or write.
- An **extractor** reads the code of one framework into nodes and edges.
  We do not say "adapter" for it, because ADR 0005 uses "adapter" for the class that implements a service port.
- An **area** is a named group of modules. The **area map** gives the area of each module.
- A **diff** compares the **base** and the **head**. **Identity** links the nodes that are the same thing.
- A **rule** reports **findings**. Each finding has a **score**.

### 3. The bounded contexts

| Context | Folder | Responsibility |
|---|---|---|
| Schema | `packages/core/src/schema` | The versioned JSON types and their validators |
| Analysis | `packages/core/src/analysis` | Snapshot, the extractor interface, area config, area map |
| Comparison | `packages/core/src/comparison` | Identity, moves, shims, diff |
| Findings | `packages/core/src/findings` | Rules, findings, the diff of findings |
| Viewer | `packages/viewer` | The browser UI, from the Editor shell |

The extractors are part of Analysis, but each one is a package: `packages/convex` and `packages/tanstack`.
They implement the extractor interface that Analysis exports.
The CLI (`packages/cli`) is the composition root. It is not a context.
It creates the adapters, connects the extractors and serves the viewer (`codemap serve`).

#### Allowed dependencies

- Schema depends on no other context.
- Analysis depends on Schema.
- Comparison depends on Analysis and Schema.
- Findings depends on Analysis, Comparison and Schema. The `shim` rule and the diff of findings need a diff.
- The extractors depend on Analysis and Schema.
- The Viewer depends on Schema only. It reads JSON documents. It does not compute areas, diffs or findings.
- The CLI depends on all of them.
- No other dependency is allowed. For example, Analysis does not import an extractor.

#### Enforcement

We keep the method of ADR 0003 and ADR 0008:

1. Each context has one public `index.ts`. Other contexts import only this file.
2. Each context has one subpath in the `exports` map of its package, for example `@codemap/core/analysis`.
3. `dependency-cruiser` checks the allowed dependencies in `npm run check:all`.
4. The rule `domain-no-svelte` covers `packages/core`, `packages/convex`, `packages/tanstack` and `packages/cli`.

### 4. The packages

| Package | Folder | Content |
|---|---|---|
| `@codemap/core` | `packages/core` | Schema, Analysis, Comparison, Findings |
| `@codemap/convex` | `packages/convex` | The Convex extractor |
| `@codemap/tanstack` | `packages/tanstack` | The TanStack extractor |
| `@codemap/cli` | `packages/cli` | `codemap snapshot`, `codemap diff`, `codemap serve`, `--json`, `--md` |
| `@codemap/viewer` | `packages/viewer` | Svelte and `@xyflow/svelte`, from the Editor shell |

The other rules of ADR 0008 stay: npm workspaces, private packages, no build step, the `exports` map is the public API.

The order of the change:

1. #19 adds Schema, Analysis, Comparison and Findings as new folders in `packages/core`.
2. #21 removes the authoring contexts and the Quint specs. Then it renames `@codeblocks/core` to `@codemap/core`.
3. #22 moves the Editor shell into `packages/viewer`.

### 5. The area config

The area config is the optional file `codemap.config.json` at the root of the code base.

```json
{
  "schemaVersion": 1,
  "areas": [
    { "glob": "convex/billing/**", "area": "convex/billing" },
    { "glob": "convex/**", "area": "convex" },
    { "glob": "src/routes/**", "area": "app/routes" },
    { "glob": "src/components/**", "area": "app/components" }
  ]
}
```

1. `areas` is an ordered list. Each entry maps one glob to one area name.
2. A glob is relative to the root of the code base. It uses `/` and matches the path of a module.
3. The first entry that matches a module gives its area. Put the specific globs first.
4. A module that no glob matches gets its **default area**. The default area comes from the folder path of the module only.
   The exact default rule belongs to Analysis (#19). Because it uses only the path, a path gets the same area at each ref.
5. An area name is one or more segments, separated by `/`. A segment is not empty.
6. The segments make **area groups**. The area `convex/billing` is in the area group `convex`. The viewer collapses an area group to one node.
7. Tables and external packages are in no area.
8. Without the file, all modules get their default areas.
9. Codemap validates the file at the trust boundary (ADR 0006). An invalid file is an error. Codemap does not fall back to the default areas.
   The file rejects unknown keys, so a misspelled key does not pass without a message.
10. A JSON Schema file for editors comes from the validators of the Schema context.

We chose JSON and not `codemap.config.ts`. Codemap reads the config at a git ref, and maybe in the repo of another person.
A `.ts` config must run to give its value. That brings back the risks of ADR 0007. A JSON file is data only.

### 6. The area map of a diff

A diff uses one area map for the base and the head. The area config at the head gives this area map.
If the head is the working tree, Codemap reads the file from the working tree.

1. A snapshot holds no areas. Analysis applies the area map after the snapshot.
2. A head module gets its area from its head path.
3. A base module with an identity in the head gets the area of the head module.
   The edges between areas then change only when the edges between nodes change. A pure move shows no changed edges.
4. The diff lists each module that changed area as an **area move**: the area of its base path and the area of its head path.
   Both areas come from the head config.
5. A removed module gets its area from its base path, with the head config.

### 7. Identity and shims

1. Identity comes from git renames, from git copies whose source became a shim, and from Convex functions whose module moved.
2. A **shim** is a module at the old path of a move that only re-exports the new path.
   Only a diff finds shims. A barrel is never a shim.
3. The diff counts a shim as part of a move. The edges of a shim are not edges between areas.
4. The `shim` rule lists the shims that are still in the head. The user can remove them when the callers use the new path.

### 8. Findings

1. A rule is deterministic. The same snapshot or diff gives the same findings.
2. A finding has a score and no severity level. Lists sort by score.
   A severity level can come later, with thresholds in the area config.
3. A base finding and a head finding are the same when they have the same rule and their targets have the same identity.
4. The diff of findings lists the new findings, the resolved findings and the findings with a changed score.
5. An LLM explanation is not part of a rule. It can come later, apart from the rules.

### 9. The JSON schema version policy

The JSON documents are the contract between the core, the viewer, the CLI and the skills.
The documents are: snapshot, area map, diff, findings and area config.

1. Each document has a field `schemaVersion`, an integer. All documents share one number. The first number is `1`.
2. Each document has a field `kind`, for example `"snapshot"` or `"diff"`.
3. These changes do not change the number: a new optional field, and a new rule name.
   A reader ignores the fields that it does not know. It shows an unknown rule with its name and its score.
4. These changes increase the number by one: a removed field, a renamed field, a new type for a field, a new required field,
   a new node kind, a new edge kind, and a new meaning for a field.
5. A reader rejects a document with another number. The message tells the user to run Codemap again.
   There is no migration. A snapshot of 636 files takes less than 1 second.
6. The output is deterministic. The same input gives the same JSON:
   arrays have a fixed sort order, and the documents hold no time stamps and no absolute paths.
7. The area config follows the same number, but it rejects unknown keys (section 5).

## Considered options

- **A new repo.** Rejected: the workspace setup, the CI checks and the Editor shell stay useful.
- **Areas in the snapshot.** Rejected: a diff must apply one area map to both refs, so stored areas are not always the ones that Codemap uses.
- **The base area for a moved module.** Rejected: a pure folder move then shows many removed and added edges between areas.
  The area moves show the same information in a short list.
- **A shim is a module that re-exports exactly one module.** Rejected: a small barrel or a deliberate facade also matches.
- **Severity levels now.** Rejected: there is no CI gate in v1, and the thresholds need data from real code bases.
- **Version `major.minor`.** Rejected: one integer is enough when a reader can run Codemap again in less than 1 second.

## Consequences

- `GLOSSARY.md` lists the authoring terms as removed. New code uses the Codemap terms.
- ADR 0001, 0003, 0004 and 0007 stay in `docs/adr` as history. Their status points to this ADR.
- A change of a context border or of an allowed dependency is a change of this ADR.
- A change of the default area rule changes the output, but not the schema. The PR must say so.
- `docs/ARCHITECTURE.md` and `README.md` still describe CodeBlocks. #21 updates them when it removes the authoring features.
