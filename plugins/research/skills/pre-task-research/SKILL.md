---
name: pre-task-research
description: Use this skill BEFORE planning when the user says "research before planning", "deep dive on X first", "look it up before we touch this", "what do we already know about Y". Also auto-invoked by `blueprint` Phase 1 for unfamiliar or large work (more than 5 files, new subsystem, cross-cutting concerns) when the user opts in. Fans out parallel subagents across local knowledge, library briefs (sibling-skill), Confluence, JIRA (gated on ticket-tracker detection), recent PRs, AWS docs, and Microsoft Learn; enforces line budgets in-prompt; writes a citation-rich research digest into the workspace dossier (a Research tab). Default is interactive — asks which sources to query before fan-out. Skip only on explicit opt-out ("skip research", "just plan it") or trivial requests.
---

# Pre-Task Research

Fan out parallel research subagents BEFORE blueprint Phase 1 so the discovery questionnaire isn't asking the user what's already in Confluence, JIRA, recent PRs, or last week's gotchas log. The output is a bloat-bounded digest — citation lines, no prose, hard line caps enforced in each subagent's system prompt.

**Announce at start:** "Using pre-task-research to gather what we already know before planning."

## When to run, when to skip

Auto-trigger:
- Blueprint Phase 1 offers it for scope signals (more than 5 files, new subsystem, cross-cutting concerns) and the user opts in via a single AskUserQuestion.
- User says "research X first", "deep dive on Y", "look it up before planning", "what do we already know".

Skip:
- Trivial requests (one-line edits, renames, typos).
- User opts out: "skip research", "just plan it", "no research".
- The active workspace's dossier already has a Research tab less than 24h old (cache hit). User bypasses with "fresh research", "re-run research", or caller `fresh=true`.
- `caller=pre-task-research` — cycle guard, log error to stderr, no-op.

## Inputs (caller-supplied or inferred)

| Input | Default | Notes |
|---|---|---|
| `topic` | the user request | Interactive mode re-asks if the request is broad. |
| `sources` | all available | Members: `local-knowledge`, `tech-briefs`, `confluence`, `jira`, `merged-prs` (or `commits` fallback), `aws-docs`, `ms-learn`. |
| `mode` | `interactive` | Per the HITL-default decision. `auto` opt-in via phrase or caller param. |
| `fresh` | `false` | Bypass cache; force re-run. |
| `budget` | `{per_source_lines: 15, total_lines: 250, time_seconds: 120}` | Tunable; defaults pinned. |
| `caller` | `user` | Cycle guard. Defaults to `user` when user-invoked; sibling skills pass their own name. Self-call no-ops. |

## Workspace resolution and output paths

**Active-workspace resolution** (canonical, shared across all sibling skills):
1. If the caller passes `WORKSPACE_PATH` (explicit absolute path), use it — no discovery.
2. Otherwise enumerate `.claude-plans/*/` in the repo root (or cwd if not in a git repo).
3. Filter to directories containing a `dossier.json`. "The plan" and "the spec" are the newest revisions of its `plan` and `spec` sections; read parts of it with `node <workspace>/.dossier/dossier.mjs get <workspace>/dossier.json <path>` (`<workspace>/.dossier/GUIDE.md` is the reference).
4. Exactly one match → use it.
5. Multiple → prefer the one whose slug contains the current branch's ticket key (branch `MSP-7032/foo` → workspace with `MSP-7032` in slug).
6. Still multiple → most recent by mtime of `dossier.json`.
7. Zero → ad-hoc mode, no workspace. Ad-hoc artifacts go under `./.claude-results/<YYYY-MM-DD-HHMMSS>/<skill-name>/` (gitignored).

Output:
- **Workspace mode:** a Research tab in `<workspace>/dossier.json` — `extras[research]` — so it sits beside the brief and spec in the viewer. One `note` block per source section of `references/research-template.md`, in template order, plus a first block `research-run`:

  ```bash
  D set F 'extras[research]' @<workspace>/draft-research.json
  ```
  ```json
  { "title": "Research", "blocks": [
    { "id": "research-run", "type": "note", "title": "Run", "body": "Topic: <topic>\nRun at: <YYYY-MM-DDTHH:MM:SSZ>\nSources queried: <names>\nMode: <interactive|auto>" },
    { "id": "research-local", "type": "note", "title": "Local knowledge", "body": "- <record>\n- <record>" },
    { "id": "research-confluence", "type": "note", "title": "Confluence", "body": "- [<title>](<url>): <takeaway>" }
  ] }
  ```

  `D` is `node <workspace>/.dossier/dossier.mjs`, `F` is `<workspace>/dossier.json`. Records keep the template's format, one `- ` line each, so the body renders as a list; an empty section's body is `none found`. Links are `[label](https://…)`. The line budgets apply unchanged. Blueprint copies the facts that constrain the work into `brief.known`; this skill does not write the brief.
