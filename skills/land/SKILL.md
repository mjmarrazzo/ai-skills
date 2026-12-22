---
name: land
description: "Takes an open PR from draft to merged. Waits for CI, triages comments left on the draft, marks it ready, triages later bot and human comments, proposes fixes for failed checks, waits for a person's approval where the repo needs one, says what the merge deploys, merges after one yes (or by itself, if the user chose that for the repo), saves notes, deletes the branch and worktree, then offers to move the ticket. Waits up to 7 days. Triggers: \"land it\", \"land the PR\", \"wait for review\", \"see it through\", \"merge when approved\". `ship` loads it after it opens the PR. Not for opening the PR (use ship)."
---

# land

Take the branch's open PR to merged, then clean up. `ship` opens the PR, then loads `land`. `land` does the rest.
The user should never have to ask "did you check CI", "did the bots comment" or "is it marked ready".

`D` and `F` are the dossier CLI and file (see CONVENTIONS.md). Steps that write `F` run only when a dossier exists.
`pr-wait` is `~/.ai-skills/tools/bin/pr-wait`. It polls the PR and exits on the first event that needs you.

These always wait for the user's answer, also in auto mode: comment triage, a fix for a failed check, a ticket change, and the merge unless the repo's merge policy is `auto`.

## 1. Find the context

1. Run `git rev-parse --abbrev-ref HEAD`. On `main` or `master`, stop: "Switch to the PR's branch first."
2. Run `gh auth status`. On failure, show `gh auth login` and stop.
3. Run `gh pr view --json number,url,title,state,isDraft,headRefName,baseRefName`. No PR: stop with "No PR on this branch. Load the `ship` skill first."
   State `CLOSED`: report it and stop.
4. Find the dossier: `F=$(D find)`. Exit 1 means no dossier. Continue without one.
5. Run `git status --porcelain`. If tracked files are dirty, list them and stop.
6. Find the ticket key: `meta.ticket`, else a branch prefix that matches `^[A-Z][A-Z0-9]+-[0-9]+`. No key: commit titles have no prefix.
7. State `MERGED`: go to section 5.
8. Skip this question when the user asked for `land`, when `ship` loaded it, or in auto mode (`~/.ai-skills/CONVENTIONS.md` § Modes). Otherwise ask the user once: "Land PR #<n> '<title>'? I will wait for CI, triage comments with you, mark it ready, triage later comments, and ask before I merge." Options: yes, stop.
   Wait for a clear yes. Silence is not approval.

9. **Merge policy.** Run `~/.ai-skills/tools/bin/merge-policy <owner/repo>`. It prints the policy the user chose for this repo.

   | Policy | Waits for | Then |
   |---|---|---|
   | `team` | checks finished, comments triaged, a person's approval | ask before the merge |
   | `solo` | checks finished, comments triaged | ask before the merge |
   | `auto` | the same as `solo`, and everything clean (4.7) | merge without asking |

   Exit 3 means not set. Ask the user once: "How do PRs merge in <owner/repo>?" Show the three policies. Save the answer: `merge-policy <owner/repo> <policy>`.
   Put `team` first if `gh pr view <n> --json reviewDecision` is not empty, or if `gh api repos/<owner/repo>/collaborators --jq length` is more than 1 or fails. Otherwise put `solo` first. Never recommend `auto`.
   A dossier in auto mode does not choose or change the policy. If nobody can answer, use `team` for this run and do not save it.
   The user can change it at any time ("this repo is solo now"): save the new policy.

## 2. Wait for the next event

1. Set the loop values once:
   - `since` = empty, so comments posted before this run count too
   - `deadline` = 7 days from now (`date -u -v+7d +%Y-%m-%dT%H:%M:%SZ` on macOS, `date -u -d '+7 days' …` on Linux)
   - `seenFail` = empty. If `ship` just showed the user an `external` failure on this HEAD, use the HEAD sha.
2. Run `pr-wait <n> --deadline <deadline> [--since <since>] [--seen-fail <seenFail>] [--no-approval]`. Leave out a flag whose value is empty. Pass `--no-approval` when the policy is `solo` or `auto`.
   If the harness can run a command in the background and wake you when it exits, run it that way with `--timeout 7d`.
   Otherwise run it in the foreground with the default `--timeout 9m`.
