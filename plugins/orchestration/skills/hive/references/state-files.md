# State files and the grant rule

Every file hive reads or writes, and the one autonomy rule that makes the whole design work.

## `dossier.json` — the record

Per workspace, at `.claude-plans/<active>/dossier.json`, created by hive with the dossier tool's `init` before any phase runs:

```bash
SRC=$(ls -d ~/.claude/plugins/cache/*/toolkit/*/dossier 2>/dev/null | sort -V | tail -1)
node "$SRC/dossier.mjs" init <workspace> --title "<short title>" --tier <tier> --oversight <every-step|plan-check|auto> \\
  [--ticket <KEY> --ticket-url <url>] [--branch <branch>]
```

`init` also copies the tool into `<workspace>/.dossier/`; every later call uses that copy (`D` = `node <workspace>/.dossier/dossier.mjs`, `F` = `<workspace>/dossier.json`). The writer's reference is `<workspace>/.dossier/GUIDE.md`.

It is the single human-readable artifact of the run — brief, foundation, spec, decisions, plan, execution — and the phases own its content. Hive's own touches are few:

| Hive does | Command |
|---|---|
| Read where the run stands | `D status F` |
| Decide whether a foundation phase runs | `D get F brief.foundations` |
| Track status, tier, branch, PR | `D merge F meta '{"status":"awaiting-approval"}'` |
| Record a call it made for the user | `D add F decisions '<auto decision>'` |
| Show it to the human | `D build F --open` |

`meta.oversight` uses hyphens (`every-step`, `plan-check`); the grant below keeps its spaced spelling. They mean the same thing.

The two JSON files below are machine state: who may proceed without asking, and where the run is. They are not for a human and do not go in the dossier.

## `.pipeline.json` — the grant

Per workspace, at `.claude-plans/<active>/.pipeline.json`.

```json
{
  "orchestrator": "hive",
  "oversight": "every step | plan check | auto",
  "tier": "direct | plan-only | full",
  "mode": "interactive | auto",
  "stop_at": "ready-for-review",
  "issue_target": "github | jira | none",
  "task_ref": "<issue number/URL or short task description>",
  "granted_at": "<date -u +%Y-%m-%dT%H:%M:%SZ — never fabricated>",
  "upsized_at": "<same format; present only after an upsize rewrote tier>"
}
```

New fields: `oversight`, `tier`, `upsized_at`. `tier` is the only field hive rewrites, and it does so atomically (tmpfile + `mv`). `granted_at` comes from `date -u +%Y-%m-%dT%H:%M:%SZ` and is never fabricated.

### The one autonomy rule

> Hive writes `"mode": "auto"` into `.pipeline.json` **only when `oversight == "auto"`.** At `every step` and at `plan check` the file says `"mode": "interactive"`.
>
> A **sealed worker** gets its autonomy from grant source 2 — hive puts `mode=auto` in that worker's invocation prompt, because a worker cannot ask a question and a worker that goes interactive just stalls.
>
> An **inline phase** gets its autonomy from grant source 3 — it reads the file, and outside `oversight=auto` the file says interactive, so it stays interactive.
>
> `oversight` never overrides `mode`. Readers resolve interactive-vs-auto by blueprint's existing three sources, unchanged, and read `oversight` only to refine *how* they behave once that is settled.

Resolution order for every reader (`blueprint`, `execute-plan`, `finish-branch`), unchanged from today:

1. The user said so this turn.
2. The invocation prompt carries `mode=auto`.
3. `.pipeline.json` carries `"mode": "auto"`.

None of the three → interactive. This is verbatim in meaning from blueprint's "Autonomy is granted, never inferred" section. `oversight` and `tier` are additive, advisory, and never required — a reader who has never heard of them behaves correctly on a hive grant.

### Direct tier writes no grant, no workspace and no dossier

There is no spec, plan, or execution state to protect, and the run is one worker plus one reviewer. Both its workers are sealed, so they carry `mode=auto` at every oversight level (grant source 2); the `every step` pause lives in hive, between the reviewer's verdict and the commit, never inside a worker. A direct run that upsizes creates the workspace, the dossier and the grant at that moment.

## `hive.json` — the run cursor

New, per workspace: `.claude-plans/<active>/hive.json`. Written atomically after every phase transition.