- **Ad-hoc mode (no workspace):** `./.claude-results/<YYYY-MM-DD-HHMMSS>/pre-task-research/research.md`, per the template.

When writing to the ad-hoc root, append `.claude-results/` to `.gitignore` if not present (idempotent, same pattern as siblings).

## Default workflow

Phase order. Each phase short-circuits the rest on guard hit.

### 1. Guards

In order:

1. **Cycle guard:** `caller=pre-task-research` → log to stderr, return.
2. **Triviality guard:** request is a typo/rename/one-liner or matches an opt-out phrase → exit.
3. **Cache guard:**

   ```bash
   D get F 'extras[research].blocks[research-run].body'   # exits non-zero when there is no Research tab
   ```

   Hit when it exists and its `Run at:` is less than 24h ago → reuse it. `fresh=true` or phrases "fresh research" / "re-run research" bypass. Cache key is workspace + tab existence + age. No topic hashing.

### 2. Interactive question wave (DEFAULT)

Interactive is the default mode. Auto mode is explicit opt-in. Fire ONE wave via `AskUserQuestion`, max 3 questions, BEFORE any fan-out:

1. **Source selection** — Options: "All available" / "Local only" / "Local + Confluence" / "Custom". Default highlight: "All available".
2. **Topic focus** — free-form. Skip if the request is already narrow.
3. **JIRA scope** (only if JIRA-gated on AND JIRA selected) — "Current branch ticket + linked issues" / "Whole project".

In auto mode, skip the wave and record a pending `auto` decision in the workspace dossier (`<workspace>/.dossier/GUIDE.md` § Decisions; ad-hoc: append to `open-questions.md` beside the output) carrying:

```markdown
## <date> — pre-task-research — source selection
**Question we'd have asked:** Which sources should I query?
**What we rolled with:** all available; JIRA-gated = <on|off>
**Why:** auto mode, JIRA ticket-tracker detection = <true|false>
**You might want to revisit if:** any source returned `none` or `[truncated]`
```

**Do NOT skip the wave in interactive mode to look efficient.** Interactive is the methodology; the wave is load-bearing.

### 3. Source availability probe

Two failure modes per external source:

- **Tool not in tool list** → silent skip. Section omitted; one line in the auto-mode decision.
- **Auth error / 401** → surface actionable message to user, skip source for this run:

  > Atlassian: authenticate via `mcp__claude_ai_Atlassian__authenticate`, then re-run with `fresh=true`.

Same pattern for Microsoft 365 (`mcp__claude_ai_Microsoft_365__authenticate`).

### 4. TodoWrite — one item per selected source

```
[ ] Local knowledge
[ ] Tech briefs
[ ] Confluence
[ ] JIRA
[ ] Merged PRs (or Recent commits if gh absent)
[ ] AWS docs
[ ] Microsoft Learn
```

Update each as its subagent completes: `✓ <N> records` / `✓ none` / `[truncated]` / `skipped: <reason>`. This is the user's progress signal for the parallel fan-out.

### 5. Local knowledge FIRST (synchronous)

Invoke `knowledge-capture` with `caller=pre-task-research`, requesting `read_entries(kind="all", limit=20)`. Render the returned digest verbatim as section #1 of the research output.

**Critical:** local knowledge is ALWAYS section #1 but NEVER causes early exit. Even on direct-match, external sources still run. The "this answers it" check is a vibes-check the LLM will overuse; one fan-out is cheaper than missing context downstream.

Only `local_only=true` or interactive selection "Local only" skips the fan-out.

If `knowledge-capture` is not installed: section header still rendered with `_skipped: knowledge-capture sibling not installed_`.

### 5b. Tech briefs SECOND (synchronous, sibling-skill call)

**This is a SIBLING-SKILL invocation, not an MCP tool.** Invoke the `tech-brief` skill directly (not via subagent dispatch) with `intent=read_only` and `caller=pre-task-research` for each matched library. This step runs AFTER local-knowledge, BEFORE the external fan-out.

**Library matching:** scan repo manifests (`package.json`, `pyproject.toml`, `go.mod`, `pom.xml`, `Cargo.toml`, `Gemfile`) AND the topic string for library names. Intersect with existing briefs under `~/.claude/data/tech-briefs/` (or `$CLAUDE_TECH_BRIEFS_DIR` if set). Cap: **top N=5 most-relevant briefs** (relevance = library mentioned in topic first, then manifest hits). If more than 5 match, pick by topic-mention priority then alphabetical.

