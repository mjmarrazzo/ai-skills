---
name: build
description: "Runs an approved dossier plan task by task. Launches the implementer per task and reviews gated or risky tasks. It records status and deviations in the dossier, debugs failures to root cause, and runs the final checks. Triggers: \"build it\", \"execute the plan\", \"implement the plan\", \"run the plan\", \"continue the build\". Not for writing the plan (use spec) or opening the PR (use ship)."
---

# build

`build` turns the plan in `dossier.json` into commits, one task at a time. The dossier holds all progress. To recover from a crash, run `build` again.

All code follows the `fdm` skill. Put IO only at the edges. Put business logic in pure functions. Write unit tests with no mocks or fakes. Use e2e tests for the IO. The `implementer` agent loads `fdm` itself. Load it yourself when you write code inline.

`D` is `node ~/.ai-skills/tools/dossier/dossier.mjs`. `F` is the absolute path of the workspace's `dossier.json`.
`D get` on a missing path exits 2 and prints `not set` or `nothing at`. Treat that as "absent", not as a failure.

## Setup

1. Find `F`: the path the user named, else `F=$(D find)`.
2. Run `D status F`. If it prints `plan: not written`, stop. Tell the user to load the `spec` skill.
3. Read the task list: `D get F plan.latest.blocks`. Note the plan revision `v`, the task count, and each task's `kind` and `gate`.

## Approve

Do these steps before you create a branch or a worktree. Modes and the review loop: `~/.ai-skills/CONVENTIONS.md` § Modes, § Review loop.

4. Run `D get F meta.approvals`. Look for an entry with `section` `plan` and `v` equal to the latest plan revision.
   - Absent: ask the user: approve plan v<N> (<count> tasks)? Options: approve plan v<N>, no.
   - Only an answer that approves this revision counts. Silence is not approval.
   - On approve: run `D approve F plan v<N>`. On no: stop.
   - Auto mode: do not ask. Run `D approve F plan v<N> --by auto`.
5. Run `D get F meta.status`. If it prints `needs-you` (a stop after a gate), ask the user one question: continue the build? Options: yes, no.
   On yes: run `D resume F`. On no: stop. "Continue" never approves a live task (step 14).
   If it prints `planning` (a revise moved a run in progress back), do not run `D resume`. Tell the user: approve the new foundation, spec and plan revisions, then approve the plan again. Stop. The user approves them with the `spec` skill, then runs `build` again.

## Branch

6. Run `git branch --show-current`. If it prints `main`, `master` or `develop`, you need a new branch. Name it `<TICKET>/<short-name>` when `meta.ticket` has a value.
7. Offer isolation if a task has `kind` `migration` or `infra`, a task has `gate` `live`, or `git status --porcelain` prints anything. Ask the user: run in a git worktree? Options: yes, no.
8. On no: if step 6 needs a new branch, run `git checkout -b <branch>`.
9. On yes: create the worktree. Use `HEAD` as the base when the current branch already holds work for this plan. Otherwise use `origin/<default branch>`.
   ```
   git fetch origin
   git worktree add "../$(basename "$PWD")-<short-name>" -b <branch> <start point>
   ```
   Do every later step in the worktree path. Keep `F` as the absolute path in the original checkout. `.claude-plans/` does not exist in the worktree. Install dependencies there fresh (`npm ci`, `pnpm install`, `go mod download`, `./gradlew build -x test`, as the lockfile says). Never symlink `node_modules`, `.venv` or `target`. If the install fails, stop and show the output.
10. Run `D set F meta.branch <branch>`.
    Remember the worktree path as `<worktree>`. The first `D next-task` call (step 12) binds the run to it.
11. Pick the mode. With 1 or 2 tasks, run them inline (step 19). With 3 or more, launch the `implementer` agent per task (step 18). The user can override either way.
    In auto mode, record steps 7 and 11 as `auto` decisions instead of asking (GUIDE.md § Decisions).

## Loop

Never edit the plan. Never re-run a failing command without a change first. Never mark a failed check as passed.

12. Run `D next-task F`. When you made a worktree, add `--repo <worktree>` on the first call only (it binds the run to that path). Read `state` from the JSON.
   - `complete`: go to step 28.
   - `blocked`: show `reason` and the `blocked` ids to the user. Stop.
   - `waiting` with a `task` whose `gate` is `live`: go to step 14.
   - `waiting` because the plan is not approved: go to step 4. Because of a stop: go to step 5.
   - `ready`: go to step 13.
13. On the first `ready`, record the mode: `D set F execution.mode subagent-per-task` or `D set F execution.mode inline`. Go to step 15.
14. A live task needs its own approval, also after a crash. Show the task id, title and `gateReason`.
    Ask the user: run live task <id> "<title>" now? Options: run <id>, stop.
    Only an answer to this question counts. An earlier "yes" or "continue" does not. On run: `D next-task F --go <id>`, then go to step 13. On stop: stop.
