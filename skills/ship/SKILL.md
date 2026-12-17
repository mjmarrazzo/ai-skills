---
name: ship
description: "Takes finished work on a branch to a draft PR that is ready for review, and keeps CI green. Runs the repo's gates, gets an independent review, opens the PR with gh, then triages failed checks. Triggers \"ship it\", \"open the PR\", \"make the PR\", \"ready for review\", \"run the checks\", \"is this ready\", \"CI is failing\". Not for PR review comments (pr-review-triage) or merging."
---

# ship

Take finished work to a draft PR and keep its CI green. Never merge.

`D` and `F` are the dossier CLI and file (see CONVENTIONS.md). Every step that writes `F` runs only when a dossier exists.

## 1. Find the context

1. Run `git rev-parse --abbrev-ref HEAD`. If the branch is `main` or `master`, stop: "Switch to a feature branch first."
2. Find the base: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`. If that fails, use `main` and say so.
3. Find the dossier: `F=$(D find)`. If it exits 1, continue without a dossier. Build the PR body from `git log <base>..HEAD`.
4. With a dossier, run `D status F`. Read `D get F brief` and `D get F spec.latest`. These hold the acceptance criteria.
5. Find the ticket key. Use `meta.ticket`, else a branch prefix that matches `^[A-Z][A-Z0-9]+-[0-9]+`. No key: titles have no prefix.
6. Run `git status --porcelain`. If tracked files are dirty, list them and stop. Do not stage, stash or commit for the user.
7. Run `git diff --stat <base>...HEAD`. If the diff is empty, stop: "Nothing to ship."

## 2. Run the gates

1. Load `references/gates.md`. Detect the commands for format, lint, typecheck, build and tests.
2. Run them in that order. Stop at the first class that fails.
3. Run each plan task's `verify` command: `D get F plan.latest.blocks`. Skip tasks that `execution.tasks` marks `skipped`.
4. Read `git diff <base>...HEAD` for diff sanity. Flag debug prints, commented-out code, secrets, stray files, comments that restate the code.
5. Record each check, pass or fail, when the dossier has `execution`:
   `D add F execution.verification '{"name":"tests","command":"npm test","result":"pass"}'`
   A tool that is not configured is `"result":"skipped"` with `"detail":"not configured"`. Never record a pass for a check that did not run.
6. Report one line per check: name, command, result. On a failure, show the first 20 lines of output only.
7. If a gate fails: fix the cause (step 6 rules), commit, and run the gates again. Stop after 3 failed attempts and report.

## 3. Review the diff

1. Write the review input to `<workspace>/review-prompt.md`, or a temp file without a dossier. Include:
   - the base commit and the command `git diff <base>...HEAD`
   - the acceptance criteria from step 1.4, or the commit messages without a dossier
   - "Check functional domain modeling: IO only at the edges, pure business logic, unit tests with no mocks or fakes."
2. Launch the `reviewer` agent with the content of that file.
3. Run `second-opinion <prompt-file>`. If it exits non-zero, note "second opinion: unavailable" and continue.
4. Merge both finding lists. Drop exact duplicates. Keep the most severe first.
5. Show the findings to the user. For each `high` finding, ask the user: fix now, or ship as is? Options: fix, ship, drop.
6. Fix each finding the user chose to fix (step 6 rules). Then run step 2 again.
7. With a dossier, record each `high` finding the user chose to ship as an `architectural` decision with its reason: `D add F decisions @<file>`.

## 4. Push and open the PR

1. Check gh: `gh auth status`. On failure, show `gh auth login` and stop.
2. Check for an open PR: `gh pr list --head <branch> --json number,url,state`.
3. Load `references/pr-body.md`. Write the title and the body to `<workspace>/pr-body.md`, or a temp file.
4. Ask the user once: "Push <branch> and open a draft PR '<title>' against <base>?" Show the body. Options: yes, edit, stop.
   This is the one approval. Wait for a clear yes. Silence is not approval.
5. Push: `git push -u origin <branch>`. Never force-push. If the remote rejects the push, stop and report.
6. Open the PR:
   `gh pr create --draft --base <base> --title "<TICKET>: <description>" --body-file <body-file>`
   Drop `<TICKET>: ` when there is no ticket key. If a PR already exists, run `gh pr edit <number> --body-file <body-file>` instead.
7. With a dossier: `D set F meta.pr <url>` and `D set F meta.branch <branch>`.

## 5. Watch the checks

1. Run `gh pr checks <number> --watch`. It returns when no check is pending.
2. If every check passes, go to step 7.
3. If a check fails, load `references/ci-triage.md`. Pull logs for each failed check:
   `gh run view <run-id> --log-failed`
4. Classify each failed check as `real`, `flaky` or `external`. Cite the log line for each verdict.
5. Show one line per check: check, verdict, evidence, proposed action.
6. Ask the user: approve these actions? Options: all, a subset by number, stop.
7. Do the approved actions:
   - `real`: reproduce the failing command locally, then fix it (step 6 rules).
   - `flaky`: `gh run rerun <run-id> --failed`. One rerun per check. A second failure makes it `real`.
   - `external`: show the check's link. The user clears it.
8. Commit fixes as `<TICKET>: fix <check name>` (no prefix without a key). Push with `git push`. Never force-push.
9. Go back to step 5.1. Stop after 3 rounds and report what is still red.

## 6. Rules for any code change

1. Load the `fdm` skill before you edit code.
2. Fix the root cause. Do not weaken a test, skip a test, or disable a CI job to get green.
3. Put business logic in pure functions. Keep IO in the handler, load function, event handler or store.
4. Unit-test pure functions with no mocks or fakes. Leave IO to the e2e tests.
5. For a fix larger than one file, launch the `implementer` agent with the failing command, its output, the files and the task's `verify` command.

## 7. Report

1. With a dossier, run `D build F` so the page shows the gates and the PR.
2. Report in at most 5 lines: PR URL, draft state, checks result, open findings the user chose to ship.
3. End with: "For review comments on this PR, load the `pr-review-triage` skill."
