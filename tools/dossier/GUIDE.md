# Writing a dossier

A workspace holds one `dossier.json`. It is the only planning artifact: brief, foundation, spec,
decisions, plan and execution record. There are no markdown companions. A human reads it as
`dossier.html`, built from the JSON.

```
<workspace>/
├── dossier.json        the record; every skill reads and writes this
├── dossier.html        built on demand; never edited
├── .dossier/           this guide, the schema, the tool (copied in by `init`)
└── screenshots/ …      files the dossier points at
```

`D` below means `node <workspace>/.dossier/dossier.mjs`, and `F` means `<workspace>/dossier.json`.
`.dossier/dossier.schema.json` is the exact shape; read the `$defs` entry for whatever you are
about to write.

## Commands

| Command | Use |
|---|---|
| `D status F` | A few lines: what exists, which revision, what is pending. Read this before anything else. |
| `D get F <path>` | Read one part. Prefer it to reading the whole file. A missing path exits 2 and prints `not set` or `nothing at`: treat that as absent. |
| `D set F <path> <value>` | Replace what is at the path. Creates a missing key. |
| `D merge F <path> <object>` | Set some fields of an object and keep the rest. |
| `D add F <path> <value>` | Append to an array. |
| `D remove F <path>` | Delete a key or an array item. |
| `D revise F <foundation\|spec\|plan> --reason "<why>"` | Open the next revision as a copy of the current one. Sets `meta.status` `planning`. The new revision needs a new approval. |
| `D approve F <foundation\|spec\|plan> v<N>` | Record a person's approval of the latest revision. For `plan`, sets `meta.status` `executing`. |
| `D resume F` | After a stop (`needs-you`), the only way back to `executing`. Refuses when the plan is not approved. |
| `D validate F` | Check without changing anything. |
| `D build F --open` | Validate, write `dossier.html`, open it in the browser. |

**Paths.** Dotted keys. `[n]` is an index, `[id]` is the item with that id, and `latest` is the
newest revision of a versioned section: `brief.constraints`, `spec.latest.blocks[api-prefs-get]`,
`plan.latest.blocks[t-model].gate`, `execution.tasks[t-model]`, `decisions[d-queue-choice].status`.
With `set` and `merge`, an `[id]` that does not exist yet is created. The value
needs no `id` of its own then; the path supplies it.

**Values.** JSON, or a bare string. For anything longer than a line, write the JSON to a file in
the workspace and pass `@<file>`, or pipe it and pass `-`. Shell quoting breaks long inline JSON.

**Every write is checked.** A command that would leave the file invalid prints one line per
problem, exits 1 and changes nothing. Fix the value and run it again. Every write goes through `D`,
prose fixes included. Never edit `dossier.json` by hand.

## What goes where

| Key | Holds | Written by |
|---|---|---|
| `meta` | title, ticket, branch, PR, tier, oversight, status | whoever creates the workspace; status by each phase |
| `brief` | goal, why, constraints with sources, out of scope, discovery Q&A, open questions, which foundations apply, repo orientation | discovery |
| `foundation` | data model and contracts: `entity`, `table`, `code`, `note` blocks | spec only. The builders return blocks to it. |
| `spec` | what is added, modified or removed: `change`, `behavior`, `table`, `code`, `note` blocks | spec phase |
| `decisions` | design choices, and calls made for the user | every phase |
| `plan` | `task` blocks | plan phase |
| `execution` | task status, deviations, checks, screenshots | execution and verification |
| `extras` | further tabs (research, a digest), each a list of `note` / `table` / `code` blocks | any skill |

`meta.status` is `planning` while drafting, `awaiting-approval` while a human gate is open,
`executing` during execution, `needs-you` when the run has stopped on a person, `done` at the end.
Only `D approve F plan v<N>` and `D resume F` set `executing`. `D set F meta.status executing` is refused.

## Ids

Every block, decision, deviation and screenshot has an `id`: lowercase letters, digits and
hyphens, starting with a letter. One id means one thing in the whole document, so references
never need a section prefix.

- Name blocks for what they are: `tbl-notification-prefs`, `api-prefs-get`, `ui-settings-panel`.
- Tasks `t-<short-name>`, decisions `d-<short-name>`, deviations `dev-<short-name>`, screenshots `s-<short-name>`.
- An id never changes once written. The revision view matches blocks by id, so a renamed id
  shows as one block removed and another added.

## Revisions

`foundation`, `spec` and `plan` are `{ "revisions": [ { "v": 1, "date": "YYYY-MM-DD", … } ] }`.

- **First draft:** `D set F spec @spec.json`, where the file holds `{ "revisions": [ { "v": 1, … } ] }`.
- **Review fixes** go into the current revision in place. A revision is still a draft until a human has seen it.
- **A human pushed back, or a later phase found it wrong:** `D revise F spec --reason "<what moved and why>"`,
  then change the new revision. Earlier revisions are never edited. The reason is what the
  reader sees first, so write it for someone who read the previous version.
- **The plan is frozen once `execution` exists.** What was built differently goes in
  `execution.deviations`, never back into the plan.

Each revision has a `review` line: who reviewed it and what they concluded. Never leave it out,
and never imply a review that did not run (`"none: reviewer failed twice, UNREVIEWED"` is valid).

