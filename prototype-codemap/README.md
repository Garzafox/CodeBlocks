# Codemap prototype (throwaway)

This folder is a prototype. Do not import it from the app, and do not merge it into `main`.

## Question

Can a module-graph snapshot, taken at two git refs and diffed, show a known refactor correctly? Can it also find hotspots in a Convex + TanStack Start code base?

## Run it

```bash
node prototype-codemap/codemap.mjs --repo . --base 398c2e1^1 --head 398c2e1 --html prototype-codemap/out-pr15.html
```

- `--repo`: the git repository to read. The tool reads git objects, so it does not need a checkout.
- `--base`, `--head`: the two refs. Without `--base`, the tool prints the findings for one snapshot.
- `--depth`: the folder depth of an area (default 3).
- `--html`: writes the visual diff (`view.html` with the data inlined).

## Verdict

| Test | Known change | Result |
|---|---|---|
| CodeBlocks PR #16 | Pure move into `packages/core` | Correct: 56 files moved, 10 areas renamed, 0 edges changed. |
| CodeBlocks PR #15 | Ports and adapters | Correct: `typescript` and `fflate` left the domain, `src/main` became the composition root. |
| xuntas #241 | Convex functions moved into domain folders, with shims | Correct after the shim fix: 59 files and 263 functions moved, 31 areas merged into 9, 0 edges changed. |

What worked:

1. The text diff is reliable. Git rename and copy data, plus shim detection, give a stable identity across refs.
2. Area renames and merges make a structural diff possible. Without them, a move looks like hundreds of removed edges.
3. Convex parsing works on syntax only: 269 functions, and all `api.*` / `internal.*` references resolve.
4. One snapshot takes less than 1 second for 636 files.

What did not work:

1. **The flat area graph does not scale.** At 117 areas it is a hairball. The real tool needs a hierarchy (collapse to `convex/*`, `src/components/*`, and expand on click) and a focus mode (one area and its neighbors).
2. **Table writes are incomplete.** `ctx.db.patch(id, …)` and `ctx.db.delete(id)` take an id, not a table name. The tool needs the type checker (`Id<"table">`) to find the table.
3. **The `shallow` rule is wrong for rule modules.** Files such as `convex/lib/*Rules.ts` have many small pure functions on purpose. The rule needs the deep-module idea (interface cost compared to hidden complexity), not exports per line.
4. **Fan-in by area depends on the area size.** When #241 merged 31 areas into 9, fan-in dropped for many files, but the real coupling did not change. Compare fan-in only with the same area map on both sides.
5. **The `area-cycle` rule reports one big group.** A 19-area cycle is not useful. It must show the few edges that close the cycle.
