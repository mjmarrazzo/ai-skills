---
name: execute-plan
description: Use this skill whenever the user wants to execute, implement, or run through an implementation plan produced by `blueprint` — phrases like "execute the plan", "implement the plan", "run the implementation", "work through the plan", "go ahead and build it", or any blueprint Phase 7 handoff that picks execute-now or subagent-driven execution. Walks the plan in the workspace's `dossier.json` task by task in either a subagent-per-task or inline-batch mode, recording status and every deviation from the plan back into the dossier, handing off to `debug-loop` on failure, `ui-validation` on frontend touches, and `verify-before-done` at the end. Skip only if the user explicitly says "just do step N" / "skim and pick", asks to do it by hand, or the plan has one trivial task.
---

# Execute-plan

Turn an approved plan (the `plan` section of a blueprint workspace's `dossier.json`) into committed code — task by task — without losing context, drifting from the spec, or thrashing on failures. The plan is frozen when execution starts: progress and everything built differently from it are written to the dossier's `execution` section, so the record of *what was planned* and *what happened* stay separate and both survive. The user picks one of two execution modes at start: **subagent-per-task** for high-stakes work, or **inline batch** for self-contained changes where velocity beats isolation.

**Announce at start:** "Using execute-plan to work through the plan task by task."

Not in scope: writing the plan (that's `blueprint`), the final pre-commit gate (`verify-before-done`), or PR creation (`finish-branch`). This is the middle stretch — from "plan approved" to "ready for the wrap-up gate".

## When to trigger

Fire on plan handoff or "execute" phrases. Pass through on surgical asks ("just step N", "I'll do it myself"). Pushy on plan handoff; quiet on anything else.

## Autonomy is granted, never inferred

execute-plan runs **interactive** by default: it asks the mode-selection question (step 5) and pauses at every task boundary (`per-task` checkpoint). It switches to **auto** (skip the mode question, default to subagent-per-task with `on-failure-only` checkpoints, record decisions as `auto` decisions in the dossier instead of asking) ONLY when one of these is literally true *at this moment*. Check them; do not recall them:

1. **The user said so this turn** — their message contains "go full auto", "skip the gates", "don't pause", or a literal `mode=auto`.
2. **The invocation prompt says so** — a calling skill spawned this run with `mode=auto`.
3. **A pipeline grant exists** — `.claude-plans/<active>/.pipeline.json` is present with `"mode": "auto"`. Confirm with Bash; this is the durable signal an orchestrator like `hive` writes, and the only one that survives a subagent boundary intact.

```bash
test -f .claude-plans/<active>/.pipeline.json && \
  grep -q '"mode"[[:space:]]*:[[:space:]]*"auto"' .claude-plans/<active>/.pipeline.json && \
  echo "GRANT: auto" || echo "GRANT: interactive"
```

`<active>` is the resolved workspace directory — `WORKSPACE_PATH` if passed, else the active-workspace pick (see "Locate the plan" below). Resolve it the same way for the probe as for the plan; never re-derive it independently. If the workspace isn't resolvable yet at entry, run this probe right after "Locate the plan" rather than before.

If none hold, you are **interactive** — even if a memory, a prior session, or the user's apparent hurry suggests otherwise. The **implicit pause** on test/lint/verification failure (see Checkpoint policy) is never waived, in either mode — auto means "don't stop to ask permission", not "don't stop when something breaks".

## Pre-flight

Run these in order before touching code. First failure stops and surfaces to user.

### 1. Worktree-already-inside check (run FIRST)

If `execute-plan` was invoked by `isolated-work`, we're already inside a worktree and must not suggest setting up another one. Detect via either probe:

```bash
test -f .git && grep -q "gitdir:.*\.git/worktrees/" .git
# or
[ "$(git rev-parse --git-common-dir)" != "$(git rev-parse --git-dir)" ]
```

If either is true, set `inside_worktree=true` and skip the isolated-work suggestion regardless of risky-plan signals. Without this guard: isolated-work wraps execute-plan, the wrapped invocation re-suggests isolated-work → loop.

### 2. Locate the plan — stop at first match:

1. **Caller-supplied `WORKSPACE_PATH=<absolute-path>`** in the invocation message. `isolated-work`, `hive` and any other wrapping skill passes this in. Discovery skipped.
2. **Explicit user path** typed in chat (a workspace directory or its `dossier.json`).
3. **Active-workspace algorithm** — canonical shared convention: the newest `.claude-plans/<dir>/` (by directory mtime) that contains a `dossier.json`.

The plan is the newest revision of the dossier's `plan` section. Throughout this skill, `D` means `node <workspace>/.dossier/dossier.mjs` and `F` means `<workspace>/dossier.json`; **read `<workspace>/.dossier/GUIDE.md` once now** — it is the reference for every read and write below.

```bash
D status F        # what exists: brief, foundation, spec, plan revision, execution progress
```

No dossier, or `plan: not written` → refuse with "no plan found; run blueprint first or pass `WORKSPACE_PATH=`". Print the workspace path and the plan revision before doing anything else so the user can catch a wrong pick.

### 3. Load companion sections

From the same dossier: `plan.latest` (**required**), `brief` (**required**), `spec.latest` and `foundation.latest` (when present), and `execution` (if present, this is a resumed run — see § Progress & resume). `decisions` is not loaded for per-task prompts.

Read them with `D get F <path>`. Do not edit any of them: `brief`, `foundation`, `spec`, `plan` and existing `decisions` are read-only to this skill.

**Spec is optional only on the plan-only tier.** If the dossier has no `spec` (`meta.tier` is `plan-only`), build the spec digest from `brief` alone, print exactly `no spec in this dossier (plan-only tier); grounding drafters in the brief`, and proceed. A dossier whose `meta.tier` is `full` with no spec is refused — a spec that should exist is missing.

### 4. Freshness check

`execution.baseSha` is the reference point (written on first run). On a resumed run, for each path in the plan's task `files`, run:

```bash
git log <baseSha>..HEAD --format=%H -- <path>
# NOT `git log -1` — that returns last-touch regardless of time and silently passes drifted plans
```

Commits made by this run's own tasks (`execution.tasks[].commit`) are expected; anything else is drift.

**On a fresh run there is no prior SHA to diff against** — recording HEAD as `baseSha` says nothing about whether the plan still matches the code. Instead, spot-check the plan against reality: pick 2–3 of the plan's `code` snippets or cited `path:line` targets and compare them (`grep`/`sed -n` the cited ranges) against current file content. Mismatches get a warning listing the stale citations before starting; treat widespread mismatch as material drift.

Outcomes:

- **Clean** (no drift detected / spot-checks match): proceed.
- **Minor drift** (HEAD moved but none of the plan's target files changed): one-line warning, proceed.
- **Material drift** (any plan-target file changed, or fresh-run spot-checks mismatch broadly): stop. List the changed files. Ask the user to accept-and-continue, refresh the plan via blueprint (a new plan revision), or cancel. Don't auto-proceed — the plan's line ranges may now point at the wrong code.

### 5. Mode selection

**Auto grant active?** Skip this question entirely. Default to **subagent-per-task** with an `on-failure-only` checkpoint policy, and proceed to step 6. The choice is recorded in `execution.mode` and `execution.checkpoint`; it is not a decision the user needs to review.

Otherwise, ask once via `AskUserQuestion`:

> How do you want to execute this plan?
>
> 1. **Subagent-per-task** (default) — Fresh sonnet drafter per task; sonnet reviewer checks the diff against the task definition. Per-task context isolation, built-in reviewer pass, auto-escalation to opus on `BLOCKED` re-dispatch and on auth/migration/root-config paths. Recommended for any plan with multiple tasks.
> 2. **Inline batch** — I execute each task in this session, pausing at task boundaries. No reviewer pass; you watch the reasoning live in the main thread. Best for tight 1-3 task plans.

Default highlight: **subagent-per-task**. The plan carries the heavy reasoning; per-task drafters can run cheap (sonnet) with auto-escalation to opus on `BLOCKED` re-dispatch and on sensitive paths (auth/migrations/root-config — see Reviewer section). Per-task isolation and the reviewer pass come for free. Pick inline batch only for tight 1-3 task plans, or when you specifically want to read reasoning live in the main thread.

### 6. Start the execution record

Fresh run (the dossier has no `execution`): freeze the plan by creating it, per GUIDE.md § Execution.

```bash
D set F execution '{"planRev": <N>, "started": "<YYYY-MM-DD>", "baseSha": "<git rev-parse --short HEAD>", "mode": "<subagent-per-task|inline>", "checkpoint": "<policy>", "tasks": [], "deviations": [], "verification": []}'
D set F meta.status executing
```

From this point the plan cannot be revised (the tool refuses). Resumed run: leave `execution` as it is.

### 7. Branch check

If on `main` / `master` / `develop`, refuse and ask the user to switch. If the plan's slug starts with a ticket key (matching `^[A-Z][A-Z0-9]+-\d+`, e.g. `PROJ-1234`), suggest `git checkout -b PROJ-1234/<short>`. Record the branch: `D set F meta.branch <branch>`.

### 8. Ticket-convention detection

A ticket key is detected from the workspace slug or a branch prefix matching `^[A-Z][A-Z0-9]+-\d+`, or from a `CLAUDE.md` convention. When a ticket key is detected, inject into every drafter prompt (Mode 1) and every inline commit step (Mode 2): _All commit messages MUST start with `<KEY>: ` where `<KEY>` is the ticket key extracted from the workspace slug._ When no ticket key is present, proceed generically with no prefix.

### 9. Comment discipline (both modes)

The comment rule in `references/subagent-prompts.md` (drafter working agreement) is the canonical wording, and it binds **every** edit this skill produces — the Mode 1 drafter prompt carries it verbatim, and in Mode 2 the main session holds itself to the same rule on its own edits. Read it once at init; don't restate a second copy.

**It outranks verbatim reproduction of the plan.** When a task's `code` snippet contains comment text, strip it as you paste unless it carries a real *why* the surrounding file would want. That is not plan drift and never warrants a `NEEDS_CONTEXT` round trip — the plan owns the code's behavior, the file's own idiom owns its comment density. Legitimate comments still land: a non-obvious *why*, a workaround and its cause, a subtle invariant.

## Mode 1: Subagent-per-task

### Per-task lifecycle

```dot
digraph task_lifecycle {
    "Record pre-dispatch SHA" -> "Drafter dispatched" -> "Drafter reports status";
    "Drafter reports status" -> "Main session re-runs verification" [label="DONE"];
    "Main session re-runs verification" -> "Reviewer dispatched" [label="pass"];
    "Main session re-runs verification" -> "Invoke debug-loop" [label="fail"];
    "Drafter reports status" -> "Answer question, resume same drafter" [label="NEEDS_CONTEXT"];
    "Drafter reports status" -> "Mark task blocked (upsize), return NEEDS_UPSIZE" [label="NEEDS_UPSIZE"];
    "Drafter reports status" -> "Invoke debug-loop" [label="BLOCKED"];
    "Reviewer dispatched" -> "Decision";
    "Decision" -> "Record deviations, mark task done in the dossier" [label="ACCEPT"];
    "Decision" -> "Re-dispatch drafter with notes" [label="CHANGES_REQUESTED (one round)"];
    "Decision" -> "Pause, surface to user" [label="ESCALATE"];
    "Re-dispatch drafter with notes" -> "Reviewer dispatched (final)";
}
```

One drafter, one reviewer, at most one re-review round per task. Caps are load-bearing — they prevent the "reviewer drift" antipattern where each round invents new concerns.

### Drafter

Fresh `general-purpose` agent per task. Never reads the dossier itself — the main session extracts the task (`D get F 'plan.latest.blocks[<task-id>]'`) and injects it. Model `sonnet` by default, `opus` on re-dispatch after `BLOCKED`.

Drafter prompt structure: see `references/subagent-prompts.md`. The prompt carries the spec digest, the brief digest, the task as written in the plan, the task's file scope, a working agreement (`DONE`/`NEEDS_CONTEXT`/`NEEDS_UPSIZE`/`BLOCKED` status protocol, no out-of-scope edits, no writes to the dossier, **report every deviation from the task**, comment discipline — comment only the non-obvious, match surrounding density), and the ticket prefix line when applicable.

**Record the branch SHA before every dispatch** (`git rev-parse HEAD` → `pre_dispatch_sha`). The task's commit range is `<pre_dispatch_sha>..HEAD` — this covers multi-commit drafts and CHANGES_REQUESTED re-dispatch commits, which `<sha>~ <sha>` would miss.

### Independent verification (after `DONE`, before the reviewer)

Drafter self-reports are not trusted. When the drafter reports `DONE`, the main session re-runs the task's `verify.command` from the plan itself and captures the real output. Pass → dispatch the reviewer with that output. Fail → treat as a step failure (see § Failure handling); the drafter's claimed success is noted but irrelevant. The reviewer never sees drafter-self-reported verification output.

### Reviewer

Separate fresh agent per task. Receives the task text, `git log --oneline <pre_dispatch_sha>..HEAD`, `git diff <pre_dispatch_sha>..HEAD` (the task's full commit range, including any re-dispatch commits), and the verification output the **main session** captured by re-running the plan's verification commands. Does **not** receive the spec or brief digests — that would invite relitigating architecture instead of checking the diff against the task definition.

Outputs `ACCEPT`, `CHANGES_REQUESTED` (with line-cited concrete fixes), or `ESCALATE`. Full prompt: `references/subagent-prompts.md`.

**Reviewer model — default `sonnet`. Override to `opus` when the task touches any of:**

- A file whose name contains `auth`, `session`, `token`, `crypto`, or `secret` (case-insensitive).
- Migration files (`migrations/`, `*.sql`, `schema.prisma`, `alembic/versions/`).
- Root config: `package.json`, `tsconfig.json`, `Cargo.toml`, `pyproject.toml`, `go.mod` at repo root.
- A task tagged `review: opus` in the plan.

The override exists because the original "sonnet on cost grounds" rationale dismissed the same Claude-on-Claude bias risk this skill set was built to mitigate. High-stakes paths warrant the deeper reviewer.

### Accept / reject flow

| Reviewer output | Action | Cap |
|---|---|---|
| `ACCEPT` | Record the drafter's deviations (§ Deviations), mark the task `done` with its commit SHA (`D merge F 'execution.tasks[<id>]' '{"status":"done","commit":"<sha>"}'`), advance. | — |
| `CHANGES_REQUESTED` (first time) | Re-dispatch the drafter with the reviewer's notes appended verbatim. Re-run the reviewer **once**. | One re-review round, then escalate. |
| `CHANGES_REQUESTED` (second time) | Pause, surface state to user. | — |
| `ESCALATE` | Pause, surface reviewer reasoning, ask the user whether to fix the task (likely via blueprint) or override. | — |

### Failures during drafting

`NEEDS_CONTEXT` is a **resume, not a re-dispatch**. The drafter ends its turn with `STATUS: NEEDS_CONTEXT` plus `QUESTION` / `DEFAULT` / `IMPACT`. The main session answers the specific `QUESTION` — never dumps the spec — and resumes the **same** drafter via `SendMessage`, so no completed work is redone. Cap: **three round-trips per drafter per task**; a fourth converts to `BLOCKED`. Under an auto grant with no user to ask, answer with the drafter's own `DEFAULT` unless `IMPACT` names a halt condition, and record the exchange as an `auto` decision in the dossier (`phase: execution`, `status: pending`): the question as `title`, the default taken as `decision`, the `IMPACT` in `why`.

A **checkpoint pause is a distinct status, not a `NEEDS_CONTEXT`**, and never counts against that cap — see § Checkpoint policy for the `CHECKPOINT` round-trip.

| Drafter status | Action | Cap |
|---|---|---|
| `NEEDS_CONTEXT` | Answer the `QUESTION` (do not dump the whole spec); resume the same drafter by message. | 3 round-trips per task; a 4th converts to `BLOCKED`. |
| `NEEDS_UPSIZE` | The task cannot be satisfied without a design change the plan does not authorize — not a failure, not missing context. Do not attempt a fix and do not re-dispatch: mark the task `blocked` in the dossier with `note: "upsize requested: <reason>"`, stop advancing, and return `NEEDS_UPSIZE` plus the drafter's one-line reason to the caller. With an orchestrator caller, the orchestrator applies its own upsize policy; with a direct user, surface it the way `ESCALATE` is surfaced above — reasoning shown, user decides. | No retry budget, by design. |
| `BLOCKED` | Invoke `debug-loop` with the failing output, task definition, diff if any, and `caller=execute-plan`. | 2 `debug-loop` invocations per task. |

After any cap is hit: hard pause, surface state, do not auto-retry. The user owns the next call.

Canonical drafter/worker status enum, spelled identically to `references/subagent-prompts.md` and hive's `worker-prompts.md`: `OK | CHECKPOINT | NEEDS_CONTEXT | NEEDS_UPSIZE | BLOCKED`.

## Mode 2: Inline batch

The main session walks the plan top to bottom. For each task:

1. Surface a one-liner: `Task N/M: <name> — <files>`. No "starting", no "now I will". Brevity respects scrollback.
2. Use `TodoWrite` to register the task's steps as in-session todos so the user can see progress.
3. Execute each step. Run the verification commands the task specifies. Capture output.
4. On step success: mark the todo done, advance.
5. On step failure: see § Failure handling.
6. At task end (all steps passed): commit per the task's `commit` (with the ticket prefix when a ticket key is detected), record any deviation (§ Deviations), mark the task `done` in the dossier, and either pause (per checkpoint policy) or continue.

## Checkpoint policy (shared — applies to both modes)

Checkpoints fire at task boundaries in **both** modes: after reviewer `ACCEPT` in Mode 1, after the task's commit in Mode 2. Default `per-task` in interactive mode; `on-failure-only` under an auto grant (see "Autonomy is granted, never inferred"). Set via the mode-selection question or by the user saying so explicitly.

| Policy | Behavior | Applies to |
|---|---|---|
| `per-task` (default) | Pause after each task. Show diff stat + verification result, wait for "go" or "stop". | Both modes |
| `per-N` | Pause after every N tasks. N capped at 5 so the user doesn't lose the plot. | Both modes |
| `on-failure-only` | Don't pause unless a step or verification fails. | Both modes |

**`oversight` picks the policy, when present.** The grant probe itself (§ Autonomy is granted, never inferred) is unchanged — interactive-vs-auto still resolves from those three sources. What's new is one extra read: if `oversight` is present in `.pipeline.json`, use it to pick the checkpoint policy instead of defaulting.

| `oversight` | Mode question | Execution mode | Checkpoint policy |
|---|---|---|---|
| `every step` | asked (today's interactive path) | user's pick, default subagent-per-task | `per-task` |
| `plan check` | skipped | subagent-per-task | `on-failure-only` |
| `auto` | skipped | subagent-per-task | `on-failure-only` |

**Implicit pause** (overrides any policy, either mode, and never waived at any `oversight` level): always pause on test failure, lint failure, or any non-zero exit from a verification command. The user can re-engage and let the skill hand to `debug-loop`.

**`CHECKPOINT` under `oversight=every step`.** When execute-plan itself runs as a sealed worker (an orchestrator caller with `oversight=every step`), a `per-task` checkpoint is surfaced with the canonical `STATUS: CHECKPOINT` plus `TASK:` / `DIFFSTAT:` / `VERIFY:`, resolved by the caller `SendMessage`ing `go` or `stop` back to this same sealed run — not a fresh dispatch. `CHECKPOINT` round-trips never count against the `NEEDS_CONTEXT` cap (see § Failures during drafting); without that carve-out a ten-task plan at `every step` would exhaust a three-round-trip cap at task four.

Over-configurable is a smell. We stop here. The user can interrupt mid-execution and redirect.

## Context loading

Loading the spec, the brief, and the decisions into every subagent prompt costs tokens and pollutes the drafter's attention with material the plan already distilled. The plan is the contract.

**Build digests once at skill init, reuse across tasks:**

1. **Spec digest** (~500 tokens) — from `spec.latest`: the `summary`, each `change` block's title and `contracts`, the `behavior` cases. Strip prose. When a `foundation` exists, take the contracts and data model from `foundation.latest`, including tables, constraints, indexes and invariants, because the spec only points at it. Drafter gets this; reviewer does not.
2. **Brief digest** (~300 tokens) — `brief.constraints`, `brief.conventions` and the `qa` implications only. Drop the rest.
3. **Per-task file context** — read the files the task touches **at task start** (not at init — they may have changed). Include only the line ranges named in the task's `files`.

**`decisions` are not loaded into per-task prompts.** They were already baked into the spec, hence already in the spec digest. They surface in the viewer and in `finish-branch`'s PR body, not here.

**Cache invalidation by content hash (`sha256`), not mtime.** A re-save without content change should not bust the cache; mtime can also be spoofed. Recompute the digests only when `dossier.json`'s `spec`, `foundation` or `brief` content hash changes between task starts (it should not: they are frozen during execution).

## Per-task verification and UI handoff

Every task's `verify.command` runs after its implementation. The plan specifies them — the skill does not invent extras. That's `verify-before-done`'s job at the end.

**One exception: UI-touching tasks.** If the task's diff includes any of:

- `.tsx`, `.jsx`, `.vue`, `.svelte`, `.css`, `.scss`, `.html`
- Files matching a route file pattern (Next.js `app/**/page.*`, Remix `routes/**`)

…then after the task's own verifications pass, invoke `ui-validation` with:

```
caller=execute-plan
surfaces=<routes inferred from this task's diff>
viewports=['mobile', 'desktop']
headless=true
screenshots_dir=<workspace>/screenshots/<task-id>/
WORKSPACE_PATH=<workspace>
```

`ui-validation` adds the screenshots to the dossier's `execution.screens` itself, linked to the spec block the task implements, so they appear in the viewer's Screens tab.

Narrow scope: just the routes this task touched, not the full plan's surface list. The full sweep is `verify-before-done`'s job. The `caller=execute-plan` parameter prevents `ui-validation` from invoking `execute-plan` or `debug-loop` back in a way that re-enters this skill.

If `ui-validation` isn't installed (no `~/.claude/skills/ui-validation/SKILL.md` and no `~/.claude/plugins/cache/**/skills/ui-validation/SKILL.md`), print one line and continue: `If ui-validation were installed, I'd run a per-task browser smoke check on <routes>. Skipping.`

## Failure handling

Thrashing prevention is load-bearing. The cheap thing — re-running the same failing command — is the worst thing.

### Mode 2 (inline) failures

1. **First failure of a step:** retry once **only if the failure is plausibly transient** (network flake, port already in use). Never retry compile errors or assertion failures — those don't fix themselves.
2. **Persistent failure:** invoke `debug-loop` with the failing command, step text, relevant file slices, and `caller=execute-plan`. Mode 2 has stronger context for debugging than Mode 1 because the session has been working in the same code.
3. **`debug-loop` returns "fixed":** re-run the verification. Pass → continue. Fail → second `debug-loop` invocation.
4. **Hard cap: 2 `debug-loop` invocations per task.** After that, stop and ask the user.

### Anti-thrash invariants (both modes)

- Never re-run the exact same command after a non-flake failure without changing something first.
- Never silently mark a failed verification done.
- Never edit the plan to make a verification pass. The plan is frozen; a verification that cannot pass as written is a deviation to record, or a `BLOCKED`.

## Deviations

The plan was written before the code. Once a drafter is in the files, some of it will be wrong: a method that does not exist in the pinned SDK version, a different signature, a line range that moved, a test seam that cannot be mocked the way the plan said. Working around that is expected and correct. **Doing it silently is not** — the plan would then misdescribe what shipped.

So every difference between a task as planned and as built is recorded in `execution.deviations`, at the moment the task completes, by the main session:

- **Mode 1:** the drafter's report carries a `DEVIATIONS:` block (see `references/subagent-prompts.md`). The reviewer sees it alongside the diff. On `ACCEPT`, add each one.
- **Mode 2:** the main session adds them itself before marking the task done.

```bash
D add F execution.deviations @<workspace>/draft-deviation.json
```

| Field | Content |
|---|---|
| `kind` | `api-mismatch` (the call or signature differs from the plan) · `version` (behaviour differs in the version this repo pins) · `scope` (more or less was needed than the task said) · `blocked` (part of the task could not be done) · `other` |
| `planned` / `actual` | One line each, concrete enough to compare. |
| `why` | The fact that forced it: the version, the missing method, the constraint. |
| `impact` | `none`: the contract and behaviour the spec describes are unchanged. `follow-up`: something is owed later (`followUp` says what). `spec-change`: what shipped differs from what the spec says. |

`follow-up` and `spec-change` deviations land in the human's review queue in the viewer. A `spec-change` is still only recorded here: the spec and plan are not edited. If a task cannot be built without a design change the plan does not authorize, that is `NEEDS_UPSIZE`, not a deviation.

Small is not exempt. "Used `paginate()` because `listAll()` does not exist in 3.2" is exactly the entry a reader wants six weeks later. What is *not* a deviation: choices the plan left open (it gives intent and a contract, not bodies), and stripped comments.

## Progress & resume

`TodoWrite` is the in-session UI; it's ephemeral and dies with the session. The durable record is the dossier's `execution` section — the same thing the human sees in the viewer's Execution tab.

```bash
D merge F 'execution.tasks[<task-id>]' '{"status":"in-progress"}'            # at dispatch
D merge F 'execution.tasks[<task-id>]' '{"status":"done","commit":"<sha>"}'  # on accept
D merge F 'execution.tasks[<task-id>]' '{"status":"blocked","note":"<why>"}' # on a hard stop
```

Statuses: `pending` (also the meaning of "not listed yet"), `in-progress`, `done` (needs `commit`), `blocked` and `skipped` (each needs a `note`). Every write is validated and atomic; a write the tool refuses prints the reason.

A `review`, `eyes` or `live` gate stop, and any hard pause, also sets `D set F meta.status needs-you`; set it back to `executing` when the run continues.

### Resume

On skill start, if the dossier already has `execution`:

1. `D status F` gives the plan revision, tasks done, the next task, and blocked tasks.
2. Verify each `done` task's commit is still in git history. If a commit was rebased away, mark that task `blocked` with a note and ask the user.
3. Tell the user: `Resuming plan v<N> at task <id> (K of M done). Continue or restart?`

Default to resume. Git history is the ground truth — the dossier is the record of it, not a substitute. A task left `in-progress` by a crashed run is re-dispatched from its start.

If `execution.planRev` is not the newest plan revision, the plan was revised after execution began, which the tool prevents; treat it as corruption and stop.

### Ad-hoc fallback

`execute-plan` needs a dossier. With no blueprint workspace there is no plan to execute — say so and offer `blueprint`.

## Isolated-work suggestion

Once per invocation, before mode selection, on risky plans only — **and only if the pre-flight `inside_worktree` check returned false**. If we're already in a worktree, skip this section entirely.

Risky signals (any one triggers the suggestion) — representative examples: > 10 files, root config touched (`package.json`, `go.mod`, etc.), migration files present. The `isolated-work` skill owns the full signal table — see its "When to trigger" section. If `isolated-work` isn't installed, use the representative examples above as the heuristic.

Prompt:

> This plan touches `<N>` files including `<signal>`. Consider running this in a git worktree so the branch can be thrown away cleanly if it goes sideways. The `isolated-work` skill can set one up. Want me to invoke it now? (yes / no / show-me-the-command)

User accepts → invoke `isolated-work` with `caller=execute-plan` and `WORKSPACE_PATH=<workspace>`; it sets up the worktree and re-invokes `execute-plan` inside it. User declines → proceed.

If `isolated-work` isn't installed, print the heuristic match plus the manual command (`git worktree add ../<slug> -b <branch>`) and continue.

## End-of-plan handoff

When every task in the plan is `done` (or `skipped` with a note) in the dossier:

1. `D set F execution.finished <YYYY-MM-DD>`. Leave `meta.status` at `executing`; the run's owner (hive, or the user after verify) decides when it is `done`.
2. Print a summary block:

   ```
   execute-plan — <slug> complete
   ─────────────────────────────────────
   Mode:     subagent-per-task
   Tasks:    8/8 done
   Commits:  <abc1234..def5678>
   UI smoke: 3 routes checked, all green
   Deviations: 2 (1 needs a follow-up)
   Decided for you: 1 pending

   Next: verify-before-done
   ```

3. **Pre-handoff state check.** Required state before invoking `verify-before-done`:
   - Working tree clean (no uncommitted changes).
   - All task commits land on the current branch.
   - Every plan task is `done` or `skipped` in `execution.tasks`.
   - `D validate F` passes.

   If any are not satisfied, do not invoke. Surface the gap and ask the user.

4. **Propose knowledge-capture entries for blocked or over-budget tasks.** For each task whose final status was `BLOCKED` during execution OR which exceeded its time budget, invoke `knowledge-capture` (if installed) with `caller=execute-plan`, `kind=gotcha`, and a `proposed` block derived from the task's blocker notes. `source.files` from `git diff --name-only` over the task's commit range; `source.commit` from the task's terminal SHA; `source.session_marker = "execute-plan-task-<N>"`. `knowledge-capture` batches in interactive mode (one prompt now) or, in auto mode, records each proposal as a pending `auto` decision in the dossier. If the skill isn't installed, print "if `knowledge-capture` were installed I'd propose saving these gotchas for next time" and continue.

5. Invoke `verify-before-done` with `caller=execute-plan` and `WORKSPACE_PATH`. It records its checks in `execution.verification`.

6. **Standalone (no orchestrator caller):** `D build F --open` so the user sees the Execution tab — deviations first — and say how many deviations and pending decisions are waiting for them. Under `caller=hive`, hive opens it at the end of the run instead.

If `verify-before-done` isn't installed, print:

> Plan executed. The `verify-before-done` skill would run final checks (lint, typecheck, full test suite, UI surface sweep). Run them by hand before finishing.

## Anti-patterns

- **One session per workspace, period.** Two sessions writing one dossier's `execution` will lose updates; for parallel work, use `isolated-work` with a separate worktree and workspace.
- **Don't read the dossier inside drafter subagents.** The main session extracts and injects the task; the full plan is noise for a single-task drafter.
- **Don't let a drafter write to the dossier.** Drafters report; the main session records. One writer keeps the record consistent.
- **Don't load spec/brief/decisions into every drafter prompt.** Build the digests once at init and reuse them.
- **Don't write anything back into the plan.** It is frozen once execution starts; status goes in `execution.tasks`, differences go in `execution.deviations`.
- **Don't swallow a deviation because it was small or obviously right.** If the code differs from what the task said, record it with the reason. That log is the only place the difference is explained.
- **Don't auto-promote past a reviewer-requested change.** One re-review round, then escalate.
- **Don't run the full `ui-validation` surface list per task.** Per-task UI is a smoke check on the touched routes; the full sweep belongs to `verify-before-done`.
- **Don't retry the same failing command in a loop.** Change something or hand to `debug-loop`.
- **Don't skip the freshness check because the plan "feels recent".** A plan written against a shifted codebase is worse than no plan.
- **Don't pick inline batch as the default for non-trivial plans.** Subagent-per-task is the default; inline is the escape hatch for tight 1-3 task plans or main-thread reasoning visibility.
- **Don't invent verification commands the plan didn't specify.** Extras belong in `verify-before-done`.
- **Don't trust drafter-reported verification output.** The main session re-runs the plan's verification commands after `DONE`; the reviewer only sees the re-run output.
- **Don't paste a plan's comment blocks into the repo.** Comment discipline outranks verbatim fidelity in both modes; the plan's rationale stays in the plan.
- **Don't treat `BLOCKED` as a retry signal.** Fix the context, fix the plan, or escalate — don't loop.

## Composition

- **Callers:** `blueprint` Phase 7 (execute-now / subagent-driven); `isolated-work` after worktree setup (passes `WORKSPACE_PATH=` verbatim); `hive` (sealed worker); direct user invocation ("execute the plan", "implement the plan", "run the plan").
- **Calls** — all pass `caller=execute-plan`:
  - `debug-loop` on failure. Cap: 2 per task.
  - `ui-validation` after any task touching frontend files (narrow per-task scope).
  - `knowledge-capture` at end-of-plan for any task that finished `BLOCKED` or over-budget.
  - `verify-before-done` once at end of plan.
  - `isolated-work` optionally, before execution, when risky signals fire and the worktree-guard returned false.
- **Sibling-installed check:** canonical two-path probe (`~/.claude/skills/<name>/SKILL.md` OR `~/.claude/plugins/cache/**/skills/<name>/SKILL.md`). Missing → one-line graceful-degradation note, continue.
- **Reads:** `<workspace>/dossier.json` — `plan.latest`, `spec.latest`, `foundation.latest`, `brief` (all read-only), `execution` (resume), and git history (`git log <baseSha>..HEAD`, `git diff <pre_dispatch_sha>..HEAD`, etc.).
- **Writes:** the dossier's `execution` section (task status, deviations), `auto` decisions with `phase: execution`, and `meta.status` / `meta.branch` — always through the dossier tool; commits to the current branch (via subagents in Mode 1, directly in Mode 2). Screenshots under `<workspace>/screenshots/<task-id>/` and their `execution.screens` entries are written **only via `ui-validation`**.