## Decisions

Two kinds, one list.

**`architectural`**: a design choice and the options it beat. Status `locked`, or `superseded`
with `supersededBy`. Add one whenever a reader would ask "why not the other way".

**`auto`**: a call you made instead of stopping to ask, because the run is unattended or the
question was not worth a stop. Status `pending` until the human answers it in the viewer; then
`accepted` or `overridden`. `reversible` is required: `easy`, `costly` or `no`.

In auto mode, **every time you would have asked the user, add an `auto` decision instead.** That
includes an assumption made during discovery, a default taken for a worker's question, and a
knowledge note you would have offered to save. This list is how the user audits an unattended run.

```json
{
  "id": "d-default-optin",
  "kind": "auto",
  "phase": "planning",
  "title": "Existing users default to opted in",
  "decision": "Backfill every existing user with email notifications on.",
  "why": "Matches current behaviour; nobody loses mail they get today.",
  "alternatives": [{ "option": "Default off", "rejected": "Silently stops mail for every current user." }],
  "reversible": "costly",
  "relates": ["tbl-notification-prefs"],
  "status": "pending"
}
```

`phase` is `planning` or `execution`. `relates` lists the block ids the decision shapes.

## Execution

Created when execution starts, against one plan revision:

```json
{ "planRev": 1, "started": "YYYY-MM-DD", "baseSha": "<git rev-parse HEAD>", "mode": "subagent-per-task",
  "checkpoint": "on-failure-only", "tasks": [], "deviations": [], "verification": [] }
```

- **Next task:** `D next-task F` prints JSON with `state`:
  - `ready`: `task` is claimed. `implements` holds its spec and foundation blocks. If `stopAfter` is true, stop after `done`.
  - `waiting`: a person must act (`reason` says what). It hands out nothing while `meta.status` is not `executing`.
    A `live` task waits before it starts, also when a crashed run left it `in-progress`.
    Ask a question that names the task. After the person approves it, run `next-task --go <id>`.
    A "continue" to a stop is not approval of a live task.
  - `blocked`: no task is ready. `complete`: every task is done or skipped.
  Only one runner per dossier. A task left `in-progress` comes back with `resumed: true`; check `git log` before redoing it.
- **Task result:** `D done F <id>` with exactly one of `--commit <sha>` (must exist), `--blocked "<why>"`, `--skipped "<why>"`.
  `--blocked`, and `done` on a `review` or `eyes` task, set `meta.status` to `needs-you`.
- **Deviation:** anything built differently from the plan, however small, with the reason.
  `impact` is `none`, `follow-up` (needs `followUp`) or `spec-change`. Anything other than `none`
  lands in the human's review queue.

  ```json
  { "id": "dev-sdk-paginator", "task": "t-list-endpoint", "kind": "api-mismatch",
    "planned": "Call `client.listAll()`.", "actual": "Used `paginate(client.list, …)`.",
    "why": "`listAll` does not exist in the pinned SDK 3.2; it was added in 3.4.", "impact": "none" }
  ```

  `kind` is `api-mismatch`, `version`, `scope`, `blocked` or `other`.
- **Check:** `D add F execution.verification '{"name":"Unit tests","command":"npm test","result":"pass"}'`.
- **Screenshot:** `path` is relative to the dossier file and the file must exist. `block` is the
  spec block it shows; `baseline` is the before image when there is one.
- **Finished:** `D set F execution.finished <YYYY-MM-DD>`.

## Text

Strings render with a small markdown subset: `` `code` ``, `**bold**`, `[label](https://…)`.
In long fields (`details`, `intent`, `why`, note `body`), a blank line starts a paragraph and
consecutive `- ` lines make a list. No headings, no tables in text; use a `table` block.

`TBD`, `TODO`, `FIXME` and similar fail validation anywhere. Decide it, or record it as an open
question in `brief.open` or as an `auto` decision.

## Showing it to the human

`D build F --open` at every human gate and at the end of a run. In the viewer the human marks
each pending decision, veto point and deviation, flags blocks, and presses **Copy review**. They
paste that text back:

```
Review of <slug> (spec v1, plan v1)
Accepted (2): decision d-default-optin, spec api-prefs-get
Push back (1):
- [decision d-hide-sms] Hide the SMS toggle
  <their note>
Flagged blocks (1):
- [plan/t-backfill] Backfill existing users
  <their note>
Not reviewed (0): none
```

Apply it: an accepted `decision <id>` becomes `status: accepted`; a pushed-back one becomes
`overridden` and its note is a change request. Push-backs and flags on spec, foundation or plan
blocks mean a new revision of that section with the notes as the reason. A pushed-back deviation
is a follow-up to raise with the user. Then rebuild.

Every command except `init` and `find` takes the dossier as its `dossier.json` path, its workspace directory, or the workspace name under `.claude-plans`. `build --open` opens a browser only from a terminal.

`meta.oversight` is the one mode switch (rules: CONVENTIONS.md § Modes). Change it only with `mode <dossier> <every-step|plan-check|auto> --reason "<who asked>"`; it records the switch as a decision. In `auto`, `approve … --by auto` records the approval with a pending `auto` decision, and `review`/`eyes` gates add an `auto` decision instead of stopping. `live` tasks always wait for `next-task --go`.
