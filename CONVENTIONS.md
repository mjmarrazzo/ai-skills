# Skill conventions

Every skill, agent and doctrine file in this repo follows these rules. They make one text run in Claude Code and in OpenCode, on Claude, GPT or Gemini models.

## Layout

```
doctrine/AGENTS.md        rules for every session. Harnesses point at this file; nothing copies it.
skills/<name>/SKILL.md    one skill. Depth goes in skills/<name>/references/*.md.
agents/<name>.md          one subagent: neutral frontmatter + system prompt. install.mjs makes the harness files.
models.json               tier -> model, per harness. The only place a model name appears.
tools/dossier/            the dossier CLI and viewer.
tools/bin/                small scripts skills call (parse-result, second-opinion, pr-wait, merge-policy).
tools/pr-wait/            pr-wait's pure decision logic and its tests.
install.mjs               links everything into ~/.ai-skills, ~/.claude, ~/.config/opencode.
```

Installed paths that skills may use:

| Name in skill text | Path |
|---|---|
| `D` | `node ~/.ai-skills/tools/dossier/dossier.mjs` |
| `F` | the workspace's `dossier.json` |
| `parse-result` | `~/.ai-skills/tools/bin/parse-result` |
| `second-opinion` | `~/.ai-skills/tools/bin/second-opinion` (runner set by the user, in `~/.ai-skills-data/config.json`) |
| `pr-wait` | `~/.ai-skills/tools/bin/pr-wait` (blocks until a PR needs action; exit code names the event) |
| `merge-policy` | `~/.ai-skills/tools/bin/merge-policy` (`team`, `solo` or `auto` per repo, set by the user, in `~/.ai-skills-data/config.json`) |
| tech briefs | `~/.ai-skills-data/tech-briefs/` |

## Harness-neutral wording

Never name a harness tool, a model, or a harness path. Use these phrases:

| Need | Write | Never write |
|---|---|---|
| Ask the person | "Ask the user: <one question>. Options: a, b, c." | AskUserQuestion, `question` tool |
| Run a subagent | "Launch the `<agent>` agent with: <inputs>." | Agent, Task, subagent_type, SendMessage, fork |
| Use another skill | "Load the `<skill>` skill." | Skill tool, `caller=` |
| Track progress | the dossier (`D next-task`, `D done`) | TodoWrite, todo lists |
| Model choice | the agent's tier (in `agents/<name>.md`) | opus, sonnet, haiku, fable, gpt-*, sol, terra |
| Rules file | "the repo's AGENTS.md (or CLAUDE.md)" | CLAUDE.md alone |
| External system | "the Jira tool, if the session has one" | `mcp__…` names |
| Paths | the names in the table above | `~/.claude/…`, `${CLAUDE_PLUGIN_ROOT}` |

Subagents are stateless. Give each one everything it needs in its launch text. Never plan to resume one.

Some harnesses have no subagents (Codex). There, "Launch the `<agent>` agent" means: read `~/.ai-skills/agents/<agent>.md` and do that work inline, then write the same result block.

## Skill shape

- Frontmatter: `name`, `description`. The description is at most 400 characters: what it does, the trigger phrases, one "Not for …" line. No overlap with another skill's triggers.
- `SKILL.md` is at most 150 lines. Put depth in `references/`, and name the step that loads each reference.
- The body is a numbered checklist. Each step has one action, the exact command where there is one, and the condition that stops or branches. Do not put rules only in tables, diagrams or "anti-pattern" lists.
- Use one word for one thing. A status is always `done`, `blocked` or `failed`, never `OK`, `DONE` or `success`.
- State lives in the dossier and goes through `D`. Never edit `dossier.json` by hand.
- Rules that code can check belong in the CLI or a script, not in prose.

## Worker results

Every agent ends its answer with this block and nothing after it:

```
STATUS: done | blocked | failed
COMMIT: <sha or none>
SUMMARY: <one sentence>
NOTES: <optional, max 5 lines>
```

The caller never reads the block by eye. It runs `parse-result < <answer-file>`, which accepts any layout (one line, bold keys, code fences) and prints JSON. Exit 1 means `failed`.

## Modes

One switch, the same dossier either way: `meta.oversight`. `auto` means unattended. Any other value, or no dossier, means human-driven. Human-driven is the default.

Human-driven:
- An approval names the exact revision ("plan v2 approved"). Silence or "no comments" is not approval.
- One approval per gate. Do not stack extra questions on top of a gate.

Auto:
1. Turn it on only from the user's own words ("auto", "unattended", "don't ask"). An orchestrator's launch text counts when it says the user asked for it.
   Run `D mode F auto --reason "<their words>"`, or pass `--oversight auto` to `D init`. Without a dossier, auto lasts for this run only.
2. At each "Ask the user" step, take the first option, unless the step names its auto choice. Record the choice as an `auto` decision (`D add F decisions`, GUIDE.md § Decisions).
3. Approve with `D approve F <section> v<N> --by auto`. The CLI records the pending `auto` decision itself.
4. A `review` or `eyes` gate does not stop an auto run. The CLI records each one as an `auto` decision.
5. Auto never skips these. Each one stops the run: a `live` task (`next-task --go` needs a person), a failed test after the retries, a dirty tree, a rejected push, a force push, a table scan.
6. Auto never answers these for the user. Show the proposal and wait: triage of PR comments, a fix for a failed CI check, a ticket change, a merge. Only a repo's merge policy `auto`, which the user sets, lets `land` merge without asking.

## Review loop

Every review of a diff or a dossier section runs at most 2 rounds.

1. Round 1: review. Fix every `high` and `medium` finding.
2. Stop when a round has no `high` and no `medium` findings.
3. Round 2: review the fixed version. Fix `high` and `medium` findings again.
4. Findings still `high` or `medium` after round 2 hit the cap. Record decision `d-review-cap-<target>` with the cap (2) and the open findings in `decision`.
   - Human-driven: ask the user: ship as is, one more round, stop.
   - Auto: open `medium` findings continue. An open `high` finding stops the run (`blocked`).
5. List `low` findings. Never run a round for them.
6. A failed review (no valid result block) is not a round. Run it once more. A second failure stops the run.

## Code

Every code task applies the `fdm` skill. IO lives only at the edges: the handler for an API, and load functions, event handlers and fetching stores for a frontend. Business logic is pure functions with unit tests that use no mocks or fakes. Playwright or REST Assured e2e tests cover the IO.

## Writing

Follow the writing rules in `doctrine/AGENTS.md`, both in the skill text and in what a skill tells an agent to write.
