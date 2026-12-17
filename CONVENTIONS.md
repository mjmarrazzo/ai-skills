# Skill conventions

Every skill, agent and doctrine file in this repo follows these rules. They make one text run in Claude Code and in OpenCode, on Claude, GPT or Gemini models.

## Layout

```
doctrine/AGENTS.md        rules for every session. Harnesses point at this file; nothing copies it.
skills/<name>/SKILL.md    one skill. Depth goes in skills/<name>/references/*.md.
agents/<name>.md          one subagent: neutral frontmatter + system prompt. install.mjs makes the harness files.
models.json               tier -> model, per harness. The only place a model name appears.
tools/dossier/            the dossier CLI and viewer.
tools/bin/                small scripts skills call (parse-result, second-opinion, pr-wait).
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

## Human in the loop

- Interactive by default. Auto mode is opt-in, from the user's own words.
- An approval names the exact revision ("plan v2 approved"). Silence or "no comments" is not approval.
- One approval per gate. Do not stack extra questions on top of a gate.

## Code

Every code task applies the `fdm` skill. IO lives only at the edges: the handler for an API, and load functions, event handlers and fetching stores for a frontend. Business logic is pure functions with unit tests that use no mocks or fakes. Playwright or REST Assured e2e tests cover the IO.

## Writing

Follow the writing rules in `doctrine/AGENTS.md`, both in the skill text and in what a skill tells an agent to write.
