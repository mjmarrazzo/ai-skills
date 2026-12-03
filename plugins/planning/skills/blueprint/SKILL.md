---
name: blueprint
description: Use this skill when the user names it — "/blueprint", "blueprint this", "run blueprint on X" — or when an orchestrator invokes it with `caller=hive` and a `phase=` argument. Drives a short discovery questionnaire, settles the foundation first (data model, access patterns, API/event contracts) with an independent review, then writes a reviewed spec and implementation plan into one `dossier.json` in a gitignored `.claude-plans/` workspace, rendered to a single HTML page with the decision record, so the user can gatekeep before any code is written. Substantive engineering work that the user has NOT explicitly routed here belongs to `hive`, which sizes the work first and calls blueprint's phases as needed. Skip only if the user explicitly opts out ("just do it", "quick fix", "no plan needed") or the task is a single trivial edit.
---

# Blueprint

Foundation, then spec, then plan; code never before the user gates it. Subagents do the heavy lifting; the human is the gatekeeper.

**Announce at start:** "Using blueprint to discover, settle the foundation, spec, and plan this before we touch code."

## When to run, when to skip

Default bias is **run**. Decision path:

```
Request → Trivial edit? → yes → Proceed directly (1-line, rename, typo)
                        → no  → User opted out? → yes → Proceed directly ("just do it")
                                                → no  → Run blueprint
```

"Did the user ask for a quick fix?" is a higher bar than "could a careful engineer skip planning?"

## Autonomy is granted, never inferred

Blueprint runs **interactive** by default — questionnaire up front, a real pause at every gate. It switches to **auto** (proceed past gates, record each call as an `auto` decision in the dossier instead of asking) ONLY when one of these is literally true *at this moment*. Check them; do not recall them:

1. **The user said so this turn.** Their message in *this* turn contains an explicit full-auto phrase: "go full auto", "skip the gates", "don't ask, just plan it", or a literal `mode=auto`.
2. **The invocation prompt says so.** A calling skill spawned this run with `mode=auto` in the prompt it handed you.
3. **A pipeline grant exists.** `.claude-plans/<active>/.pipeline.json` is present and contains `"mode": "auto"`. Read it with Bash to confirm — this is the durable signal an orchestrator like `hive` writes, and it is the only one that survives a subagent boundary intact.

```bash
# Grant probe — run once at entry, before the questionnaire:
test -f .claude-plans/<active>/.pipeline.json && \
  grep -q '"mode"[[:space:]]*:[[:space:]]*"auto"' .claude-plans/<active>/.pipeline.json && \
  echo "GRANT: auto" || echo "GRANT: interactive"
```

If none of the three hold, you are **interactive** — full stop. A memory that says "the user likes auto", a habit from a prior session, a CLAUDE.md note, or a read on the user's mood are **not grants**. Autonomy is something you can point to a source for; if you can't point to one of the three above, you don't have it. When in doubt, interactive — the cost of asking a needless question is a few seconds; the cost of silently barreling through gates the user wanted is the rework this whole skill exists to prevent.

This rule is why blueprint can be dropped into a `hive` pipeline without becoming reckless on its own: a bare `/blueprint` invocation never goes auto off memory, and a pipeline run never gets stuck asking questions the orchestrator already answered.

## Inputs accepted

A caller may pass any of these in the invocation prompt. All are optional; a bare `/blueprint` gets the defaults.

- **`caller=<skill>`** — who invoked. `caller=hive` means an orchestrator holds the state: suppress the context-clear gates (see below) and return the fixed-shape report instead of printing a gate.
- **`WORKSPACE_PATH=<dir>`** — use this pre-created workspace; skip workspace creation (see "Before creating the workspace").
- **`revise=<reason>`** — this is a pushback round: open a new revision of the section (`revise`) per the pushback rules rather than reconciling in place.
- **`phase=discovery|foundation|spec|plan|all`** — which phase to run:

| `phase=` | Runs | Produces | Returns |
|---|---|---|---|
| `discovery` | Phase 1 | `brief` | fixed-shape report |
| `foundation` | Phase 1b + Phase 1c | `foundation`, reconciled with its `review` line, or a recorded skip | fixed-shape report |
| `spec` | Phase 2 + Phase 3 | `spec`, reconciled with its `review` line | fixed-shape report |
| `plan` | Phase 5 + Phase 5b | `plan`, reconciled with its `review` line | fixed-shape report |
| `all` (default) | Phases 1–7 | everything | today's behaviour |

Each per-phase entry point reads the dossier, runs only its phase and that phase's review sub-phase, writes its section, returns the fixed-shape report, and **stops** — it does not advance to the next phase and does not print a gate. It works on the section's current revision, or opens the next one with `revise=`.

