# Dossier

One JSON file per piece of work, rendered to one self-contained HTML file. It is the only
planning artifact the skills in this repo write: brief, foundation, spec, decisions, plan and
execution record. There are no markdown companions.

```
node dossier.mjs init     <workspace-dir> --title "<title>" [--ticket --tier --oversight …]
node dossier.mjs status   <dossier.json>
node dossier.mjs get      <dossier.json> <path>
node dossier.mjs set      <dossier.json> <path> <value>      # also: merge, add, remove
node dossier.mjs revise   <dossier.json> <foundation|spec|plan> --reason "<why>"
node dossier.mjs validate <dossier.json>
node dossier.mjs build    <dossier.json> [--out <file.html>] [--open]
```

No dependencies, no server; screenshots are inlined, so the HTML can be moved or attached on its
own. Try it: `node dossier.mjs build sample/dossier.json --open`.

## How skills use it

- `init` creates `<workspace>/dossier.json` and copies this tool into `<workspace>/.dossier/`
  (`dossier.mjs`, the schema, the template, `GUIDE.md`). Every skill and subagent then uses that
  copy, so a skill in another plugin needs no path into this one, and an old dossier keeps
  rendering with the version that wrote it.
- **`GUIDE.md` is the writer's reference** for agents: commands, paths, what goes where, ids,
  revisions, decisions, the execution record, and how a pasted review is applied.
- Writes go through `set` / `merge` / `add` / `remove` / `revise`, addressed by path
  (`spec.latest.blocks[api-prefs-get]`, `execution.tasks[t-model]`). Each validates the result
  first, writes atomically, and changes nothing when the result would be invalid.
- `hooks/hooks.json` runs `hook.mjs` after any Write or Edit of a `dossier.json`, so a direct
  edit that breaks the file is reported to the agent immediately.
- The `dossier` skill is the human's handle: open it, report status, apply a pasted review.

## The contract

`dossier.schema.json` is the single definition. Agents write against it, `dossier.mjs` enforces
it, `template.html` renders it.

| Key | Holds | Written by |
|---|---|---|
| `meta`, `brief` | goal, constraints with sources, deferred scope, discovery Q&A, open questions, which foundations apply, repo orientation | blueprint discovery |
| `foundation` | data model and contracts, versioned | blueprint foundation phase |
| `spec` | what is added, modified or removed, versioned | blueprint spec phase |
| `decisions` | architectural choices, and calls the agent made for the user | every phase |
| `plan` | tasks with files, traps, tests and verification, versioned | blueprint plan phase |
| `execution` | task status, deviations from the plan, checks, screenshots | execute-plan, verify-before-done, ui-validation |
| `extras` | any further tab (research) | anyone |

Rules the validator adds on top of the schema:

- Block ids are unique across the document and stable across revisions. The diff view matches
  blocks by id, so renaming an id reads as one block removed and another added.
- A new revision is a full copy of the section with a `reason`. Earlier revisions are never edited.
- Every spec `change` block is implemented by at least one plan task.
- The plan is frozen once `execution` exists. What differed goes in `execution.deviations`.
- A gate other than `auto` carries a `gateReason`; a migration task is never `auto`.
- Placeholder text (TBD and similar) fails validation.
- `brief` is required once a foundation, spec or plan exists.

The shape is expected to move as the viewer gets used. There is no migration code: a dossier
renders with the tool copy in its own `.dossier/`, and a schema change only has to keep the
skills and `GUIDE.md` in step.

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