**Per-library invocation:**

```yaml
intent: read_only
name: <canonical-name>
ecosystem: <detected-ecosystem>
caller: pre-task-research
```

Each returns a markdown digest (see `tech-brief/references/api-contract.md` Intent 4) or `status: not_found` (silent skip).

**If `tech-brief` is not installed** (probe: `test -f ~/.claude/skills/tech-brief/SKILL.md || ls ~/.claude/plugins/cache/**/skills/tech-brief/SKILL.md 2>/dev/null`): render section header with `_skipped: tech-brief sibling not installed_` and continue. Do NOT block.

**NEVER dropped on budget overflow.** Tech briefs share the same "never-drop" pinning as local knowledge. If both sections together exceed the 250-line total, emit them both and append the budget-warning footer — do NOT truncate either.

Render the collected digests verbatim as section #2 of the research output (`## Tech briefs (from ~/.claude/data/tech-briefs/)`). Empty result (no matching briefs found): render `_none found_`.

### 6. External sources IN PARALLEL

All selected external sources dispatch as subagents in ONE message (single parallel fan-out). One subagent per source. Each receives its specific system prompt from `references/source-prompts.md`. Every prompt enforces:

> Return at most N items, each formatted EXACTLY as: `- **<title>** — <url> — <one-line takeaway under 25 words>`. Do not paraphrase contents. If nothing relevant, return the literal string `none`. Total output must not exceed M lines.

`N = 15` (default), `M = N + 2` (header allowance). Budgets are enforced IN-PROMPT, not post-hoc. The parent does NOT re-summarize.

### 7. Validate and assemble

For each subagent return:

1. Keep lines matching the structured-record regex OR the literal `none`.
2. Drop everything else WHOLE (no mid-line truncation — it breaks URLs).
3. If count > N: keep first N, append `_[truncated: kept N of M items]_`.
4. If subagent timed out (120s budget): include validated partial, append `_[truncated: time budget]_`.

Concatenate in priority order using the template at `references/research-template.md`. Empty sections still render with `_none found_` or `_skipped: <reason>_` — empty sections matter because they tell the next reader "the well was dry".

### 8. Whole-record overflow drop

If total > 250 lines: drop entire sections from lowest to highest priority until under budget:

```
ms-learn → aws-docs → merged-prs → jira → confluence → local-knowledge → tech-briefs
```

`local-knowledge` AND `tech-briefs` are BOTH NEVER dropped. Each drop appends `_[dropped: <section> — total exceeded 250-line budget]_`. Never partial-drop; always whole-record.

See `references/budget-policy.md` for the full priority table and drop rules.

### 9. Surface and log

- Print: `research — <N> records across <M> sources — <dossier path, Research tab>`.
- Auto mode: put the source-choice rationale and `none`/`[truncated]`/`dropped` events in that one `auto` decision; surface "recorded the research choices as a decision for review".
- Interactive mode: surface artifact path only; next gate (blueprint Phase 1) owns user interaction.

## Source-priority order

| Priority | Source | Drop on overflow |
|---|---|---|
| 1 | Local knowledge | NEVER |
| 2 | Tech briefs (sibling-skill: `tech-brief` with `intent=read_only`) | NEVER |
| 3 | Confluence | 5th |
| 4 | JIRA (gated; see below) | 4th |
| 5 | Recent PRs (or commits) | 3rd |
| 6 | AWS docs | 2nd |
| 7 | Microsoft Learn | 1st |

Local knowledge is most tribal and least re-discoverable. Tech briefs are durable, cross-project, curated knowledge about specific deps — losing them would defeat the purpose of maintaining them. Confluence / JIRA carry team-specific context. PRs / commits carry recent change context. AWS / MS Learn are publicly searchable later — losing them in the digest is cheapest.

## JIRA gating (ticket-tracker detection)

JIRA is a team-specific, optional source — never assumed. It runs by default ONLY when the repo shows a signal it's tracked in JIRA:

1. Current branch matches a JIRA-style ticket key: `^[A-Z][A-Z0-9]+-\d+` (e.g. `PROJ-1234/...`).
2. A project key / `cloudId` is configured in repo `CLAUDE.md` or `~/.claude/CLAUDE.md`.

When neither holds, JIRA is omitted entirely unless the caller explicitly passes `sources` including `jira`, or the user opts in during the interactive wave. The Atlassian MCP merely being installed is NOT a signal — many users have it connected for unrelated work.

