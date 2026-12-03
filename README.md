# ai-skills

A composable spine of Claude skills for engineering work, packaged as a **Claude Code plugin marketplace**. Skills are grouped by lifecycle phase — research → planning → executing → verifying → review — plus a toolkit of cross-cutting utilities. Each skill stands on its own and composes by referencing siblings *by name*, never by nesting; every skill degrades gracefully when its siblings aren't installed.

## Install (marketplace)

Add the marketplace, then install the phases you want:

```
/plugin marketplace add mjmarrazzo/ai-skills
/plugin install planning@ai-skills
/plugin install verifying@ai-skills
```

Install all six for the full spine, or à-la-carte. Skills activate by description — no extra wiring.

## Layout

```
ai-skills/
├── .claude-plugin/
│   └── marketplace.json          # the "ai-skills" marketplace, lists the 6 plugins
├── plugins/
│   └── <group>/
│       ├── .claude-plugin/
│       │   └── plugin.json
│       └── skills/
│           └── <skill-name>/
│               ├── SKILL.md       # required: frontmatter + body
│               ├── references/    # optional: detail docs loaded on demand
│               ├── scripts/       # optional: executable helpers
│               └── assets/        # optional: templates, fixtures
├── link.sh
└── README.md
```

## Local development

To dev against the live skills without going through the marketplace, symlink them into `~/.claude/skills/`:

```bash
bash link.sh
```

`link.sh` globs `plugins/*/skills/*`, prunes stale links pointing back into this repo, and skips any name that already exists as a real directory.

## Plugins (7) → Skills (18)

