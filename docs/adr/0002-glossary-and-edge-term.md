# 2. A glossary, and the term "edge"

Status: accepted. Amended by ADR 0009: "edge" now names a Codemap edge between two nodes. The glossary holds the Codemap terms.

## Context

CodeBlocks had good domain words but no written definition of them.
Some concepts had two names. The model type is `GraphEdge`, but comments, UI text and
`WireEdge.svelte` said "wire" for the same thing.
Two names for one concept cause mistakes in code, in docs and in reviews.

## Decision

1. We keep one glossary in `GLOSSARY.md` at the repository root.
   Each term has one definition and a list of words to avoid.
2. We choose the term **edge**. We ban the word **wire** and its forms (`wires`, `wired`, `unwired`, `wiring`).
3. We rename code, comments, UI text and docs to the glossary terms.
   The rename is mechanical and complete. It is in its own commits, apart from behavior changes.
4. A spell check enforces the glossary. It uses `cspell`.
   The glossary words are in the dictionary (`cspell-words.txt`). The banned words are in `flagWords` (`cspell.json`).
   The banned words are wire (and its forms), vertex, vertices, cable, cables and stdlib.
   Other words to avoid are common English words, for example "function". The code review checks them.
   The check is part of `npm run check:all`.

### Why "edge" and not "wire"

- The data model, the contracts, the identifiers (`EdgeId`, `edgeSpans`, `edgeErrors`) and the Quint specification already use "edge".
  About 200 lines use "edge". About 40 lines use "wire".
- The library `@xyflow/svelte` uses "edge". The adapter code maps our edges to its edges.
- "Edge" is the common word in graph theory. The graph rules (cycle, DAG) use it.
- The cost of the rename is smaller: only the minority term changes.

### What stays

- `Handle` stays where it names a `@xyflow/svelte` component. It is not a domain word.
- "Wire" stays in `GLOSSARY.md` and in this ADR, only to name the banned word.
  The spell check ignores these two files.

## Consequences

- A new term needs an entry in `GLOSSARY.md` and in the cspell dictionary.
- A banned word in new code fails CI. The author must use the glossary term.
- Old external material (issues, commits) can still say "wire". The glossary entry for **Edge** lists the old word.