When JIRA does run, query seeds:
- The branch's ticket key, if the branch matches the pattern above.
- File paths from the request, best-effort matched to JIRA components/labels; fallback to project-wide recent activity.
- The project key comes from config or the branch ticket prefix — never hardcoded.

## Atlassian / Microsoft auth contract

Three outcomes, three behaviors:

| Outcome | Section | Surface to user |
|---|---|---|
| Tool not in tool list | omitted | none (silent) |
| Auth error / 401 | `_skipped: authenticate via <tool>, then re-run with fresh=true_` | yes, actionable |
| Tool present + zero results | rendered with `_none found_` | none |

Silent skip on auth error hides actionable signal — surface it.

## `gh` absent → `git log` fallback

When `gh` is not installed or `gh pr list` fails:

1. Section heading becomes `## Recent commits touching <paths> (gh not available)`.
2. Subagent receives the commits-fallback prompt from `references/source-prompts.md`. Query template:

   ```bash
   git log --all --follow --diff-filter=M --format='%h %ad %s' --date=short -- <paths>
   ```

3. Record format: `- **<sha>** — <commit-subject> — <date> — <one-line takeaway>`.

Git is always available in a git repo. This path never silent-skips except outside any repo.

## Cache policy

Cache hit when:

The workspace dossier has a Research tab whose `research-run` block says it ran less than 24h ago (ad-hoc runs never hit).

Cache is implicit (workspace + tab existence + age). No topic-hash — same-topic rephrasings hit, cross-workspace runs miss. Bypass via `fresh=true` or natural phrases ("fresh research", "re-run research", "ignore the cache").

## Caller-supplied parameters

The full contract a caller may pass:

```yaml
caller: <skill-name>       # optional, defaults to `user` when user-invoked; cycle guard
topic: <string>            # optional, defaults to user request
sources: [<source>, ...]   # optional, defaults to all available
mode: interactive | auto   # optional, defaults to interactive
fresh: <bool>              # optional, defaults to false
budget:
  per_source_lines: <int>  # default 15
  total_lines: <int>       # default 250
  time_seconds: <int>      # default 120
```

`caller=pre-task-research` is misuse: log to stderr and return.

## Composition

| Skill | Callees (may invoke) | Callers (may invoke this) | If `caller=<self>` |
|---|---|---|---|
| pre-task-research | knowledge-capture (read only) | blueprint (Phase 1 offer), future start-ticket | log error, no-op |
| | tech-brief (read_only — Priority 2, NEVER dropped) | | |

- **Reads:** `knowledge-capture`'s `.claude-knowledge/` via its read API (with `caller=pre-task-research`); `tech-brief` via sibling-skill invocation with `intent=read_only, caller=pre-task-research`; active workspace for cache check; git state for JIRA ticket-tracker detection and commit fallback; MCP tool list for source availability.
- **Writes:** `extras[research]` in the workspace dossier (or `research.md` under the ad-hoc root); one `auto` decision in auto mode; idempotent `.gitignore` append for `.claude-results/` when ad-hoc.
- **Never reads:** the contents of pages returned by subagents. The parent only sees structured records.

If a sibling isn't installed, mention once and degrade gracefully — never block.

## Anti-patterns

- **Full-text dumps** — drop every prose line a subagent returns; an empty section beats bloat.
- **Re-summarizing subagent output** — the parent validates and concatenates, never paraphrases.
- **Running on trivial requests** — the triviality guard skips them.
- **Re-running within 24h without `fresh=true`** — the cache hit stands unless sources moved.
- **Skipping the interactive question wave** — the wave is load-bearing; auto mode is opt-in, not something to simulate.
- **Early-exit on local-knowledge match** — local is section #1, but external sources still run.
- **Silent-skip on Atlassian auth error** — surface the actionable authenticate message.
- **Mid-line truncation** — whole-record drops only; truncation breaks URLs.
- **Topic-hashing the cache** — workspace + tab existence + age is the cache key, nothing else.
- **Running JIRA with no tracker signal** — JIRA stays gated on ticket-tracker detection; the Atlassian MCP being connected is not a signal.

## Open questions

- Whether commit-fallback should bound by `--since=6.months` (currently unbounded; per-source cap is the limit).
- Whether AWS-docs and MS-Learn subagents should promote to opus for high-stakes paths (auth, payment, infra). Currently sonnet for all source subagents.
- Whether additional MCP-backed sources (cloud marketplace, observability, internal API frameworks) should be first-class sources. Currently out of scope; surface it to the user if they install them.
