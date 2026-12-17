# OpenCode migration — notes

Status: rewrite landed (2026-12-16). Layout and wording rules: CONVENTIONS.md. Sections below the decisions are history. Gateway: Tyler AI Gateway (`tyler` provider), opencode v2.5.1.

## Decisions (2026-12-16) — these override the sections below

- **Roster (20 → 10):** `spec` (hive + blueprint + dossier review-apply), `build` (execute-plan + isolated-work + debug-loop), `ship` (verify-before-done + finish-branch + ci-check-triage), `pr-review-triage`, `api-builder`, `data-model-builder`, `fdm`, `research` (tech-brief + pre-task-research), `plain`, `claude-usage` (Claude only).
- **Deleted, no archive:** visual-digest, ui-validation, doctrine-audit, knowledge-capture, draft-ticket. To revive one, use its last SHA. Usage data: none of these had a Skill call in about 3,200 transcripts.
- **fdm is the default for all code.** IO lives only at the edges: the handler for an API, and load functions, event handlers and fetching stores for a frontend. Business logic is pure functions with unit tests that use no mocks or fakes. Playwright and REST Assured e2e tests cover the IO. The reviewer rejects mocks in unit tests and IO in domain code.
- **Plain-speak doctrine:** STE100-style rules in AGENTS.md apply always. The `plain` skill does explicit rewrites on a cheap model. The dossier CLI caps word counts on fields that people read.
- **One source per file:** doctrine is in AGENTS.md, and CLAUDE.md contains only `@AGENTS.md`. Skills stay in one tree, which OpenCode reads through `~/.claude/skills`. Skill text names no harness tools and no models.
- **Model tiers:** fable≈astra, opus≈sol, sonnet≈terra, haiku≈luna (GPT on Azure). Judgment work runs on opus or sol, implementation on sonnet or terra, mechanical work on haiku, luna, mini or gemini-flash.
- **Cross-vendor from either harness:** `opencode run -m tyler/<model> --agent <role> --format json --archived "<prompt>"`. Use it for an independent review on another vendor's model at the same tier.
- **Done:** `D next-task` / `D done`. Gates are enforced in code: nothing runs until `meta.status` is `executing`, `live` stops before the task, `review`/`eyes` stop after it, `--commit` must be a real commit, and output has an explicit `state`.
- **For GPT models (sol review, 2026-12-16):** write each skill as a short numbered checklist, not prose with tables and diagrams. Give each worker one task, exact inputs, and a result schema that rejects a missing status. Move rules out of prose and into the CLI where possible. Approval must name the exact revision; silence is not approval. Run evals before the merge, on real gateway IDs and in both harnesses, and route by pass rate instead of assumed tier equivalence.

## One-minute overview

- **Target:** OpenCode **V2**, with models served through LLMRouter (OpenAI-compatible gateway). Starting fresh, so no V1 config to migrate. Confirm V2 has a stable release before standardizing the team on it.
- **Keep the dossier.** `dossier.json` → single-page HTML, validated CLI writes, revisions, Copy-review round trip. It is the model-agnostic piece: a weak model calls `D set` instead of hand-editing files. The node script has no Claude Code dependency.
- **Simplify around the dossier, not the format.** Make the dossier hold progress so subagents can be stateless. That removes the biggest porting blocker (SendMessage worker resume) and most of hive's state handling.
- **Agent vs skill rule:** make something an agent only when it needs its own permissions, model, or clean context. Everything else is a skill.
- **Shape:** ~3 commands (spec, build, ship), ~2 primary agents + ~6 subagents, ~8 skills, down from 19 skills.
- **First build step:** two new dossier CLI commands, `next-task` and `done`. Everything else depends on them.

---

## 1. Agent vs skill decision rule

| Make it a... | When | Examples |
|---|---|---|
| **Primary agent** | A persona you switch into, with its own permissions | architect, build |
| **Subagent** | Needs clean context, restricted perms, or a different model; returns a bounded report | reviewer, implementer, researcher |
| **Skill** | Procedure or rules needed in the current conversation, or needs your approval step by step | debug-loop, fdm, finish-branch |
| **Command** | An entry point you type, binds a skill or agent, takes `$ARGUMENTS` | /spec, /build, /ship |