Skills are grouped around a research → planning → executing → verifying → review spine, plus cross-cutting utilities and an orchestration group that drives the spine autonomously. Default mode for every skill is **interactive** (front-heavy questions before any writes); autonomous mode is opt-in via `mode=auto`, phrases like "go full auto" / "skip the gates", or a pipeline grant written by an orchestrator (see [Autonomy grant](#autonomy-grant)).

### `research` — Research & knowledge
- [`pre-task-research`](plugins/research/skills/pre-task-research/SKILL.md) — optional Phase 0 before blueprint. Parallel research subagents (library briefs, Confluence, JIRA, recent PRs, AWS docs, MS Learn, local knowledge) with hard token budgets. Writes a Research tab into the workspace dossier; blueprint folds the constraining facts into the brief.
- [`knowledge-capture`](plugins/research/skills/knowledge-capture/SKILL.md) — per-repo gitignored `.claude-knowledge/` (gotchas, patterns, stack-notes) read by blueprint and pre-task-research on every run; written at checkpoints by debug-loop, execute-plan, finish-branch. Append-only with supersede; never silent writes.
- [`tech-brief`](plugins/research/skills/tech-brief/SKILL.md) — central, durable per-tech briefs at `~/.claude/data/tech-briefs/<ecosystem>/<name>.md`, covering libraries, managed services (AWS Lambda, DSQL), platforms (GitHub Actions), and CLI tools. Researches a piece of technology once and stores a terse mental model + gotchas + version history that survives across projects. Read by blueprint Phase 1 and pre-task-research as a never-dropped Priority-2 source.

### `planning` — Planning
- [`blueprint`](plugins/planning/skills/blueprint/SKILL.md) — discovery questionnaire → foundation (data model, access patterns, contracts; independent opus review) → reviewed spec → implementation plan, all written to one `dossier.json` per piece of work (gitignored under `.claude-plans/`) and read as a single HTML page. Phase 1 reads knowledge-capture, offers pre-task-research, runs visual-digest on attached mockups. Invoked directly for a single feature request, or as `hive`'s plan phase.
- [`data-model-builder`](plugins/planning/skills/data-model-builder/SKILL.md) — entities → invariants (from the code, file:line) → relationships → access patterns → keys, constraints and indexes, each justified by a pattern. Storage specifics (relational, DynamoDB, DSQL) in swappable references. Standalone, or invoked by blueprint's foundation phase.
- [`api-builder`](plugins/planning/skills/api-builder/SKILL.md) — designs contracts from the data model and the callers' jobs: resource nesting, commands vs CRUD, pagination, idempotency, errors, versioning. Protocol specifics (REST, events, GraphQL) in swappable references. Standalone, or invoked by blueprint's foundation phase.

### `executing` — Executing
- [`execute-plan`](plugins/executing/skills/execute-plan/SKILL.md) — walks the dossier's plan task-by-task in one of two modes (subagent-per-task with two-stage review, or inline batch with checkpoints). Records task status and every deviation from the plan in the dossier's execution record, which is also what resume reads.
- [`isolated-work`](plugins/executing/skills/isolated-work/SKILL.md) — wraps risky execution in a git worktree (via `EnterWorktree` or `git worktree add` fallback). The workspace path is resolved before entering so the cleared cwd cache doesn't strand it.

### `verifying` — Debugging & verification
- [`debug-loop`](plugins/verifying/skills/debug-loop/SKILL.md) — disciplined root-cause analysis (reproduce → localize → hypothesize → test → fix → verify) with named playbooks per failure class and 9 explicit anti-patterns. Called by execute-plan on failure.
- [`verify-before-done`](plugins/verifying/skills/verify-before-done/SKILL.md) — pre-commit gate that detects tooling per stack, runs format/lint/typecheck/tests/plan-verifications/UI in order, writes the authoritative `verify.json` that finish-branch reads.
- [`ui-validation`](plugins/verifying/skills/ui-validation/SKILL.md) — Playwright-driven browser checks (real repo tests, ad-hoc spec, or MCP-only fallback). Look-then-ask credential flow, per-viewport screenshots, pixelmatch diff in Path C.
- [`visual-digest`](plugins/verifying/skills/visual-digest/SKILL.md) — schema-forced screenshot/mockup analyzer. Returns structured YAML (regions, elements, hierarchy, flows) instead of prose, with blank-canvas detection FIRST and independent-then-diff compare mode. Stops "looks good" vibes on incomplete UI.

### `review` — Code review lifecycle
- [`finish-branch`](plugins/review/skills/finish-branch/SKILL.md) — clean-state gates → ticket-convention detection → PR title + body from the dossier (brief, spec, decisions, deviations) → `gh pr create --draft`. Always opens a draft, then watches CI checks and bot reviewers settle, dispatches red checks to `ci-check-triage` and comments to `pr-review-triage`, and promotes to ready (pinging human reviewers) only once it's clean. Refuses to PR from main; `--force-with-lease` only.
- [`pr-review-triage`](plugins/review/skills/pr-review-triage/SKILL.md) — pulls PR comments via `gh` (Copilot, CodeRabbit, Codex, humans), grades each against plan/spec/decisions, proposes fix or won't-fix, gets your approval, applies, commits, comments back with the hash, resolves the thread. The post-PR review loop you actually run.
- [`ci-check-triage`](plugins/review/skills/ci-check-triage/SKILL.md) — the status-check mirror of pr-review-triage: pulls failed checks via `gh`, reads the failing logs, classifies each (real failure / flaky-or-infra / external blocker), hands real failures to `debug-loop` for a root-cause fix, offers a re-run for flaky ones, pushes. Auto-invoked by finish-branch when the watch goes red; biased toward "real failure" so re-running never masks a defect.

### `toolkit` — Cross-cutting utilities
- [`fdm`](plugins/toolkit/skills/fdm/SKILL.md) — applies Functional Domain Modeling discipline when explicitly invoked or when the repo's doctrine adopts FDM (generic "implement X" requests stay with blueprint/execute-plan): pushes I/O to the edge, keeps domain functions pure, three-file (handler / domain / repository) decomposition, mock-free domain tests. References cover backend stacks (Go, Java/Spring, TypeScript/Node, Python/FastAPI) and frontend stacks (React, Vue, Svelte).
- [`claude-usage`](plugins/toolkit/skills/claude-usage/SKILL.md) — reads your 5h/7d subscription utilization from the OAuth usage endpoint (3-min cache, 5-min backoff after a 429, fail-loud exit codes) so agents can check headroom before fanning out.
- [`dossier`](plugins/toolkit/skills/dossier/SKILL.md) — the planning artifact and its viewer. One `dossier.json` per piece of work (brief, foundation, spec, decisions, plan, execution record with deviations and screenshots), written by every skill through a zero-dependency [tool](plugins/toolkit/dossier/README.md) that validates each write against a schema, and rendered to one self-contained HTML page with revision comparison and a review queue. The skill opens it, reports status, and applies the review you paste back. **The planning, executing, verifying and review plugins need `toolkit` installed.**

### `orchestration` — Fleet-style drivers
- [`hive`](plugins/orchestration/skills/hive/SKILL.md) — the front door for engineering work. Sizes the request with a cheap read-only triage worker, picks a depth tier (`direct` / `plan-only` / `full`), asks once how much oversight you want (`every step` / `plan check` / `auto`), then writes the `.pipeline.json` grant and relays sealed workers through blueprint → execute-plan → verify-before-done → finish-branch, carrying only the dossier path between phases. Halts and surfaces on blocked tasks, red verification, stuck CI, or a post-approval upsize — and **never merges**.
- [`doctrine-audit`](plugins/orchestration/skills/doctrine-audit/SKILL.md) — fans out parallel auditor subagents (architecture / tests / docs / standards), each grounded in the project's doctrine sources (nested CLAUDE.md, lint configs, ADRs, `.claude-knowledge/`). Produces `file:line` violations that each cite the rule they break, dedupes against existing open issues, lists everything for approval, then files one scoped issue per violation. Default interactive — nothing filed before you approve.

## Composition

Skills compose by name, not by nesting. Cross-skill invocations pass `caller=<skill-name>` to prevent cycles (e.g., debug-loop ↔ ui-validation). Shared conventions (active-workspace resolution, ad-hoc artifact root, sibling-installed detection, ticket-convention detection, TodoWrite as the in-session progress tool) are pinned across all skills.

<a name="autonomy-grant"></a>
### Autonomy grant — `.pipeline.json`

Every interactive-by-default skill resolves auto-vs-interactive through one rule: **autonomy is granted, never inferred.** A skill goes auto only when it can point to a source — the user said so *this turn*, the invocation prompt carries `mode=auto`, or a `.pipeline.json` grant exists in the active workspace with `"mode": "auto"`. Memory, prior sessions, and "the user seemed to want speed" are explicitly *not* grants. When `hive` orchestrates a run, it writes that `.pipeline.json` into the workspace before spawning any phase; `blueprint`, `execute-plan`, and `finish-branch` each read it with a Bash probe and go auto *because the file is on disk*. The grant now also carries `oversight` and `tier` alongside `mode` — `mode` remains for backward compatibility with any external caller that writes only `mode`. This is what lets the same skill be safe as a bare `/blueprint` (interactive) and autonomous inside a pipeline — without it ever guessing which it should be. Safety gates (dirty tree, PR-from-main, failing verification) block in both modes; auto only waives *permission* prompts, never *protection*.

Each piece of work has a workspace under `.claude-plans/<YYYY-MM-DD>-<slug>/`: `dossier.json` (the record), `dossier.html` (built from it), `.dossier/` (the tool copy that wrote it), and side files (screenshots, verify logs, `.pipeline.json`). Always gitignored, never committed. Calls an agent made without asking are `auto` decisions in the dossier, pending until you accept or override them in the viewer — surfaced at end of run and read by Phase 1 of any continuation workspace.

Because skills are grouped into phase plugins but still reference each other by name, a cross-phase pointer (e.g. blueprint → ui-validation) simply no-ops if that phase's plugin isn't installed. Install the whole spine for the full experience, or pick the phases you need.
