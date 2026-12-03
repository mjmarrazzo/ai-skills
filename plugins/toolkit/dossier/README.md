# Dossier

One JSON file per piece of work, rendered to one self-contained HTML file. It replaces
`handoff.md`, `foundation.v<N>.md`, `spec.v<N>.md`, `plan.v<N>.md`, `decisions.md` and
`open-questions.md` as the thing a human reads.

```
node dossier.mjs validate <dossier.json>
node dossier.mjs build    <dossier.json> [--out <file.html>] [--open]
```

`build` validates first and writes nothing if the file is invalid. No dependencies, no server;
screenshots are inlined, so the HTML can be moved or attached on its own.
Try it: `node dossier.mjs build sample/dossier.json --open`.

## The contract

`dossier.schema.json` is the single definition. Agents write against it, `dossier.mjs` enforces
it, `template.html` renders it.

| Key | Holds | Written by |
|---|---|---|
| `meta`, `brief` | goal, constraints with sources, deferred scope, discovery Q&A | blueprint discovery |
| `foundation` | data model and contracts, versioned | blueprint foundation phase |
| `spec` | what is added, modified or removed, versioned | blueprint spec phase |
| `decisions` | architectural choices, and calls the agent made for the user | every phase |
| `plan` | tasks with files, traps, tests and verification, versioned | blueprint plan phase |
| `execution` | task status, deviations from the plan, checks, screenshots | execute-plan, ui-validation |
| `extras` | any further tab | anyone |

Rules the validator adds on top of the schema:

- Block ids are unique across the document and stable across revisions. The diff view matches
  blocks by id, so renaming an id reads as one block removed and another added.
- A new revision is a full copy of the section with a `reason`. Earlier revisions are never edited.
- Every spec `change` block is implemented by at least one plan task.
- The plan is frozen once `execution` exists. What differed goes in `execution.deviations`.
- A gate other than `auto` carries a `gateReason`; a migration task is never `auto`.
- Placeholder text (TBD and similar) fails validation.

## Adding to it

A new block type (for example a typed `operation` block for the foundation):

1. `dossier.schema.json`: add the definition under `$defs`, and reference it from the `oneOf`
   of each section that may contain it.
2. `template.html`: add one entry to `BLOCKS` with `kind` and `body`. Render text through the
   context helpers (`c.t`, `c.p`, `c.code`, `c.each`) and the revision comparison works unchanged.

A new versioned section: add it to the schema, to `VERSIONED` in both files, and one `sec(...)`
line in `tabs()`. An unversioned tab needs no code: use `extras`.

## Review state

Verdicts and flags are kept in the browser's localStorage per `meta.slug`; the HTML file is
never written to. "Copy review" produces text to paste back to the agent, which then updates
decision statuses or opens a new revision in the JSON.
