---
name: build
description: "Runs an approved dossier plan task by task. Launches the implementer per task and reviews gated or risky tasks. It records status and deviations in the dossier, debugs failures to root cause, and runs the final checks. Triggers: \"build it\", \"execute the plan\", \"implement the plan\", \"run the plan\", \"continue the build\". Not for writing the plan (use spec) or opening the PR (use ship)."
---

# build

`build` turns the plan in `dossier.json` into commits, one task at a time. The dossier holds all progress. To recover from a crash, run `build` again.

All code follows the `fdm` skill. Put IO only at the edges. Put business logic in pure functions. Write unit tests with no mocks or fakes. Use e2e tests for the IO. The `implementer` agent loads `fdm` itself. Load it yourself when you write code inline.

`D` is `node ~/.ai-skills/tools/dossier/dossier.mjs`. `F` is the absolute path of the workspace's `dossier.json`.

## Setup

1. Find `F`: the path the user named, else `F=$(D find)`.
2. Run `D status F`. If it prints `plan: not written`, stop. Tell the user to load the `spec` skill.
3. Read the task list: `D get F plan.latest.blocks`. Note the plan revision `v`, the task count, and each task's `kind` and `gate`.
4. Run `git branch --show-current`. If it prints `main`, `master` or `develop`, you need a new branch. Name it `<TICKET>/<short-name>` when `meta.ticket` has a value.
5. Offer isolation if a task has `kind` `migration` or `infra`, a task has `gate` `live`, or `git status --porcelain` prints anything. Ask the user: run in a git worktree? Options: yes, no.
6. On no: if step 4 needs a new branch, run `git checkout -b <branch>`.
7. On yes: create the worktree. Use `HEAD` as the base when the current branch already holds work for this plan. Otherwise use `origin/<default branch>`.
   ```
   git fetch origin
   git worktree add "../$(basename "$PWD")-<short-name>" -b <branch> <start point>
   ```
   Do every later step in the worktree path. Keep `F` as the absolute path in the original checkout. `.claude-plans/` does not exist in the worktree. Install dependencies there fresh (`npm ci`, `pnpm install`, `go mod download`, `./gradlew build -x test`, as the lockfile says). Never symlink `node_modules`, `.venv` or `target`. If the install fails, stop and show the output.
8. Run `D set F meta.branch <branch>`.
9. Pick the mode. With 1 or 2 tasks, run them inline (step 17). With 3 or more, launch the `implementer` agent per task. The user can override either way.

## Approve

10. If `meta.approvals` has no entry for the latest plan, ask the user: approve plan v<N> (<count> tasks)? Options: yes, no. Only an answer that approves this revision counts. Silence is not approval.
    If the user approved the plan and `meta.status` is `needs-you` (a gate stop), ask: continue the build? Options: yes, no.
11. On yes, run `D approve F plan v<N>` (first approval) or `D set F meta.status executing` (continue). In auto mode (the user asked for it in their own words), record each question you would have asked as an `auto` decision instead (GUIDE.md § Decisions).

## Loop

Never edit the plan. Never re-run a failing command without a change first. Never mark a failed check as passed.

12. Run `D next-task F`. Read `state` from the JSON.
   - `complete`: go to step 26.
   - `blocked`: show `reason` and the `blocked` ids to the user. Stop.
   - `waiting` with a `live` task: show the task title and `gateReason`. Ask the user: run live task <id> now? Options: yes, no. On yes, run `D set F meta.status executing`, then `D next-task F --go <id>`.
   - `waiting` for another reason: show `reason`. Stop until the user acts.
   - `ready`: go to step 13.
13. On the first `ready`, record the mode: `D set F execution.mode subagent-per-task` or `D set F execution.mode inline`.
14. If the JSON has `resumed: true`, run `git log --oneline -10` and look for a commit with the task id. If the commit exists and `task.verify.command` passes, go to step 21 with that sha. Otherwise redo the task.
15. Run `git rev-parse HEAD`. Keep the output as `<start>`.
16. For the agent mode, launch the `implementer` agent with:
   - the `task` JSON and the `implements` JSON from step 12, verbatim.
   - the repo path (the worktree path if you made one).
   - the command `task.verify.command` and the expected result `task.verify.expect`.
   - the commit prefix: `meta.ticket` if set, else the workspace directory name.
17. For the inline mode, do the implementer's steps yourself. Read the listed files. Load `fdm`. For a `pure` task, write failing unit tests first. Write the code. Run `task.verify.command`. Fix until it passes (at most 3 attempts). Commit as `<prefix>: <task id> <task title>`.
18. Read the result block at the end of the implementer's answer. If the block is missing or malformed, treat the status as `failed`.
19. Re-run `task.verify.command` yourself. Do not trust a reported pass. If it fails, treat the status as `failed`.
20. Act on the status:
   - `done`: go to step 21.
   - `blocked`: run `D done F <id> --blocked "<SUMMARY>"`. Show the summary to the user. Stop.
   - `failed`: load `references/debugging.md` and follow it once for this task. If it ends with a committed fix, go to step 21. If not, run `D done F <id> --blocked "<root-cause report, one line>"` and stop.
21. Review when the task has `gate` `review` or `eyes`, or `kind` `migration` or `infra`, or it changes a path that contains `auth`, `session`, `token`, `crypto` or `secret`. Launch the `reviewer` agent with: "Review a diff", the repo path, base commit `<start>`, and the task's `contract`, `preserve` and `tests` as the acceptance criteria.
   - No `[high]` findings: go to step 22.
   - `[high]` findings: launch the `implementer` again with the step 16 inputs plus the findings verbatim. Then review once more. If a `[high]` finding remains, run `D done F <id> --blocked "<finding>"` and stop.
   - List `[medium]` and `[low]` findings to the user at the next stop. Do not fix them unasked.
22. Get the sha: `git rev-parse HEAD`. Run `D done F <id> --commit <sha>`.
23. Record each `DEVIATION: planned X, did Y, because Z` line from NOTES, and each difference the reviewer found. Write the JSON to a file in the workspace, then run `D add F execution.deviations @<file>`. Fields:
   - `id` `dev-<short-name>`, `task` the task id, `planned`, `actual`, `why`.
   - `kind`: `api-mismatch`, `version`, `scope`, `blocked` or `other`.
   - `impact`: `none`, `follow-up` (add `followUp`) or `spec-change`. A small deviation is still a deviation.
24. If `stopAfter` was `true` in step 12, run `D build F --open`. Tell the user what to check (the `gateReason`). Stop. The user continues by running `build` again. Step 10 asks again.
25. Go to step 12.

## Finish

26. Run each distinct `verify.command` from the plan's tasks. Also run the repo's full test and lint commands from the repo's AGENTS.md (or CLAUDE.md), or from the build file.
27. Record each check: `D add F execution.verification '{"name":"<name>","command":"<cmd>","result":"pass"}'`. Use `fail` with a `detail` line when it fails. If a check fails, load `references/debugging.md` and fix it before you continue.
28. Run `git status --porcelain`. It must print nothing. Commit or discard leftover files with the user's approval.
29. Run `D set F execution.finished <YYYY-MM-DD>`, then `D build F --open`.
30. Report in at most 5 lines: tasks done of total, deviations by impact, open findings, and the worktree path if you made one. End with: "Next: load the `ship` skill to open the PR."
31. Do not remove a worktree. Give the command `git worktree remove <path>` only when the user asks to clean up.
