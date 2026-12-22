---
name: ship
description: "Takes finished work on a branch to a draft PR, keeps CI green, then loads land to see it through. Runs the repo's gates and an independent review, opens the PR with gh, triages failed checks. `--local`: gates and review only, no push. `--draft`: stop at the draft. Triggers \"ship it\", \"open the PR\", \"make the PR\", \"ready for review\", \"run the checks\", \"is this ready\", \"CI is failing\". Not for PR review comments (pr-review-triage) or merging (use land)."
---

# ship

Take finished work to a draft PR and keep its CI green. Then load `land`, which takes it to merged. `ship` itself never merges.

Draft mode: the user said `--draft` or "just a draft". Stop after section 7. Do not load `land`.

Local mode: the user said `--local` or "local only" (side projects with no CI). Run sections 1 to 3, skip sections 4 and 5, then report (section 7). Never push.
Modes and the review loop: `~/.ai-skills/CONVENTIONS.md` § Modes, § Review loop.

`D` and `F` are the dossier CLI and file (see CONVENTIONS.md). Every step that writes `F` runs only when a dossier exists.
`D get` on a missing path exits 2 and prints `not set` or `nothing at`. Treat that as "absent", not as a failure.

## 1. Find the context

1. Run `git rev-parse --abbrev-ref HEAD`. If the branch is `main` or `master`, stop: "Switch to a feature branch first."
2. Find the base: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`. If that fails, use `main` and say so.
3. Find the dossier from the current directory, which is the worktree when there is one. Never pass the main checkout path: `F=$(D find)`.
   If it exits 1, continue without a dossier. Build the PR body from `git log <base>..HEAD`.
4. With a dossier, run `D status F`. Read `D get F brief` and `D get F spec.latest`. These hold the acceptance criteria.
   Run `D get F execution.finished`. If it is absent, tell the user "build is not complete" and stop. Do not push.
   If `meta.branch` has a value other than the current branch, ask the user: use this dossier? Options: yes, no dossier.
5. Find the ticket key. Use `meta.ticket`, else a branch prefix that matches `^[A-Z][A-Z0-9]+-[0-9]+`. No key: titles have no prefix.
6. Run `git status --porcelain`. If tracked files are dirty, list them and stop. Do not stage, stash or commit for the user.
7. Run `git diff --stat <base>...HEAD`. If the diff is empty, stop: "Nothing to ship."

## 2. Run the gates

1. Load `references/gates.md`. Detect the commands for format, lint, typecheck, build and tests.
2. Run them in that order. Stop at the first class that fails.
3. Run each plan task's `verify.command`: `D get F plan.latest.blocks`. Skip tasks that `execution.tasks` marks `skipped`.
   Compare each output with the task's `verify.expect`. A pass needs exit code 0 and a match. Exit code 0 alone is not a pass.
4. Read `git diff <base>...HEAD` for diff sanity. Flag debug prints, commented-out code, secrets, stray files, comments that restate the code.
5. Run `git rev-parse HEAD` before the gates. Record each check, pass or fail, with that sha, when the dossier has `execution`:
   `D add F execution.verification '{"name":"tests","command":"npm test","result":"pass","detail":"at <sha>"}'`
   A tool that is not configured is `"result":"skipped"` with `"detail":"not configured"`. Never record a pass for a check that did not run.
6. Report one line per check: name, command, result. On a failure, show the first 20 lines of output only.
7. If a gate fails: fix the cause (step 6 rules), commit, and run the gates again. Stop after 3 failed attempts and report.
8. Evidence counts only for the sha it ran on. Any commit after the gates moves HEAD. Then run section 2 again before you push.

## 3. Review the diff

1. Write the review input to `<workspace>/review-prompt.md`, or a temp file without a dossier. Include:
   - the base commit and the command `git diff <base>...HEAD`
   - the acceptance criteria from step 1.4, or the commit messages without a dossier
   - "Check functional domain modeling: IO only at the edges, pure business logic, unit tests with no mocks or fakes."
2. Launch the `reviewer` agent with the content of that file.
3. Run `second-opinion <prompt-file>`.
4. Save the agent's answer to a file and run `parse-result < <file>`. The review failed when it exits 1, when `status` is not `done`, `STATUS` is not `done`, or `second-opinion` exits non-zero.
   A failed review is never a clean review. Run a failed `reviewer` once more. Failed twice (no `STATUS: done`): stop before section 4. Do not push. Ask the user how to proceed.
   Exit 3 means no runner is set. Ask the user: which CLI gives the second opinion? Options: opencode, codex, claude, skip. Save the answer with `second-opinion --set runner=<cli> [model=<id>]`, then run it again. On skip, record "unavailable".
   Any other failed `second-opinion`: note "second opinion: unavailable" and continue.
5. Merge the finding lists of the reviews with `STATUS: done`. Drop exact duplicates. Keep the most severe first.
6. Show the findings to the user. For each `high` or `medium` finding, ask the user: fix now, or ship as is? Options: fix, ship, drop.
7. Fix each finding the user chose to fix (step 6 rules). Run section 2 again, then this section again. The review loop caps this at 2 rounds.
8. With a dossier, record each `high` finding the user chose to ship as an `architectural` decision with its reason: `D add F decisions @<file>`.

## 4. Push and open the PR

1. Check gh: `gh auth status`. On failure, show `gh auth login` and stop.
2. Check for an open PR: `gh pr list --head <branch> --json number,url,state`.
3. Load `references/pr-body.md`. Write the title and the body to `<workspace>/pr-body.md`, or a temp file.
4. Ask the user once: "Push <branch> and open a draft PR '<title>' against <base>? When CI is green and comments are triaged, I will mark it ready. I will ask before I merge." Show the body. In draft mode, leave out the last two sentences. Options: yes, edit, stop.
   This is the one approval. Wait for a clear yes. Silence is not approval.
5. Push: `git push -u origin <branch>`. Never force-push. If the remote rejects the push, stop and report.
6. Open the PR:
   `gh pr create --draft --base <base> --title "<TICKET>: <description>" --body-file <body-file>`
   Drop `<TICKET>: ` when there is no ticket key. If a PR already exists, run `gh pr edit <number> --body-file <body-file>` instead.
7. With a dossier: `D set F meta.pr <url>` and `D set F meta.branch <branch>`.

## 5. Watch the checks

1. Run `gh pr checks <number> --watch`. It returns when no check is pending.
2. If every check passes, go to section 7.
3. If a check fails, load `references/ci-triage.md`. Pull logs for each failed check:
   `gh run view <run-id> --log-failed`
4. Classify each failed check as `real`, `flaky` or `external`. For `real`, reproduce the failing command locally and find the root cause.
5. Show the evidence, the root cause and the proposal for each check (`references/ci-triage.md` § Ask before you act).
6. Ask the user: approve these actions? Options: all, a subset by number, stop. Auto mode waits for this answer too.
7. Do the approved actions:
   - `real`: make the approved fix (step 6 rules).
   - `flaky`: `gh run rerun <run-id> --failed`. One rerun per check. A second failure makes it `real`.
   - `external`: show the check's link. If it is the only red check left, go to section 7.
8. Commit fixes as `<TICKET>: fix <check name>` (no prefix without a key). Run section 2 again on the new HEAD. Push with `git push`. Never force-push.
   Check that the commit moved HEAD and that `git ls-remote origin refs/heads/<branch>` prints the same sha.
9. Go back to section 5, step 1. Stop after 3 rounds and report what is still red.

## 6. Rules for any code change

1. Load the `fdm` skill before you edit code.
2. Fix the root cause. Do not weaken a test, skip a test, or disable a CI job to get green.
3. Put business logic in pure functions. Keep IO in the handler, load function, event handler or store.
4. Unit-test pure functions with no mocks or fakes. Leave IO to the e2e tests.
5. For a fix larger than one file, launch the `implementer` agent with the failing command, its output, the files and the task's `verify` command.

## 7. Report

1. With a dossier, run `D build F` so the page shows the gates and the PR.
2. Report in at most 5 lines: PR URL, draft state, checks result, open findings the user chose to ship. In local mode: the branch, the HEAD sha, the gates, the open findings.
3. In local mode, stop here. In draft mode, end with: "To take this PR to merged, load the `land` skill."
4. Otherwise load the `land` skill now, in the same turn. Do not ask. Do not stop at the report.
