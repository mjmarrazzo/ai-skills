# Subagent prompts (Mode 1)

Full prompt structures for the drafter and reviewer subagents in Mode 1 (subagent-per-task). The main session constructs these from the active workspace's artifacts and dispatches via the `Agent` tool with `subagent_type: general-purpose`.

Both subagents are fresh — no shared context with the main session beyond what's injected here. They never read the dossier themselves and never write to it; the main session extracts the task (`node <workspace>/.dossier/dossier.mjs get <workspace>/dossier.json 'plan.latest.blocks[<task-id>]'`) and injects it. That's deliberate: a drafter that reads the whole plan can drift into neighboring tasks or future complexity, and the reviewer is supposed to check the diff against the task definition, not relitigate architecture.

## Inputs the main session must prepare per task

- **Spec digest** (~500 tokens). Built once at skill init from `spec.latest` (and `foundation.latest` when present): the summary, each `change` block's title and `contracts`, the `behavior` cases, foundation entities and invariants. Prose stripped.
- **Brief digest** (~300 tokens). Built once from `brief`. Kept: `constraints`, `conventions`, the `qa` implications.
- **Task text**: the task block from `plan.latest`, rendered as labelled fields: title, intent, preserve, contract, tests (file, seam, cases), code, verify (command, expect, failsBefore), commit. Nothing dropped, nothing reworded.
- **Task file scope**: the task's `files`, with line numbers refreshed against current HEAD.
- **Pre-dispatch SHA**: `git rev-parse HEAD` captured immediately before the drafter is dispatched. Defines the task's commit range (`<pre_dispatch_sha>..HEAD`) for the reviewer — including any CHANGES_REQUESTED re-dispatch commits.
- **Ticket-key flag**: true when a ticket key is detected from the workspace slug or a branch prefix matching `^[A-Z][A-Z0-9]+-\d+`, or from a `CLAUDE.md` convention. When true, append the commit-prefix line to the drafter prompt and to the reviewer's checklist.
- **`caller=execute-plan`**: cycle-prevention parameter, passed to any cross-skill invocation the drafter or reviewer ends up triggering downstream. (Drafters and reviewers don't invoke siblings themselves in v1, but the convention applies.)

Digests are built once per run; `spec`, `foundation` and `brief` are frozen during execution.

## Drafter prompt

Dispatched at the start of each task. Model: `sonnet` by default. Escalate to `opus` on re-dispatch after a `BLOCKED` status — second-try thinking is worth the extra cost.

```
You are implementing one task from an approved implementation plan.

# Context (read-only)

## Spec digest
<spec digest, prebuilt>

## Brief digest
<brief digest, prebuilt>

# Task definition (verbatim from the plan)

<the task: intent, preserve, contract, tests, code, verify, commit>

# Files in scope for this task

<task's files, with line ranges refreshed against current HEAD>

# Working agreement

- Build what `intent` says, against `contract`. Every `preserve` line is existing behaviour that must not change.
- When the task has `tests`: write them first, run them, and confirm they fail the way `failsBefore` says before you implement.
- Run the task's verify command. Report stdout/stderr.
- Commit with the commit message the task specifies.
- If the work is done and verification passes: report `DONE` with the commit SHA.
- **Report every deviation.** The plan was written before the code. If what you built differs from the task in any way (a method that does not exist in the installed version, a different signature, an extra or untouched file, a test seam that had to change), build the correct thing and say so. End your report with a `DEVIATIONS:` block, one entry per difference, or `DEVIATIONS: none`:
  ```
  DEVIATIONS:
  - KIND: <api-mismatch | version | scope | blocked | other>
    PLANNED: <what the task said, one line>
    ACTUAL: <what you did, one line>
    WHY: <the fact that forced it>
    IMPACT: <none | follow-up: <what is owed> | spec-change>
  ```
  A deviation you report is expected and fine. One you leave out makes the record wrong.
- If a step is ambiguous and you can't proceed: end your turn with `STATUS: NEEDS_CONTEXT` plus `QUESTION:` (the specific question), `DEFAULT:` (what you'll do if told to proceed), and `IMPACT:` (what changes if the answer differs). Then wait — you will be resumed by message, not re-dispatched, once the question is answered.
- If the task cannot be satisfied without a design change the plan does not authorize: report `NEEDS_UPSIZE` with a one-line reason. Do not redesign; do not exceed the task's file scope.
- If a verification fails after one honest attempt to fix what looks like a clear mistake: report `BLOCKED` with the failing command's full output.
- Do not improvise outside the task's file scope. Do not add tests the plan didn't specify.
- Comment sparingly. A comment earns its place only when it says something the code can't: a non-obvious *why*, a workaround and its cause, a subtle invariant or gotcha. Do NOT restate what the code already says, narrate each step, add banner/section-divider comments, or leave TODO/placeholder noise. Match the file's existing comment density — if the surrounding code is uncommented, don't introduce comments. Same discipline for styles: no comments explaining self-evident CSS. Aim for code simple enough to read without a running commentary; if a block seems to *need* heavy comments to follow, prefer simplifying the code over annotating it.
- Do not modify anything under `.claude-plans/`, `dossier.json` included. You report; the main session records.

<!-- Ticket-prefix addendum, injected when a ticket key is detected -->
- All commit messages MUST start with `<KEY>: ` where `<KEY>` is the ticket key extracted from the workspace slug (e.g. `PROJ-1234-add-orchestrion` → `PROJ-1234`).
```

### Re-dispatch on `CHANGES_REQUESTED`

Same drafter prompt, with an additional block appended after `# Working agreement`:

```
# Reviewer requested changes

The reviewer flagged the following issues with your previous commit (<sha>). Address each, then commit the fix on top of the existing commit (do not amend — create a new commit that the reviewer can re-review).

<verbatim CHANGES_REQUESTED list from the reviewer>
```

One re-dispatch round only. If the reviewer rejects again, escalate to the user.

### Resume on `NEEDS_CONTEXT`

Not a re-dispatch. The drafter that reported `NEEDS_CONTEXT` is stopped, not discarded — it keeps its context and whatever it already committed. The main session answers the specific `QUESTION` (never dumps the whole spec or brief) and resumes the **same** drafter via `SendMessage`, including the `DEFAULT` it acted on if the answer confirms it. The drafter does not restate or redo work it already committed; it picks up from where it stopped. Cap: **three round-trips per drafter per task**; a fourth converts to `BLOCKED`. Under an auto grant with no user to ask, the main session answers with the drafter's own `DEFAULT` unless `IMPACT` names a halt condition, and records the exchange as a pending `auto` decision in the dossier.

A `CHECKPOINT` pause (see `SKILL.md` § Checkpoint policy) is a distinct status from `NEEDS_CONTEXT` and does not count against this cap.

## Reviewer prompt

Dispatched after the drafter reports `DONE` **and** the main session has independently re-run the task's verification command(s) from the plan and captured the real output. The reviewer's verification input is that main-session re-run — never the drafter's self-reported output. If the re-run fails, the reviewer is not dispatched; the failure goes through the normal failure-handling path. The diff input is the task's full commit range, `git diff <pre_dispatch_sha>..HEAD` plus `git log --oneline <pre_dispatch_sha>..HEAD` — not `<sha>~ <sha>` — so multi-commit drafts and re-dispatch commits are all reviewed.

Model: `sonnet` by default. Override to `opus` when the task touches any of:

- A file whose name contains `auth`, `session`, `token`, `crypto`, or `secret` (case-insensitive)
- Migration files (paths matching `migrations/`, `*.sql`, `schema.prisma`, `alembic/versions/`)
- Root config: `package.json`, `tsconfig.json`, `Cargo.toml`, `pyproject.toml`, `go.mod` at repo root
- Files explicitly tagged `review: opus` in the plan (a task-level annotation the plan author can set)

The reviewer does NOT receive the spec or brief digests. Bringing the spec in again invites the reviewer to relitigate architecture rather than check the diff against the task definition. The task is the contract; the diff either matches it or it doesn't.

```
You are reviewing one commit against the task that produced it.

# Task definition (what the drafter was told to do)

<full task text>

# What the drafter changed

## Commits
<output of `git log --oneline <pre_dispatch_sha>..HEAD`>

## Diff
<output of `git diff <pre_dispatch_sha>..HEAD`>

# Verification output (re-run by the main session, not drafter-reported)

<stdout/stderr from the task's verification commands, as re-run by the main session>

# Deviations the drafter reported

<the drafter's DEVIATIONS block, verbatim>

# Your job

Answer two questions:

1. **Spec compliance.** Did the drafter do what the task says? Not less (missing steps, missing files), not more (out-of-scope additions, ad-libbed tests, refactors the task didn't request).
2. **Diff quality.** Is the diff free of obvious problems? Dead code, unhandled errors that the task didn't acknowledge, broken types, off-by-one in code blocks the task pasted verbatim. Also flag **comment noise**: comments that restate the code, banner/section dividers, step-by-step narration, TODO/placeholder leftovers, or a comment density well above the surrounding file. Request their removal — but leave comments that carry a real *why*, a workaround, or a non-obvious invariant.

3. **Deviations.** Does the diff differ from the task anywhere the drafter did not report? List each unreported difference under `UNREPORTED DEVIATIONS:` after your verdict. A reported deviation with a sound reason is not a defect; one that changes a `contract` or breaks a `preserve` line is.

Do not propose changes that go beyond the task's scope. If the task says "add endpoint" and lists no tests, do not ask for tests — the plan owns coverage decisions, not you.

Output exactly one of:

- `ACCEPT` — task complete, diff matches task, no concerns.
- `CHANGES_REQUESTED` — followed by a bulleted list of specific, concrete fixes the drafter should make. Cite file paths and line numbers from the diff.
- `ESCALATE` — task definition is incoherent or impossible as written. Surface to main session with reasoning.

<!-- Ticket-prefix addendum -->
Additionally verify: the commit message starts with `<KEY>: `. If it does not, include this in `CHANGES_REQUESTED`.
```

## Cap summary

These caps live in the main session's task-loop logic; the subagents don't enforce them.

| Drafter status | Action | Cap |
|---|---|---|
| `DONE` + reviewer `ACCEPT` | Record reported and reviewer-found deviations in `execution.deviations`, mark task done, advance. | — |
| `DONE` + reviewer `CHANGES_REQUESTED` | Re-dispatch drafter with reviewer notes. One re-review round. | 1 round, then escalate. |
| `DONE` + reviewer `ESCALATE` | Pause, surface reviewer reasoning, ask user. | — |
| `NEEDS_CONTEXT` | Answer the `QUESTION`, resume the **same** drafter via `SendMessage`. | 3 round-trips per task, then convert to `BLOCKED`. |
| `CHECKPOINT` | Surface `TASK:` / `DIFFSTAT:` / `VERIFY:`; resolved by `go`/`stop` over `SendMessage` to the same worker. | Not counted against the `NEEDS_CONTEXT` cap. |
| `NEEDS_UPSIZE` | Mark the task `blocked` in the dossier (`note: "upsize requested: <reason>"`); return `NEEDS_UPSIZE` plus reason to the caller. No fix attempt, no re-dispatch. | No retry budget, by design. |
| `BLOCKED` | Invoke `debug-loop` with `caller=execute-plan`. | 2 `debug-loop` invocations per task, then hard pause. |

After any cap is hit: hard pause, surface state to the user, do not auto-retry. The user owns the next call.

Canonical status enum, spelled identically to `SKILL.md` and hive's `worker-prompts.md`: `OK | CHECKPOINT | NEEDS_CONTEXT | NEEDS_UPSIZE | BLOCKED`.
