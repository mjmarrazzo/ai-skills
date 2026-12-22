# ai-skills

Engineering skills that run in Claude Code and OpenCode, on Claude, GPT and Gemini models.

## Install

```bash
node install.mjs
```

The installer links skills into `~/.claude/skills` (OpenCode reads it too) and `~/.codex/skills`. It points each harness's rules file at `doctrine/AGENTS.md`: as a symlink when the file is empty, otherwise as one appended line. It generates the agents for both harnesses from `agents/`, and links `doctrine/AGENTS.md` into `~/.config/opencode/`. Rerun it after any change to `agents/` or `models.json`.

## Flow

| Step | Skill | Output |
|---|---|---|
| Plan | `spec` | an approved `dossier.json` with its HTML page |
| Code | `build` | one commit per task, with progress, deviations and checks in the dossier |
| PR | `ship` | gates run, review done, draft PR open, CI green, then `land` starts (`--draft` stops here) |
| Merge | `land` | draft comments triaged, marked ready, later comments triaged, CI kept green, merged after one yes (`merge-policy` sets this per repo), notes saved, branch and worktree removed, ticket move offered |
| Review comments | `pr-review-triage` | fixes, plus a reply on each thread (`land` loads it) |

Loaded as needed: `fdm` (all code), `api-builder` and `data-model-builder` (the foundation), `research` (tech briefs and pre-task research), `plain` (plain-English rewrites). `claude-usage` is for the Claude Code subscription only.

## Pieces

- `CONVENTIONS.md`: how to write a skill or an agent. Read it before you change one.
- `doctrine/AGENTS.md`: the rules for every session.
- `agents/`: `implementer`, `reviewer`, `researcher`, `editor`. Each agent has a tier, and `models.json` maps the tier to a model in each harness.
- `tools/dossier/`: the dossier CLI and viewer. See `tools/dossier/GUIDE.md`.
- `tools/bin/second-opinion`: a review on another vendor's model. You pick the CLI once (`second-opinion --set runner=opencode|codex|claude|custom model=<id>`). The choice is saved in `~/.ai-skills-data/config.json`.
- `tools/bin/merge-policy`: how PRs merge in each repo. `team` waits for an approval, `solo` does not, `auto` also merges without asking. `land` asks once per repo.

To bring back a deleted skill, check it out from its last commit: `git log --diff-filter=D --name-only`.