3. Read the JSON it prints. Report one line to the user: event, checks, review decision, unresolved threads.
4. Branch on the exit code. A non-zero code names an event. The harness can label the command "failed": that is normal. Only exit 2 is an error.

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

On a draft, `pr-wait` holds comments until CI finishes and bots had 10 quiet minutes. They arrive as one round.

## 3. Act on the event

Each step ends with "go to 2.2". Never set `since` earlier than its current value.

1. **draft-green.** CI is finished, bots had time to post, and comments on the draft are triaged.
   Run `gh pr ready <n>`. Do not ask. Tell the user "marked ready. Waiting for review.". Some bots review only now, or again after each push. Go to 2.2.
2. **checks-failed.** Load `~/.ai-skills/skills/ship/references/ci-triage.md`. Pull logs: `gh run view <run-id> --log-failed`.
   1. Classify each failed check as `real`, `flaky` or `external`. For `real`, reproduce it locally and find the root cause.
   2. Show the evidence, the root cause and the proposal for each check (`ci-triage.md` § Ask before you act).
   3. Ask the user: approve these actions? Options: all, a subset by number, stop. Wait for the answer.
   4. `real`: make the approved fix (section 7), run the repo's tests, commit as `<TICKET>: fix <check name>`, push.
      `flaky`: `gh run rerun <run-id> --failed`, once per check. A second failure makes it `real`.
      `external`, or a failure the user chose to leave: show the link. Set `seenFail` = the event's `head`. It no longer blocks the PR on that commit. The merge question lists it.
   5. After 3 rounds of `real` fixes that are still red, stop and report.
   6. Go to 2.2.
3. **activity.** Look at `items` in the event.
   1. For each person whose latest verdict is `APPROVED`: resolve their threads whose last comment is your posted reply (`~/.ai-skills/skills/pr-review-triage/references/graphql-queries.md` § Resolve a thread).
   2. Every item is an approval with no request in its body and no new thread: skip to step 4.
   3. Otherwise load the `pr-review-triage` skill for PR #<n>. Give it the current `since`. It shows every comment and waits for the user.
      Exception: no thread is new, and every item is a report that asks for nothing (a coverage table). Name each one to the user in one line, and do not ask.
   4. Set `since` = the event's `now`. Go to 2.2.
4. **conflict.** Ask the user: the branch conflicts with `<base>`. Options: merge `<base>` in, rebase (needs a force push), stop.
   1. Merge: `git fetch origin <base> && git merge origin/<base>`. Resolve conflicts, run the repo's tests, commit, push.
   2. Rebase: only on that answer. `git rebase origin/<base>`, run the tests, then `git push --force-with-lease`.
   3. A conflict you cannot resolve with confidence: stop and show the files.
   4. Go to 2.2.

## 4. Merge

The PR meets its merge policy. Collect the facts, then ask once.

1. Run `gh pr view <n> --json title,body,baseRefName,headRefName,headRefOid,mergeStateStatus`. If local HEAD is not `headRefOid`, stop and show the difference.
2. **What the merge deploys.** Read the repo's CI config (for GitHub, `.github/workflows/`) and its deploy docs. Find what a push to `<base>` starts. Name each target, and any gate or manual step before it. Nothing found: say "I found no deploy on merge".
3. **Open checklist items.** List every `- [ ]` line in the PR body. Say which ones the merge itself affects.
4. **Merge method.** Get the allowed ones: `gh repo view --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed`.
   Get the usual one: `git fetch origin <base> && git log -15 --first-parent --format='%h parents=[%p] %s' origin/<base>`. Two parents: merge commit. One parent and a `(#<n>)` suffix: squash. Otherwise: rebase.