## 2. Proposed roster

**Primary agents**
- `architect`: edits only `docs/arch/**`, `docs/adr/**` and diagrams, read-only elsewhere. Loads `api-builder`, `data-model-builder`, `fdm`.
- `build`: OpenCode built-in, default coding.

**Subagents.** Most already exist as inline prompts.

| Agent | Built from | Permissions | Model tier |
|---|---|---|---|
| `reviewer` | blueprint spec/plan reviewers (`blueprint/references/reviewer-prompts.md`), execute-plan reviewer, hive direct-tier reviewer | read + `git diff` | strong |
| `implementer` | execute-plan drafter (`execute-plan/references/subagent-prompts.md`), hive implementer (`hive/references/worker-prompts.md`) | edit; deny `git push` | cheap/mid |
| `planner` | blueprint and hive spec/plan drafters | edit `.claude-plans/**` only | strong |
| `researcher` | pre-task-research + tech-brief source prompts (`references/source-prompts.md`) | webfetch + MCP, no edit | cheap |
| `auditor` | doctrine-audit's four domain auditors | read only | mid |
| `security-reviewer` | **new** | read only | strong |
| `triage` | **new**: bug intake, severity, repro, owner | Jira MCP, no edit | cheap |

**Skills that stay skills:** debug-loop (needs live context), visual-digest (needs the image in the current conversation; subagents can't receive it), finish-branch, pr-review-triage, ci-check-triage (approval-gated), verify-before-done, knowledge-capture, fdm, ui-validation, tech-brief, code-recap, api-builder, data-model-builder.

## 3. Workflow rewrite (Kiro-style, on the dossier)

Kiro uses `requirements.md` → `design.md` → `tasks.md` plus steering files. We already have the equivalents; map them onto dossier sections:

| Kiro | Dossier section | Change |
|---|---|---|
| requirements | `brief` | Add acceptance criteria with IDs (`ac-1`…) so tasks and tests reference them |
| design | `foundation` + `spec` | Merge: data model, contracts, decisions in one section |
| tasks | `plan` + execution record | Unchanged; progress tracked via new CLI commands |
| steering | AGENTS.md + `docs/steering/` (product, tech, structure) | knowledge-capture writes here; doctrine-audit audits against it |

The three sections are the only approval gates; Copy review is the approval. No separate question prompts on top.

**Commands**
- `/spec` replaces hive + blueprint. Sizing = how many sections to fill: small work gets plan only, big work gets all three.
- `/build` replaces execute-plan + isolated-work. Loop: `D next-task F` → `implementer` does it → `D done F <id> --evidence "<sha/test>"` → exit. A crash means running `/build` again.
- `/ship` replaces verify-before-done + finish-branch + ci-check-triage + pr-review-triage: run gates, open PR, handle CI and review comments.

**Rules**
- Skills stop calling each other. Drop `caller=` arguments and cycle guards; commands call the dossier CLI and subagents.
- Every skill writes its output into the dossier (research → `extras[research]`, reviews/deviations → decisions). The HTML page is the one place to check.
- api-builder and data-model-builder become skills the architect loads while writing design, not pipeline phases.

## 4. Gaps to fill

- **Evals per skill/agent.** Most important with a router: proves a cheaper model can run a skill before routing it there. Start from the evals in the `ai-skills-foundation` worktree.
- **Traceability:** requirement IDs → tasks → tests; reviewer checks every acceptance criterion has a test.
- **Model routing table** in config (per-agent `model: llmrouter/<id>`), not in skill prose.
- **ADRs:** `.claude-plans/` is gitignored, so the dossier is lost after merge. On PR open, export accepted decisions to `docs/adr/` (or commit `dossier.json`).
- **Pre-PR code + security review** wired into `/ship`.
- **Bug triage/intake** (`triage` agent). draft-ticket is disabled; jira-ticket lives outside this repo.
- **Release/post-merge:** github-release lives outside this repo; decide whether to bring it in.

## 5. Porting blockers (most work first)

1. **SendMessage worker resume** (hive, execute-plan; 10 hits in 4 files). No OpenCode equivalent. Solved by stateless workers + `next-task`/`done`.
2. **`caller=` skill arguments** (~12 skills). OpenCode skills take no arguments. Move entry points to commands with `$ARGUMENTS`.
3. **Mechanical renames**
   - AskUserQuestion (29 hits / 14 files) → `question` tool.
   - TodoWrite (19 / 14) → off in V2 (`experimental.todo: true`); prefer dossier state.
   - `general-purpose` / `subagent_type` (12) → named agents.
   - `sonnet` / `opus` (78 hits) → per-agent `model:`.
   - Hard-coded `mcp__*` names (50 / 6 files) → OpenCode `<server>_<tool>` naming.
   - `~/.claude/` paths (63 / 17), e.g. tech-briefs dir → decide a neutral location.
   - CLAUDE.md doctrine (38 / 18) → AGENTS.md (CLAUDE.md still read as fallback).
4. **Packaging.** 7 `plugin.json` + `marketplace.json` are Claude-only. Distribute as git/npm package or symlinked `.opencode/` dirs (`link.sh` already exists).
5. **Repo drift.** api-builder, data-model-builder, toolkit/dossier and evals live in the `ai-skills-foundation` worktree / plugin cache, not main. Merge before migrating.

## 6. OpenCode V2 reference

Docs: https://opencode.ai/docs/ · V1→V2: https://dev.opencode.ai/v2/docs/migrate-v1 · Repo: anomalyco/opencode

- **V2 renames:** agent→agents, permission→permissions, command→commands, provider→providers, bash→shell, task→subagent, prompt→system, maxSteps→steps.
- **Agents:** `.opencode/agents/<name>.md` or `~/.config/opencode/agents/`. Fields: description, mode (primary|subagent|all), model (`provider/model#variant`), permissions, steps, hidden. Body = system prompt. Temperature lives on model variants, not agents.
- **Subagents:** `subagent` tool; always background, fresh context, own permissions (not inherited). Parent restricts launches with `subagent` permission rules. Nesting depth unverified.
- **Skills:** native `SKILL.md`; also reads `.claude/skills`, `~/.claude/skills`, `.agents/skills`. Loaded via `skill` tool, no params. Per-agent `skill` permission allow/deny. `disable-model-invocation: true` hides one from the model.
- **Commands:** `.opencode/commands/*.md`; frontmatter `agent`, `model`, `description`, `subagent: true` (background). `$ARGUMENTS`, `$1`. `` !`cmd` `` runs outside permissions; don't pass untrusted args.
- **Permissions:** ordered `{action, resource, effect}`, last match wins, no match = ask. Actions: read, edit, glob, grep, shell, subagent, skill, question, webfetch, websearch, external_directory, execute, `<server>_<tool>`. Defaults are permissive; add `external_directory: ask`.
- **No equivalents:** Workflow tool (use orchestrator agent + subagent allow-list + `execute` Code Mode), settings.json hooks (plugin-only, V2 hook names unverified), marketplace.
- **Rules:** AGENTS.md primary; CLAUDE.md fallback.

Example read-only agent (from docs):

```md
---
description: Reviews changes for correctness and regressions
mode: subagent
model: llmrouter/<strong-model>
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Review the current changes. List findings in severity order with file and line references.
```

LLMRouter provider (assembled from docs fragments; verify against the providers page):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "llmrouter": {
      "package": "@opencode/ai/providers/openai-compatible",
      "env": ["LLMROUTER_KEY"],
      "settings": { "baseURL": "https://<llmrouter-host>/v1" },
      "models": { "coder": { "modelID": "<upstream-model-id>" } }
    }
  },
  "model": "llmrouter/coder"
}
```

## 7. Open questions before starting

- Is V2 GA, and which version will the team run?
- Which models does LLMRouter expose, and what are their prices?
- Can OpenCode subagents launch subagents (matters for `/build` → `implementer` → `reviewer`)?
- V2 plugin hook names, if we want Kiro-style on-save hooks.
- Commit `dossier.json` or export ADRs only?

## Next steps

1. Merge the foundation-worktree drift into main.
2. Answer the open questions above.
3. `/blueprint` starting with the dossier `next-task` / `done` commands.
4. Write evals for one skill and run them on two LLMRouter models, to prove routing works before rewriting the rest.