```json
{
  "orchestrator": "hive",
  "run_id": "2026-09-09T22:39:05Z",
  "tier": "full",
  "oversight": "plan check",
  "phase": "triage | discovery | foundation | spec | plan | execute | verify | ship | done",
  "phase_status": "in_progress | complete | halted",
  "triage": { "...": "the estimate below, verbatim" },
  "upsizes": [
    { "at": "<ts>", "from": "plan-only", "to": "full", "phase": "plan", "reason": "<worker's one-line reason>" }
  ],
  "workers": [
    { "phase": "spec", "model": "opus", "artifact": "spec v1", "at": "<ts>" }
  ],
  "halt": { "at": "<ts>", "condition": "<name>", "detail": "<one line>" },
  "resume_prompt": "<verbatim paste-able text for a fresh session>",
  "last_event": "<one line>"
}
```

**Two-files rationale.** The grant is durable evidence and is read-cached. The cursor is rewritten constantly; it is a breadcrumb, and the dossier is the record.

## `.claude-plans/.hive-oversight`

Per repo, one line: `<oversight>\t<ISO ts>`. Written after the entry question resolves; read only to pick the highlighted option. Missing, unreadable, or unrecognised → default `every step`. It is a **highlight, not a default**: the question is asked every run.

## `.claude-plans/hive-log.md`

At the `.claude-plans/` root, not inside a workspace — direct-tier runs create no workspace. Append-only, created with a `# hive run log` header on first use.

```text
- 2026-09-09T22:41:03Z · direct · branch=MSP-1234/add-retry · a1b2c3d · files=2 · reviewer=ACCEPT · verify=pass · "add retry to the webhook client"
- 2026-09-09T22:45:11Z · upsize · plan-only→full · phase=plan · reason="task needs a new SQS queue"
```

Fields are ` · `-separated `key=value` pairs after the timestamp and event kind, ending with the quoted task one-liner. `upsize` events are written from **every** tier, which makes this the record of hive's sizing accuracy. Nothing else writes here.

## The workspace tree

```text
.claude-plans/
├── .hive-oversight                   # NEW — per-repo last oversight choice, one line
├── hive-log.md                       # NEW — append-only; direct-tier runs + all upsizes
└── <YYYY-MM-DD>-<slug>/              # plan-only and full tiers only
    ├── .pipeline.json                # EXTENDED — grant + tier (tier rewritable)
    ├── hive.json                     # NEW — run cursor, upsizes, resume prompt
    ├── dossier.json                  # the record: brief, foundation, spec, decisions, plan, execution
    ├── dossier.html                  # built from dossier.json for the human
    ├── .dossier/                     # tool, schema, template, GUIDE.md (copied by init)
    ├── screenshots/                  # ui-validation; referenced from dossier execution.screens
    └── verify.json                   # verify-before-done, unchanged
```

Invariants:

- `dossier.json` and `.pipeline.json` exist before any phase worker is spawned.
- `hive.json.phase` is monotonic except on upsize, which may move it backward to the phase the new tier restarts from.
- A workspace has at most one live hive run.
- Slug derivation: ticket key if the work item carries one (`^[A-Z][A-Z0-9]+-\d+`), else a 3–5 word kebab summary, always date-prefixed.

## Resume and crash recovery

Detection at entry, in order:

1. Active workspace holds `.pipeline.json` with `"orchestrator": "hive"` → resume candidate.
2. Read `hive.json` for `phase` / `phase_status`. **Cross-check against the dossier, and trust the dossier** — `hive.json` is a breadcrumb. `D status F` shows it in a few lines: `brief` written → discovery landed; `foundation` / `spec` / `plan` at a revision → those phases landed (empty `brief.foundations.kinds` with a reason also counts as foundation landed); the `execution` line → how many tasks are done, which is next, which are blocked; `verify.json` with `commit_sha == HEAD` and `pass` → verify landed; `gh pr view --json url,isDraft,statusCheckRollup` → whether ship started or finished.
3. Resume silently when the grant is still valid — same `task_ref`, same branch, `stop_at` unchanged — and note the resume in the final report. Otherwise confirm: *"found a partial hive run at `<workspace>`, tier `<t>`, last completed phase `<p>`; resume from `<next>`?"*

Never re-run a completed phase: no re-planning over an existing plan, no re-executing `done` tasks, no second PR. **Verify is the sole exception — always re-run it on resume**, cheap and staleness-prone.

`hive.json.resume_prompt` is regenerated on every phase transition and holds a paste-able instruction for a fresh session: the workspace absolute path, the tier, the oversight level, the phase to resume from, and what the dossier already holds. It is printed once at the end of a run and once at any halt — **never as a mid-run gate**.

## Source of truth

The three-source grant rule above is the one in blueprint's and execute-plan's "Autonomy is granted, never inferred" sections, reproduced, not improved. Hive adds no fourth way to become autonomous.