5. **Worktree.** `git rev-parse --git-dir` differs from `git rev-parse --git-common-dir`: this is a worktree, at `git rev-parse --show-toplevel`. The main checkout is the parent of the common dir.
6. **Gitignored files.** In a worktree, run `git status --porcelain --ignored`. `git worktree remove` deletes `!!` files without a warning. The dossier's workspace is always saved. List other notes and local config. Leave out dependencies and build output.
7. **Policy `auto`.** Skip the question in step 8 only when all of these are true:
   - The event has at least one check in `checks.pass`, none in `checks.fail`, `unresolved` is 0, and `changesRequested` is empty.
   - The PR body has no open checklist item, and triage left no row failed or unanswered.
   - Step 1 found no difference.

   Then save every note from step 6, use the usual method, and go to step 9. Anything else: ask, and say what stopped the automatic merge.
8. Tell the user, in this order: who approved or that the policy needs no approval, who still asks for changes, what the merge deploys, the open checklist items, threads still open, checks still red. Leave out an empty item.
   Then ask: "Merge PR #<n> '<title>' into <base>, save <notes>, then delete branch <branch> (local and origin) and the worktree <path>?" Options: the usual method first, the other allowed methods, do a checklist item first, stop.
   Leave out the worktree and notes parts when there are none. Always wait for the answer, also when the dossier is in auto mode.
9. Merge the exact commit you checked: `gh pr merge <n> --<merge|squash|rebase> --match-head-commit <headRefOid>`. Do not pass `--delete-branch`: section 5 deletes the branch.
10. If the merge fails (branch protection, merge queue, required check, new commit), show the error. Then go to 2.2, or stop if the error names a setting only a person can change.
11. Get the merge sha: `gh pr view <n> --json mergeCommit --jq .mergeCommit.oid`.

## 5. Clean up

Run this section only when `gh pr view <n> --json state --jq .state` prints `MERGED`.
If section 4 did not merge the PR (someone else did), do 4.5 and 4.6. Then ask once before you delete the branch and the worktree.

1. With a dossier: `D merged F <merge-sha>`, then `D build F`.
2. Save the notes before you remove the worktree. Copy the dossier's workspace, if git ignores it, and the files the user chose. Use the same relative path in the main checkout.
   If the target exists, do not overwrite it: ask. Run `diff -r <source> <target>`. A difference: stop.
3. Delete the remote branch if it still exists: `git ls-remote --exit-code --heads origin <branch> && git push origin --delete <branch>`.
4. With a worktree: `git -C <main> worktree remove <path>`. If it refuses (dirty files), stop and list them. Never pass `--force`.
   If the main checkout is clean and already on `<base>`: `git -C <main> pull --ff-only`. Otherwise leave it on its branch and say so.
   Without a worktree: `git switch <base> && git pull --ff-only`.
5. Delete the local branch: `git -C <main> branch -D <branch>`. A squash merge needs `-D`. Step 4.1 proved the branch has no unpushed commit. If you skipped 4.1, compare the local branch with the PR's `headRefOid` first.
6. Tell the user the worktree path is gone, and where the notes are. Their shell must `cd <main>`.

## 6. Ticket

Only when section 1 found a ticket key.

1. Read the ticket with the session's ticket tool: its status, its assignee, and the statuses it can move to now. No tool: say so and skip this section.
2. Ask the user: "Should I move <key>, and to whom?" Show the current status and assignee. Options: each available status, leave it. Take the assignee from the answer.
3. Look up the person the user names. More than one match: ask which one.
4. Make only the change the user chose. Read the ticket again and report its status and assignee.

## 7. Rules for any code change

1. Load the `fdm` skill before you edit code.
2. Fix the root cause. Do not weaken, skip or disable a test or a CI job.
3. For a fix larger than one file, launch the `implementer` agent with the failing command, its output, and the files.
4. After each commit, check that `git rev-parse HEAD` changed. A hook can reject a commit while the script continues. Never use `--no-verify`.
5. After each push, check that `git ls-remote origin refs/heads/<branch>` prints the HEAD sha. Only then name that sha in a reply or a report.

## 8. Report

At most 6 lines: PR URL, merge sha and method, what the merge deploys if you did not ask first, threads triaged, CI fixes, which cleanup steps ran and which it skipped, the ticket's state. Name each checklist item that is still open.