15. If the JSON has `resumed: true`, run `git log --oneline -10` and look for a commit with the task id.
   - Found: set `<start>` to the output of `git rev-parse <sha>^`. Run step 20. On a pass, go to step 22.
   - Not found, or step 20 fails: redo the task from step 16.
16. Run `git rev-parse HEAD`. Keep the output as `<start>`.
17. Run step 18 in agent mode, or step 19 in inline mode.
18. In agent mode, launch the `implementer` agent with:
   - the `task` JSON and the `implements` JSON from step 12, verbatim.
   - the repo path (the worktree path if you made one).
   - the command `task.verify.command` and the expected result `task.verify.expect`.
   - the commit prefix: `meta.ticket` if set, else the workspace directory name.
   Save the agent's answer to a file and run `parse-result < <file>`. Use its JSON `status` and `commit`. Exit 1 means `failed`. Go to step 20.
19. In inline mode, do the implementer's steps yourself. Read the listed files. Load `fdm`. For a `pure` task, write failing unit tests first. Write the code. Run `task.verify.command`. Fix until it matches `task.verify.expect` (at most 3 attempts). Commit as `<prefix>: <task id> <task title>`.
    Do not look for a result block. The status is `done` if you committed a passing change, `blocked` if a fact outside the code stops you, else `failed`.
20. Run the check yourself. Do not trust a reported pass. Run `task.verify.command`. Compare the output with `task.verify.expect`.
    A pass needs exit code 0 and output that matches `expect`. Anything else makes the status `failed`.
21. Act on the status:
   - `done`: go to step 22.
   - `blocked`: run `D done F <id> --blocked "<SUMMARY>"`. Show the summary to the user. Stop.
   - `failed`: load `references/debugging.md` and follow it once for this task. If it ends with a committed fix that passes step 20, go to step 22. If not, run `D done F <id> --blocked "<root-cause report, one line>"` and stop.
22. Review when the task has `gate` `review` or `eyes`, or `kind` `migration` or `infra`, or it changes a path that contains `auth`, `session`, `token`, `crypto` or `secret`. Otherwise go to step 24.
    Launch the `reviewer` agent with: "Review a diff", the repo path, base commit `<start>`, and the task's `contract`, `preserve` and `tests` as the acceptance criteria.
23. Save the agent's answer to a file and run `parse-result < <file>`. Exit 1, or a `status` other than `done`, is a failed review, never a clean one.
   - Run the review loop (CONVENTIONS.md § Review loop). Fix with the step 18 inputs plus the findings verbatim, or inline. Run step 20 after each fix.
   - A second failed review: run `D done F <id> --blocked "review failed twice"` and stop.
   - An open `[high]` at the cap in auto mode: run `D done F <id> --blocked "<finding>"` and stop.
   - List `[low]` findings to the user at the next stop. Do not fix them unasked.
24. Get the sha: `git rev-parse HEAD`. Run `D done F <id> --commit <sha>`.
25. Record each `DEVIATION: planned X, did Y, because Z` line from NOTES, and each difference the reviewer found. Write the JSON to a file in the workspace, then run `D add F execution.deviations @<file>`. Fields:
   - `id` `dev-<short-name>`, `task` the task id, `planned`, `actual`, `why`.
   - `kind`: `api-mismatch`, `version`, `scope`, `blocked` or `other`.
   - `impact`: `none`, `follow-up` (add `followUp`) or `spec-change`. A small deviation is still a deviation.
26. If `stopAfter` was `true` in step 12, run `D build F --open`. Tell the user what to check (the `gateReason`). Stop.
    The user continues by running `build` again. Step 5 asks once.
27. Go to step 12.

## Finish

28. Run `git rev-parse HEAD`. Keep the output as `<head>`.
29. Run each distinct `verify.command` from the plan's tasks. Compare each output with its `verify.expect`. Also run the repo's full test and lint commands from the repo's AGENTS.md (or CLAUDE.md), or from the build file.
30. Record each check with the sha it ran on: `D add F execution.verification '{"name":"<name>","command":"<cmd>","result":"pass","detail":"at <head>"}'`.
    Use `fail` and put the first failing line in `detail` when it fails. Then load `references/debugging.md` and commit a fix.
31. If `git rev-parse HEAD` no longer prints `<head>`, go to step 28. Evidence counts only for the sha it ran on.
32. Run `git status --porcelain`. It must print nothing. Commit or discard leftover files with the user's approval. A new commit sends you back to step 28.
33. Run `D set F execution.finished <YYYY-MM-DD>`, `D set F meta.status done`, then `D build F --open`.
34. Report in at most 5 lines: tasks done of total, deviations by impact, open findings, and the worktree path if you made one. End with: "Next: load the `ship` skill to open the PR."
35. Do not remove a worktree. Give the command `git worktree remove <path>` only when the user asks to clean up.