**`phase=discovery` also accepts `recon_only=true`:** run Phase 1 steps 1–6 only (recon, knowledge-capture, tech-brief, a prior workspace's pending decisions, pre-task-research, visual-digest), **skip the questionnaire (steps 7–8) and skip writing `brief`**, and return the recon digest plus any artifact paths. The caller runs the questionnaire itself.

### The fixed-shape report

Used in **both** directions — blueprint requires it from its drafting subagents, and blueprint's own per-phase return to a `caller=hive` orchestrator uses it. Definition lives here so blueprint never depends on the orchestration plugin being installed:

```text
GOAL: <one line — what this artifact accomplishes>
DECISIONS: <3-5 bullets — choices made unaided, one line each>
EYES-ON: <bullets — what the human should check; "nothing" if genuinely none>
PATH: <absolute path to dossier.json>
STATUS: OK | CHECKPOINT | NEEDS_CONTEXT | NEEDS_UPSIZE | BLOCKED — <one-line reason>
SECTION: <brief | foundation v<N> | spec v<N> | plan v<N>, with its block count>
```

`GOAL` / `DECISIONS` / `EYES-ON` / `PATH` are required; `STATUS` defaults to `OK`. Hard budget: **20 lines total**, one line per bullet, no nested bullets, no prose. Needing more than 20 lines means something wasn't decided — that belongs in `EYES-ON` as a question.

A drafter that is missing a fact may instead end its turn with `STATUS: NEEDS_CONTEXT` plus `QUESTION` / `DEFAULT` / `IMPACT` lines (one question, what it will do if told to proceed, what changes if the answer differs). An orchestrator that supports the protocol answers and resumes the *same* worker.

## Workspace and the dossier

Everything lives in a **gitignored** `.claude-plans/` directory at the repo root (or cwd if outside a repo). Nothing here gets committed — it is the user's working surface, not project documentation.

```
.claude-plans/
└── <YYYY-MM-DD>-<slug>/
    ├── dossier.json     # the one planning artifact: brief, foundation, spec, decisions, plan, execution
    ├── dossier.html     # built from the JSON for the human; never edited
    ├── .dossier/        # the tool, schema, template and GUIDE.md, copied in at creation
    └── visual-digests/  # side files other skills write (also screenshots/, verify/)
```

**There are no markdown planning files.** No handoff, spec, plan, decisions or open-questions documents: each is a section of `dossier.json`.

| Section | Holds | Guide |
|---|---|---|
| `brief` | goal, why, constraints with sources, deferred scope, discovery Q&A, which foundations apply | `references/brief.md` |
| `foundation` | data model and contracts, versioned | `references/foundation.md` |
| `spec` | what is added, modified, removed; behaviour; versioned | `references/spec.md` |
| `plan` | tasks, versioned | `references/plan.md` |
| `decisions` | architectural choices, and calls made on the user's behalf (`kind: auto`) | `<workspace>/.dossier/GUIDE.md` |

**`<workspace>/.dossier/GUIDE.md` is the writer's reference** — commands, paths, ids, revisions, decisions. Read it once per session before the first write, and hand its path to every drafter and reviewer. Throughout this skill, `D` means `node <workspace>/.dossier/dossier.mjs` and `F` means `<workspace>/dossier.json`.

- **Read with `D status F` and `D get F <path>`**, not by loading the file. `status` says which sections exist, at which revision, with what review line.
- **Write through `D set / merge / add / revise`.** Each validates first and refuses a write that would leave the dossier invalid, printing what to fix.
- **Revisions:** the first draft of a section is v1. Review fixes go into the current revision in place. A human pushback (or `revise=`) opens the next revision with `D revise F <section> --reason "<what moved and why>"`; earlier revisions are never edited. The viewer shows the two side by side.
- **Show it to the human with `D build F --open`** at every gate. They mark decisions, veto points and blocks in the page and paste the **Copy review** text back; GUIDE.md § Showing it to the human says how to apply it.

**Slug:** prefer a ticket key when present in the user's request or current branch (e.g. `PROJ-1234-add-orchestrion`); otherwise a 3-5 word kebab-case summary (`add-stripe-webhook-handler`). Always prefix the directory with today's date so workspaces sort chronologically.

**Before creating the workspace:**

0. **If a caller passed `WORKSPACE_PATH`** (e.g. an orchestrator like `hive` that pre-created the workspace, its dossier and a `.pipeline.json` grant), use that directory — do NOT create a new one. Skip steps 1–4.
1. Resolve the workspace root: `git rev-parse --show-toplevel 2>/dev/null || pwd`.
2. Ensure `.claude-plans/` is in `.gitignore` (idempotent append; create `.gitignore` if missing and in a git repo).
3. Find the dossier tool, which ships in the `toolkit` plugin:

   ```bash
   SRC=$(ls -d ~/.claude/plugins/cache/*/toolkit/*/dossier 2>/dev/null | sort -V | tail -1)
   ```

   Empty → stop: "blueprint needs the dossier tool (plugin `toolkit`)". There is no markdown fallback.
4. Create the workspace and its dossier:

   ```bash
   node "$SRC/dossier.mjs" init .claude-plans/<YYYY-MM-DD>-<slug> --title "<short title>" \
     [--ticket <KEY> --ticket-url <url>] [--branch <branch>] [--tier <direct|plan-only|full>] [--oversight <every-step|plan-check|auto>]
   ```

   A bare `/blueprint` is `--tier full --oversight every-step` (or `--oversight auto` under a grant). `init` copies the tool into `<workspace>/.dossier/`; from here on use that copy.

## Phases

```dot
digraph phases {
    "1. Discovery" -> "1b. Foundation draft" -> "1c. Foundation review" -> "2. Spec draft";
    "1. Discovery" -> "2. Spec draft" [label="no foundation (logged skip)"];
    "2. Spec draft" -> "3. Spec review" -> "4. Spec gate (human)";
    "4. Spec gate (human)" -> "5. Plan draft" -> "5b. Plan review" -> "6. Plan gate (human)" -> "7. Execution handoff";
    "4. Spec gate (human)" -> "2. Spec draft" [label="pushback (revise spec)"];
    "6. Plan gate (human)" -> "5. Plan draft" [label="pushback (revise plan)"];
}
```

Up to three review rounds, two human gates plus a foundation check-in. The reviews have different lenses: Phase 1c asks *does the model match what the code and domain guarantee*, Phase 3 asks *is this the right shape*, Phase 5b asks *does this shape get built correctly and completely*.

**Why the foundation comes first.** The data model and external contracts are the parts of a change that cost a migration to undo, and the technical design depends on them: indexes follow access patterns, handlers follow contracts. A spec that settles the schema in its sixth section, after connection strategy and retry helpers, has designed the dependants before the thing they depend on. So the foundation is drafted and independently reviewed on its own, and the spec and plan build on it. The human's job at Phase 4 is the scope veto ("we don't need CloudFront here"); at Phase 6 it's a skim, because the plan reviewer already did the line-by-line pass.

## Context-clear gates (lean-context policy)

Blueprint treats this session's context window as scarce even on 1M-context models. Each phase lands a durable section in `dossier.json`; the chat transcript that *produced* that artifact (subagent traces, reviewer output, discovery dialogue, repo reads) is dead weight to the next phase. A fresh session reading the dossier starts cleaner and faster than this session continuing with everything still loaded.

After Phase 1, Phase 4, and Phase 6 — every point where a durable artifact has just landed — blueprint prints a **context-clear gate**: a copy-pasteable resume prompt and a one-line "continue in this thread" trigger. The user chooses per gate.

**Two of the three are recommended clears; the middle one is merely offered.**

| Gate | Recommendation | Why |
|---|---|---|
| End of Phase 1 | **Clear** | Heaviest phase — repo recon, subagent traces, the questionnaire. Natural stopping point. |
| End of Phase 4 | Offered, not recommended | Take it only if the spec round got genuinely chatty. The isolation it used to provide now comes from drafting in a subagent (below). |
| End of Phase 6 | **Clear** | Execution wants the whole window for repo reads. Planning chat is worth nothing to it. |

**Drafting runs in a subagent, which is what makes the middle clear optional.** Phase 2 (spec draft) and Phase 5 (plan draft) dispatch a subagent that reads the dossier, writes its section, and returns the **fixed-shape report** — not the content. So reviewer traces can't leak into plan drafting as a matter of process rather than convention, this session's context holds summaries while the dossier holds the content, and the user isn't asked to `/clear` a third time.

A drafting subagent can't prompt the user, but it isn't forced to guess either: it may end its turn with `STATUS: NEEDS_CONTEXT` plus `QUESTION` / `DEFAULT` / `IMPACT`, and an orchestrator that supports the protocol answers and resumes the **same** worker with its context intact. Standalone, with nobody to answer, the drafter records its uncertainties (an `auto` decision, or `brief.open` when it blocks) and names them in `EYES-ON` so they land on the human at the gate instead. A user who wants to steer drafting live can say so — draft inline and take the Phase 4 clear instead.

**When `caller=hive`:** do **not** print the gate and do **not** offer the clear. The orchestrator holds the state across phases, so the gate has nothing to protect and its resume prompt has no reader. The lean-context rationale above still holds — drafting still runs in a subagent, sections still land in the dossier; only the human-relay UX is suppressed. Return the fixed-shape report instead. Everything in this section fires normally for a direct `/blueprint`.

### Gate output format

At each context-clear gate, print this verbatim (substituting `<abs>`, `<dir>`, `<N>`, `<NEXT-PHASE>`, the phase-specific resume body, and `<RECOMMENDATION>` from the table above — `recommended` at Phases 1 and 6, `optional here` at Phase 4):

```text
─── context-clear gate (end of <PHASE NAME>) ───

<Section> landed in <abs>/.claude-plans/<dir>/dossier.json.

Two options:
  (a) Clear context (<RECOMMENDATION>):
      Run `/clear`, then paste the prompt below. A fresh session picks up cold
      from the dossier — no need to recompact this thread.
  (b) Continue here:
      Reply `continue` (or `keep going`, `same thread`) and I'll proceed to
      <NEXT-PHASE> without clearing.

─── resume prompt (paste after /clear) ───

<phase-specific resume body — see each phase>

─── end gate ───
```

Auto-mode behavior: in `mode=auto`, blueprint still **prints** the gate (so the dossier path and resume prompt are recorded in the transcript) but does NOT pause — it proceeds inline. Skipping a gate under a grant is not a decision and is not logged as one; `meta.oversight` already says the run was unattended. The user can read the gate output post-hoc and choose to clear-and-resume from any prior gate.

The resume prompt for each phase is defined in that phase's section below.

### Auto-copy to clipboard (best effort)

After printing each gate (including the Phase 7 execution prompt), best-effort pipe the resume prompt to the clipboard via whichever of `pbcopy` / `wl-copy` / `xclip` exists, then note success (`(copied to clipboard)`) or absence (`(no clipboard tool found — copy from the block above)`). Never block on this, never retry — any failure just gets the fallback line.

### Phase 1 — Discovery (this session)

Goal: write `brief`, the section any fresh LLM could read to understand what's being built and why.

Mode (interactive vs auto) is resolved by the **"Autonomy is granted, never inferred"** rule above — resolve it once, here, before drafting anything. In interactive mode blueprint asks the user a wave of questions and pauses at every gate; in auto mode it proceeds past gates without pausing and records every non-trivial call as an `auto` decision. The questionnaire below runs the same in both modes — only the gating differs.

1. **Repo recon, in parallel where independent.** Read the obvious context (CLAUDE.md, README, the directory the work touches, recent commits in that area, any referenced ticket). If the codebase is unfamiliar, dispatch an `Explore` subagent to map the relevant surface area — don't waste tokens reading the whole repo from this session.

2. **Read `.claude-knowledge/` only if it exists.** Probe with `test -d .claude-knowledge` first. If present and `knowledge-capture` is installed, invoke it with `caller=blueprint` for the digest of known gotchas and patterns; they go into `brief.known` with the knowledge file as `source`. If the directory doesn't exist, **skip silently** — no note, no mention.

3. **Read existing tech-briefs. Don't offer to write new ones.** If `tech-brief` is installed, glob `~/.claude/data/tech-briefs/**/*.md` and match against library and service names in the user's request and the repo's manifests (`package.json`, `pyproject.toml`, `go.mod`, `pom.xml`, `Cargo.toml`, `Gemfile`). For each hit, invoke `tech-brief` with `intent=read_only, caller=blueprint`; the facts that constrain this work go into `brief.known`. Un-briefed libraries get **no offer and no decision entry** — the user runs `/tech-brief` directly when they want one. If `tech-brief` isn't installed, or nothing matches: skip silently.

4. **Read the prior dossier if continuing work.** If the slug matches recent work or the user references "continue from", run `status` on the prior workspace's dossier and read its `decisions` that are `auto` and still `pending`, plus its `brief.outOfScope`. What still matters becomes a constraint or an out-of-scope line in this brief, with `source: "carried over from <prior workspace>"`.

5. **Offer `pre-task-research` for unfamiliar/large work.** Heuristic: more than 5 files touched in the anticipated change, new subsystem, or cross-cutting concerns (auth, billing, migrations). Interactive mode: `AskUserQuestion` "Should I run `pre-task-research` first (Confluence, JIRA, recent PRs, AWS/MS docs, local knowledge)?" Auto mode: run it when the heuristic fires. It adds a Research tab to the dossier (`extras`); the facts that constrain the work also go into `brief.known`. If `pre-task-research` isn't installed: skip; print a one-line note.

6. **Run visual-digest on attached mockups.** If the user attached an image (mockup, design, screenshot) and `visual-digest` is installed, invoke it with `mode=describe`, `caller=blueprint`, the image path, and (interactive) ask the user for `expected_complexity` + `flow_step`. The digest lands in `<workspace>/visual-digests/`; add a `brief.pointers` entry for it. Its `regions`, `elements`, and `hierarchy` feed the questionnaire ("the mockup shows 3 inputs and a primary CTA in the main region — does the data layer need to support all three or only the email field for v1?").

7. **Structured questions first** (max 4 per round via `AskUserQuestion`). Use these for choices with a clean option set: which subsystem owns this, sync vs async, new module vs extend existing, etc. Multiple-choice is fast for the user and unambiguous for you. **This wave is the methodology** — front-load decisions before drafting anything.

8. **Free-form questions for depth.** Once core decisions are pinned, switch to typed dialogue for the open-ended stuff — invariants the user knows that aren't in the code, edge cases they've hit before, performance/compliance constraints, who else is touching this area. One question per message. Stop when you have enough to draft.

9. **Write `brief`** per `references/brief.md`, as one object, with `D set F brief @<workspace>/draft-brief.json` (delete the draft file once the write succeeds). Fill in `brief.foundations`: Phase 1b and hive both read it to decide whether a foundation phase runs, so err toward listing a kind when unsure. Choices locked during discovery that a reader would question go into `decisions` as `architectural`.

10. **Emit the Phase 1 context-clear gate** (see "Context-clear gates" above). The phase name is `Phase 1 — Discovery`; the next phase is `Phase 2 — Spec draft`; the section is `brief`. Phase 1 is typically the heaviest context-burner, so the *clear* option is the default recommendation here.

    Resume-prompt body for this gate:

    ```text
    Continue blueprint at Phase 2 (spec draft) for the workspace at
    <abs>/.claude-plans/<dir>/.

    Everything so far is in dossier.json there. Read .dossier/GUIDE.md, then run
    `node .dossier/dossier.mjs status dossier.json` and `get dossier.json brief`.
    Discovery is done: do NOT re-run its questions.

    If brief.foundations.kinds is not empty, first run Phase 1b (foundation
    draft) and Phase 1c (foundation review), and pause for the foundation
    check-in.

    Then draft the spec section per blueprint's references/spec.md —
    change blocks a reviewer can veto, signatures not bodies. Run the Phase 3
    spec review (one sonnet reviewer by default), reconcile into the current
    revision with its review line, build and open the dossier, and emit the
    Phase 4 spec gate.
    ```

**Auto mode note:** in auto mode, steps 7–8 don't fire prompts — the agent reasons from repo state, research and digests to make the assumptions itself, and records each one it would have asked about as an `auto` decision (`phase: planning`, `status: pending`, `reversible` set honestly).

### Phase 1b — Foundation draft (subagent)

Goal: settle the parts of the change that everything else is built on (persistent data model, external contracts, event schemas, file/config formats, public library interfaces) before any technical design exists.

1. **Decide whether there is a foundation.** `D get F brief.foundations`. Empty `kinds` with a reason that holds up (a pure refactor behind an unchanged interface, a docs change, a fix inside existing contracts) → write nothing, and return `STATUS: OK` with `SECTION: none` and the reason in `GOAL`. The brief already records the skip. Missing field or any listed kind → continue.
2. **Dispatch the drafter:** `general-purpose`, `model: opus`. Give it the workspace path, the repo root, `<workspace>/.dossier/GUIDE.md`, `references/foundation.md`, and the foundations list. Tell it to invoke `data-model-builder` for persistent data and `api-builder` for contracts and events, each with `caller=blueprint` (if either skill is not installed, follow `references/foundation.md` directly), to write the `foundation` section and any `architectural` decisions, and to return **the fixed-shape report, not the content**. It may return `STATUS: NEEDS_CONTEXT` rather than guess.
3. **Brief it for rigor, not size.** Pass the user's request and the brief as they are. Do not add framing such as "keep it proportionate", "it's only a spike", or "say which constraints are worth their cost". Those phrases tell a drafter to trade correctness for brevity, and the drafter will. If the work really is small, the scope in `brief` already says so; scope narrows which entities and operations are modeled, not how carefully.

### Phase 1c — Foundation review (independent opus subagent)

**One `general-purpose` Agent with `model: opus`**, using the foundation-review prompt in `references/reviewer-prompts.md`. It gets the foundation, the brief's goal and constraints, and the repo, and **not** the drafter's report, reasoning or decisions. It derives invariants from the code before reading the foundation's own list, then challenges every optional field, blob-held collection, unenforced relationship, unjustified index and unserved access pattern.

This review is not scaled down for trivial work the way Phase 3 is. A single new table still gets it, because that table's shape outlives everything else in the change. Failure policy: retry once, then set `review` to `none: reviewer failed twice, UNREVIEWED` and say so in `EYES-ON`.

Reconcile into the current foundation revision in place, set its `review` line to the provenance stamp plus the reviewer's verdict, and record disagreements as `architectural` decisions.

**Foundation check-in.** Interactive standalone: `D build F --open`, state the verdict and the revision's `hardestToChange` / `riskiestInvariant` lines, and ask approve / push back / I'll read it, the same pattern as Phase 4. Pushback opens foundation v<N+1>. Under `caller=hive`: return the fixed-shape report with the verdict as the first `EYES-ON` bullet, and hive decides whether to surface or gate (see hive's oversight table). Auto standalone: print the same lines and proceed.

**Revising the foundation later.** If the spec or plan drafter finds the foundation wrong, it stops with `NEEDS_CONTEXT` naming the problem. The fix is a new foundation revision (re-reviewed if the change is substantive), never a silent divergence in the spec.

### Phase 2 — Draft the spec (subagent)

Dispatch a `general-purpose` subagent to draft the `spec` section from `brief` (or to open and write the next revision on pushback — see Phase 4). Give it the workspace path, the repo root, `<workspace>/.dossier/GUIDE.md` and `references/spec.md`; tell it to return **the fixed-shape report, not the content** — `GOAL` / `DECISIONS` / `EYES-ON` / `PATH` / `STATUS` / `SECTION`, 20-line budget, exactly as defined under "The fixed-shape report" above. Tell it explicitly that it may return `STATUS: NEEDS_CONTEXT` with `QUESTION` / `DEFAULT` / `IMPACT` rather than guess at a missing fact.

The drafter writes three things: the `spec` revision (`D set F spec @<draft file>` for v1), one `architectural` decision per design choice with the options it beat, and nothing else. It does not touch `brief`, except to add a question it cannot resolve to `brief.open`.

When a `foundation` exists, it is **approved input**: the spec refers to foundation blocks by id for the data model and contracts and adds only what the foundation does not decide. If the spec cannot be written without changing the foundation, the drafter returns `NEEDS_CONTEXT` naming the conflict instead of diverging.

The spec is the **human's veto surface**: one `change` block per thing added, modified or removed, the decisions behind them, behaviour at the edges and under failure. **Signatures, not bodies** — function implementations, markup, and query internals belong to the plan. See `references/spec.md` for the full boundary rule.

Keep claims grounded in what's actually in the repo — file paths and line ranges in `refs` for existing code being modified.

Drafting inline instead is fine when the user wants to steer as it's written; in that case recommend taking the Phase 4 context-clear gate.

### Phase 3 — Spec review

**Default: one `general-purpose` Agent with `model: sonnet`.** The lens is *is this the right shape* — architecture, blast radius, alternatives, failure-mode coverage.

| Complexity | Reviewers |
|---|---|
| **Trivial** (single subsystem, additive, well-understood) | None — skip to Phase 4. |
| **Medium / Complex** (the normal case) | One sonnet Agent. |
| **High-stakes** (irreversible migration, auth/authz, blast radius past one service) | Add one cross-family escalation reviewer — codex, or LM Studio when codex is gated off. |

Two gates × one reviewer covers architecture *and* mechanism; that beats two reviewers double-covering architecture at a single gate. Escalation is for work where a second independent failure mode genuinely earns its cost — see "Escalation reviewers" in `references/reviewer-prompts.md` for the codex usage gate, the LM Studio local-inference constraint, and both prompts.

**Reviewer failure policy:** if an escalation reviewer errors or times out, proceed with the sonnet review alone and record it in the provenance stamp. If the sonnet reviewer fails, retry once; if it fails again, proceed unreviewed, set the revision's `review` line to say `UNREVIEWED`, and say so out loud at the gate — the user decides whether that's acceptable.

Reconcile per `references/reviewer-prompts.md`: union the valid concerns, drop anything contradicting a stated constraint, apply changes to the current spec revision in place (reconciliation does not open a new revision), write the **provenance stamp** into its `review` line, and record conflicts as `architectural` decisions.

### Phase 4 — Spec gate (human review + context-clear gate)

Set `meta.status` to `awaiting-approval`, run `D build F --open`, and tell the user (substituting the current revision):

> Spec v<N> is open in your browser (`.claude-plans/<dir>/dossier.html`). Reviewed by <provenance stamp>. This is the scope gate — the place to catch "we don't need that" before the plan exists. The Overview lists what changes and the choices most worth a veto. Mark them there and paste **Copy review** back, or just tell me what to change.

Naming the gate's purpose matters: the human's job here is the **scope veto**, the judgment no reviewer can make for them. Mechanism-level review already happened in Phase 3 and happens again at Phase 5b.

**Pasted review text** (it starts `Review of <slug>`): apply it per GUIDE.md § Showing it to the human. Accepted decisions become `accepted`; any push-back or flag is a pushback round, below. "Not reviewed" items are not approval — ask once whether to proceed with them unreviewed.

**After the user approves the spec**, set `meta.status` back to `planning` and emit the Phase 4 context-clear gate per the format in "Context-clear gates" above. Phase name `Phase 4 — Spec gate`; next phase `Phase 5 — Plan draft`; section `spec`. **Offer this clear; don't recommend it** — plan drafting runs in a subagent, so reviewer traces can't reach it anyway. Recommend clearing only if the spec round ran long: multiple pushback rounds, an escalation reviewer, or a lot of repo reading in this session.

Resume-prompt body for this gate:

```text
Continue blueprint at Phase 5 (plan draft) for the workspace at
<abs>/.claude-plans/<dir>/.

Everything so far is in dossier.json there. Read .dossier/GUIDE.md, then run
`node .dossier/dossier.mjs status dossier.json`. The current spec revision is
APPROVED — do not re-litigate it. Decisions marked locked are settled.

Draft the plan section per blueprint's references/plan.md: intent, contracts,
traps, and verification — NOT pasted implementations or test bodies. Every
task carries a kind, a gate, and the spec or foundation blocks it implements.
Tests are named by case and come before implementation. Then run the Phase 5b
plan review (one sonnet reviewer), build and open the dossier, and emit the
Phase 6 plan gate.
```

**On pushback:** `D revise F spec --reason "<what the user asked for, and what moved>"`, then change the new revision. The previous revision stays untouched, and the viewer shows the two side by side with the reason on top, so the user re-reads only what moved. A decision the pushback overturns becomes `superseded`, with `supersededBy` pointing at its replacement. Rebuild and re-open. Re-run Phase 3 review only if the pushback was substantive (new constraint, scope change); cosmetic edits don't warrant a full re-review.

If the same gate keeps producing revisions, the disagreement is probably upstream of the spec — say so and suggest a synchronous pass over the scope rather than writing another revision.

### Phase 5 — Draft the implementation plan (subagent)

Dispatch a `general-purpose` subagent to draft the `plan` section from the approved spec (or to open and write the next revision on pushback — see Phase 6). Give it the workspace path, the repo root, `<workspace>/.dossier/GUIDE.md`, `references/plan.md`, and instructions to return **the fixed-shape report** — `GOAL` / `DECISIONS` / `EYES-ON` / `PATH` / `STATUS` / `SECTION`, 20-line budget, per "The fixed-shape report" above — rather than the content. Tell it explicitly that it may return `STATUS: NEEDS_CONTEXT` with `QUESTION` / `DEFAULT` / `IMPACT` rather than guess at a missing fact.

**Absent spec is legal.** `phase=plan` must tolerate a dossier with no `spec` — that is the plan-only path. Say so in the dispatch: with no spec, the drafter grounds in `brief`, `foundation` if present, plus the repo. Do not leave this for the drafter to infer.

**A foundation, when present, is part of the contract.** Every foundation block gets a task (`implements`), and schema and migration tasks come before the code that uses them.

The plan is the **executor's** section. Optimize for *a weaker model executes this without thinking architecturally and without exploring the repo*. That means intent, contracts, traps, and verification — **not** pasted implementations or pasted test bodies. Pasted code goes stale against the repo, produces tests shaped to match the implementation, and crowds out the trap-naming that actually prevents mistakes. `references/plan.md` carries the full rationale, the "when code IS worth pasting" heuristic, and the task shape.

Three things every plan must have:

- **Deletions as files.** A file the change orphans is a `files` entry with `op: delete` on some task. Deletions are the most commonly missed part of a change.
- **A kind and a gate on every task.** Kind (`pure` / `io` / `ui` / `infra` / `migration` / `codegen`) determines how the task is verified; gate (`auto` / `review` / `eyes` / `live`) determines whether execution stops. The kind implies a default gate; any gate other than `auto` carries a `gateReason`. The kind also *is* the TDD exemption — an `infra` task doesn't need to argue that unit tests don't fit.
- **An honest autonomy frontier.** The viewer computes it from the gates and shows it first: *"Tasks 1–6 run unattended. Task 7 needs you (live: real AWS account)."* Order tasks so it sits as late as dependencies allow — pure work first, then I/O, then anything needing eyes, credentials, or money.

**Tests still come before implementation.** Name the test file and the cases (one line each, phrased as the assertion), name the mock seam, and give `failsBefore` — the actual failure, not "expect failure".

The validator backs this up: it refuses a plan where a spec `change` has no implementing task, a non-`auto` gate has no reason, a `migration` is `auto`, or a task depends on a later one.

### Phase 5b — Plan review

**One `general-purpose` Agent with `model: sonnet`,** using the plan-review prompt in `references/reviewer-prompts.md`. Its lens is *does this shape get built correctly and completely* — spec coverage, executability, missing traps, missed deletions, tag and gate honesty, test adequacy. Explicitly **not** the architecture; that gate closed at Phase 4.

This round is what makes a skimmable plan safe. The human reads the plan for shape and frontier; the reviewer does the line-by-line pass.

Give the reviewer the plan, the approved spec, and the foundation when one exists. When a spec exists, do **not** point it at `brief` — the spec carries the constraints by now, and the brief adds a second copy of the contract to argue with.

**No spec in the dossier (plan-only path):** pass `brief` in the spec slot and append this line, verbatim, to the reviewer prompt — the prompt file itself does not change:

```text
No spec exists. Treat the brief's `what` and `constraints` as the contract; a coverage gap is a goal or constraint with no task.
```

Escalate to a cross-family reviewer only on the same high-stakes signals as Phase 3. Same failure policy: retry sonnet once, then mark the `review` line `UNREVIEWED` and say so at the gate.

Reconcile into the current plan revision in place (no new revision), write the provenance stamp into its `review` line, and record anything non-obvious as a decision. If the reviewer's real objection is architectural, surface it to the human as a **spec** concern — don't quietly rework the plan around an approved spec.

### Phase 6 — Plan gate (human review + context-clear gate)

Same pattern as Phase 4 — set `awaiting-approval`, `D build F --open`, name the plan revision and its provenance stamp. Tell the user what kind of read this is: the plan reviewer has done the line-by-line pass, so this gate is a **skim for shape and frontier** — the Plan tab's task list shows the order, each task's gate, and how far it runs alone. Is the ordering sane, is the frontier where they expected, is anything set to run unattended that shouldn't.

On pushback: `D revise F plan --reason "<…>"`, change the new revision, rebuild and re-open.

**After the user approves the plan**, emit the Phase 6 context-clear gate per the format in "Context-clear gates" above. Phase name `Phase 6 — Plan gate`; next phase `Phase 7 — Execution handoff`; section `plan`. **Strongly recommend clearing** — execution wants a clean window to walk the plan task-by-task, and the planning-phase chat has zero value to the executor.

Resume-prompt body for this gate is the **Phase 7 execution prompt** (see Phase 7 below) — Phase 6's context-clear gate effectively *is* the execution handoff for users who choose to clear. Users who reply `continue` get the same prompt printed inline in Phase 7 and the same `execute`/`go` triggers.

### Phase 7 — Hand off execution

Once the current plan revision is approved, **print a copy-pasteable execution prompt and stop**. The user has two paths, and both route through the same prompt:

- **Fresh context (recommended for longer plans):** `/clear`, paste the prompt — a fresh session picks up cold from the artifacts. This is the default — context the planning phases consumed (subagent traces, reviewer output, discovery dialogue) is dead weight to the executor.
- **Stay in this session:** say `execute` (or `go`, `run it`) — this agent re-reads the workspace and runs the plan, exactly as a fresh session would.

Print the prompt verbatim in a fenced ```` ```text ```` block so the user can triple-click to copy. Substitute `<abs>` with the workspace's absolute path (from `git rev-parse --show-toplevel` or `pwd` at workspace creation), `<dir>` with the slug directory, and `<N>` with the current plan revision:

```text
Execute plan v<N> in the dossier at <abs>/.claude-plans/<dir>/dossier.json.

Read <abs>/.claude-plans/<dir>/.dossier/GUIDE.md first; it explains the file
and the `dossier.mjs` commands (`status`, `get plan.latest`, …). The same
dossier holds the spec the plan implements, the foundation, and the decisions
already locked in (don't re-litigate them).

The plan carries intent, contracts, traps, and verification — not pasted code.
Write the implementation yourself to satisfy the stated contract, and treat
every `preserve` line as binding: that is existing behavior which must not
change, however refactorable it looks.

The plan is frozen. Record progress in the dossier's `execution` section, and
anything you build differently from the plan as a deviation there, with why.

Tests come first. For each behavioral task, write tests covering the named
cases, run them and confirm they fail the way the plan predicts, THEN implement
until they pass. Do not collapse the red/green cycle into one step. Tasks tagged
`infra`, `migration`, `codegen`, or styling-only `ui` verify per their kind
instead — honor the stated check.

Honor each task's gate. `auto` runs straight through. `review` executes then
stops with the diff. `eyes` executes then stops with screenshots or output.
`live` stops BEFORE executing — it touches a real
account, costs money, or mutates shared state. Gates hold even in autonomous
mode; if you stop at one, say which and why.

Use the `execute-plan` skill if installed. Otherwise walk the plan task-by-task,
running verification as each task specifies, and hand failures to `debug-loop`
if installed.
```

This is the same prompt referenced by the Phase 6 context-clear gate — Phase 6 and Phase 7 share one resume prompt, two trigger paths (`/clear` + paste, or `continue` / `execute` inline).

After printing: do not start executing in this session unless the user explicitly says so. If they `/clear`, the next session has the prompt in hand and the workspace on disk — that's everything it needs. If they reply with an execute trigger (`execute`, `go`, `run it`, `do it now`) in this session, invoke `execute-plan` with `WORKSPACE_PATH` immediately — no further prompting.

## Decisions

Every non-obvious choice goes into the dossier's `decisions` list as it is made — at the end of Phase 1, during drafting, at each reconciliation, and on every pushback round. Shape and examples: GUIDE.md § Decisions.

- **`architectural`** — what was chosen, the alternatives with the one-line reason each lost, the load-bearing why, and `relates` naming the blocks it shapes. A reviewer conflict and how it was resolved goes in `why`.
- **`auto`** — a call made without asking. Auto mode's replacement for stopping; the user accepts or overrides each one in the viewer.

A decision that a later revision overturns is not deleted: set it to `superseded` with `supersededBy`.

## Composition with sibling skills

Blueprint stands alone and composes loosely with siblings — it never embeds them. Sibling-installed detection: probe `~/.claude/skills/<name>/SKILL.md` or `~/.claude/plugins/cache/**/skills/<name>/SKILL.md`. If a sibling isn't installed, mention it once and proceed without it.

- **`data-model-builder`, `api-builder`:** Phase 1b's drafter invokes them with `caller=blueprint` for persistent data and for contracts/events. Missing → the drafter follows `references/foundation.md` directly.
- **`knowledge-capture`:** Phase 1 reads its digest (read-only) into `brief.known` **only when `.claude-knowledge/` already exists**. Absent directory means skip silently — no note.
- **`tech-brief`:** Phase 1 reads existing briefs matching libraries and services in the request or repo manifests. **Read-only; no create offer** — the user runs `/tech-brief` when they want one. Briefs live centrally at `~/.claude/data/tech-briefs/<ecosystem>/<library>.md`, not per-repo.
- **`pre-task-research`:** Phase 1 offers it interactively (or auto-runs on heuristic hit). It adds a Research tab to the dossier, and the constraining facts fold into `brief.known`.
- **`visual-digest`:** Phase 1 runs it on any attached mockup; output YAML lands in `<workspace>/visual-digests/`.
- **`ui-validation`:** when the spec has `ui` changes, the plan's `ui` tasks name surfaces, viewports, and credential setup in `verify`. Its screenshots land in the dossier's Screens tab after execution. Don't bake Playwright into this skill.
- **Execution:** at Phase 7, defer to `execute-plan` or `isolated-work` — never reimplement.

## Anti-patterns

- **Don't draft the spec in chat before writing it.** Write straight into the dossier; chat is for orientation and gates.
- **Don't write a markdown planning file.** No handoff, spec, plan, decisions or open-questions document. If it matters, it has a place in `dossier.json`.
- **Don't rewrite `dossier.json` wholesale or hand-edit around a validation error.** Use the commands; fix what the validator names.
- **Don't edit an earlier revision, or rename a block id.** Open a new revision; ids are how the viewer shows what changed.
- **Don't skip Phase 1 because the request "seems clear".** A 60-second questionnaire catches more rework than it costs.
- **Don't design the technical layer before the foundation.** Data model and contracts first; connections, retries and deployment are built around them.
- **Don't brief a drafter to trade rigor for size.** "Spike" and "small" narrow scope, not care. Constraints are the default; dropping one needs a reason.
- **Don't let the spec grow implementations.** Signatures, schemas, and decisions — bodies belong to the plan. A spec the human can't read in a few minutes has stopped being a gate.
- **Don't paste finished code into the plan** to feel thorough. It goes stale, it fakes TDD, and it displaces the traps and contracts that actually help the executor.
- **Don't write comments into a plan's code blocks.** Whatever a pasted block contains, the executor pastes. Rationale belongs in `intent`, `preserve` and `decisions`; if it must live at the code site, tell the executor to add a one-line comment rather than pre-writing four.
- **Don't escalate to a second reviewer to look thorough.** One reviewer per gate is the default; cross-family escalation is for irreversible or wide-blast-radius work.
- **Don't leave a revision without a `review` line.** A reader must be able to tell what reviewed it — including "nothing".
- **Don't commit the workspace.** `.claude-plans/` is the user's working surface, never project documentation.
- **Don't promote yourself past a gate.** "Please review" means actually wait; the skill is human-in-the-loop by design.
- **Don't skip the context-clear gate even when it feels unnecessary.** Print it at end of Phases 1, 4, and 6 — recommend the clear at 1 and 6, merely offer it at 4.
- **Don't put implementation before its tests in the plan.** Cases named, run red, then code, then green. The kind tag is the only exemption, and it declares itself.
- **Don't tag a task `auto` because it's convenient.** Live systems, spend, and shared state stop the run; gates describe the work, not the operator's patience.
