---
name: land
description: "Takes an open PR from draft to merged. Marks it ready when CI is green, triages bot and human review comments, fixes failed checks, waits for an approval, merges after one yes, then deletes the branch and worktree. Waits up to 7 days. Triggers: \"land it\", \"land the PR\", \"wait for review\", \"see it through\", \"merge when approved\". Not for opening the PR (use ship)."
---

# land

Take the branch's open PR to merged, then clean up. `ship` opens the PR. `land` does the rest.

`D` and `F` are the dossier CLI and file (see CONVENTIONS.md). Steps that write `F` run only when a dossier exists.
`pr-wait` is `~/.ai-skills/tools/bin/pr-wait`. It polls the PR and exits on the first event that needs you.

## 1. Find the context

1. Run `git rev-parse --abbrev-ref HEAD`. On `main` or `master`, stop: "Switch to the PR's branch first."
2. Run `gh auth status`. On failure, show `gh auth login` and stop.
3. Run `gh pr view --json number,url,title,state,isDraft,headRefName,baseRefName`. No PR: stop with "No PR on this branch. Load the `ship` skill first."
   State `MERGED`: go to section 5. State `CLOSED`: report it and stop.
4. Find the dossier: `F=$(D find)`. Exit 1 means no dossier. Continue without one.
5. Run `git status --porcelain`. If tracked files are dirty, list them and stop.
6. Find the ticket key: `meta.ticket`, else a branch prefix that matches `^[A-Z][A-Z0-9]+-[0-9]+`. No key: commit titles have no prefix.
7. Auto mode is on only when the user said "auto" or `--auto`. It skips the merge question in section 4. Every other approval stays.
8. Ask the user once: "Land PR #<n> '<title>'? I will mark it ready when CI is green, triage review comments, and ask before I merge." Options: yes, stop.
   In auto mode, say "merge without asking" in place of "ask before I merge". Wait for a clear yes. Silence is not approval.

## 2. Wait for the next event

1. Set the loop values once:
   - `since` = the current UTC time (`date -u +%Y-%m-%dT%H:%M:%SZ`)
   - `deadline` = 7 days from now (`date -u -v+7d +%Y-%m-%dT%H:%M:%SZ` on macOS, `date -u -d '+7 days' …` on Linux)
   - `seenFail` = empty
2. Run `pr-wait <n> --since <since> --deadline <deadline> [--seen-fail <seenFail>]`.
   If the harness can run a command in the background and wake you when it exits, run it that way with `--timeout 7d`.
   Otherwise run it in the foreground with the default `--timeout 9m`.
3. Read the JSON it prints. Report one line to the user: event, checks, review decision, unresolved threads.
4. Branch on the exit code:

| Exit | Event | Go to |
|---|---|---|
| 13 | `draft-green` | 3.1 |
| 10 | `checks-failed` | 3.2 |
| 11 | `activity` | 3.3 |
| 12 | `conflict` | 3.4 |
| 0 | `ready` | section 4 |
| 20 | `closed` | merged: section 5. Closed without merge: report and stop. |
| 30 | `timeout` | 2.2 with the same values |
| 31 | `deadline` | report "still open after 7 days", the PR URL and its state. Stop. |
| 2 | error | show the error. Stop. |

## 3. Act on the event

Each step ends with "go to 2.2". Never set `since` earlier than its current value.

1. **draft-green.** Run `gh pr ready <n>`. Tell the user "marked ready. Waiting for review.". Go to 2.2.
2. **checks-failed.** Load `~/.ai-skills/skills/ship/references/ci-triage.md`. Pull logs: `gh run view <run-id> --log-failed`.
   1. Classify each failed check as `real`, `flaky` or `external`. Cite the log line.
   2. Ask the user: approve these actions? Options: all, a subset by number, stop.
   3. `real`: fix it (section 6), commit as `<TICKET>: fix <check name>`, run the repo's tests, `git push`.
      `flaky`: `gh run rerun <run-id> --failed`, once per check. A second failure makes it `real`.
      `external`: show the check's link. Set `seenFail` = the event's `head`, so the same failure does not fire again.
   4. After 3 rounds of `real` fixes that are still red, stop and report.
   5. Go to 2.2.
3. **activity.** Look at `items` in the event.
   1. Every item is a review with state `APPROVED`: set `since` = the event's `now`. Go to 2.2.
   2. Otherwise load the `pr-review-triage` skill for PR #<n>. It has its own approval.
   3. When it finishes, set `since` = the event's `now`. Go to 2.2.
4. **conflict.** Ask the user: the branch conflicts with `<base>`. Options: merge `<base>` in, rebase (needs a force push), stop.
   1. Merge: `git fetch origin <base> && git merge origin/<base>`. Resolve conflicts, run the repo's tests, commit, `git push`.
   2. Rebase: only on that answer. `git rebase origin/<base>`, run the tests, then `git push --force-with-lease`.
   3. A conflict you cannot resolve with confidence: stop and show the files.
   4. Go to 2.2.

## 4. Merge

1. Run `gh pr view <n> --json title,baseRefName,headRefName,mergeStateStatus`.
2. Find the worktree. `git rev-parse --git-dir` differs from `git rev-parse --git-common-dir`: this is a worktree, at `git rev-parse --show-toplevel`. The main checkout is the parent of the common dir.
3. Ask the user: "Merge PR #<n> '<title>' into <base>, then delete branch <branch> (local and origin) and the worktree <path>?" Options: squash, merge commit, rebase, stop.
   Leave out the worktree part when there is none. In auto mode, do not ask. Use squash.
   With a dossier, record it: `D add F decisions '{"id":"d-auto-merge","kind":"auto","phase":"execution","title":"Merge without asking","decision":"squash-merged PR #<n>","why":"the user started land in auto mode","reversible":"costly","status":"accepted"}'`.
4. Merge: `gh pr merge <n> --squash` (or `--merge`, `--rebase`). Do not pass `--delete-branch`: section 5 deletes the branch.
5. If the merge fails (branch protection, merge queue, required check), show the error. Then go to 2.2, or stop if the error names a setting only a person can change.
6. Get the merge sha: `gh pr view <n> --json mergeCommit --jq .mergeCommit.oid`.

## 5. Clean up

Run this section only when `gh pr view <n> --json state --jq .state` prints `MERGED`.

1. With a dossier: `D merged F <merge-sha>`, then `D build F`.
2. Delete the remote branch if it still exists: `git ls-remote --exit-code --heads origin <branch> && git push origin --delete <branch>`.
3. Worktree: `git -C <main> worktree remove <path>`. If it refuses (dirty files), stop and list them. Never pass `--force`.
4. In the main checkout, if it is clean: `git -C <main> switch <base> && git -C <main> pull --ff-only`. Not clean: skip and say so.
5. Delete the local branch: `git -C <main> branch -D <branch>`. A squash merge needs `-D`. The PR state is `MERGED`, so no work is lost.
6. Tell the user the worktree path is gone. Their shell must `cd <main>`.

## 6. Rules for any code change

1. Load the `fdm` skill before you edit code.
2. Fix the root cause. Do not weaken, skip or disable a test or a CI job.
3. For a fix larger than one file, launch the `implementer` agent with the failing command, its output, and the files.

## 7. Report

At most 5 lines: PR URL, merge sha and method, threads triaged, CI fixes, which cleanup steps ran and which it skipped.
