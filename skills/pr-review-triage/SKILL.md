---
name: pr-review-triage
description: "Triages unresolved review threads on one PR. Grades each comment against the dossier, proposes fix or won't-fix, gets one approval, applies fixes, commits, pushes and replies with the fix SHA. Triggers - \"handle the PR comments\", \"respond to copilot/coderabbit/codex\", \"address the review feedback\", \"the bots commented\". Not for CI failures or for opening a PR (use `ship`)."
---

# pr-review-triage

Turn a PR's unresolved review threads into one table the user approves once. Then fix, commit, push and reply.

The user names one comment only ("fix the typo on line 42")? Fix that one directly and skip this checklist.

## Checklist

1. **Find the PR.** Use the number or URL the user gave. Otherwise run:
   ```bash
   gh pr view --json url,number,state,headRefName,baseRefName
   ```
   No open PR: tell the user "No open PR on branch `<name>`." and stop. State `MERGED` or `CLOSED`: ask the user before you continue.

2. **Check gh.** Run `gh auth status`. On failure, tell the user to run `gh auth login`, and stop. Never fall back to `curl`.

3. **Get owner and repo.** Review comments live on the base repo, also for forks:
   ```bash
   gh repo view --json owner,name
   ```

4. **Pull the comments.** Run all three:
   ```bash
   gh api "repos/$OWNER/$REPO/pulls/$NUM/comments" --paginate   # inline comments
   gh api "repos/$OWNER/$REPO/issues/$NUM/comments" --paginate   # conversation comments
   gh api graphql -f query="$(cat <query file>)" -F owner="$OWNER" -F name="$REPO" -F num=$NUM
   ```
   Load `references/graphql-queries.md` for the thread query. Page both levels until `hasNextPage` is false. A truncated page means missed comments.

5. **Merge into one list.** Join inline comments on `databaseId`. GraphQL gives `isResolved`, `isOutdated` and the thread `id`.
   - Inline threads: keep only `isResolved == false`.
   - Conversation comments (REST) have no `isResolved`. Never drop them for that. Keep each one by someone other than the PR author, unless a later comment by the PR author contains that comment's `html_url`. A reply to one comment never hides another.
   - The list is empty: tell the user "No unresolved review threads on PR #`<num>`." and stop.

6. **Tag each comment.** Tag it `bot` or `human` (rules in `references/triage-policy.md`). Put each comment with `isOutdated: true` or `position: null` in a separate "stale" list. Never fix a stale comment. The user decides.

7. **Load the dossier, if one exists.** Run `F=$(D find)`. Exit 1 means none. Read with `D get F <path>`:
   - `brief`, `spec.latest`, `plan.latest`, `decisions`, `execution.deviations`.
   - A path that exits 2 with `not set` or `nothing at` is absent. Skip it. It is not a failure.

   No dossier: grade from the diff and repo conventions only. Lower every confidence one step. Say so in the table header.

8. **Grade each comment.** Load `references/triage-policy.md`. Give each comment one verdict and a confidence (`high`, `medium`, `low`):
   - `fix`: a real issue in the diff, patch of about 30 lines or fewer.
   - `won't-fix: decided`: the dossier's `decisions` or `brief.qa` already rejected this approach.
   - `won't-fix: false positive`: the comment misreads the code.
   - `won't-fix: style-only`: a style preference with no enforced rule.
   - `won't-fix: out of scope`: work beyond the PR.
   - `answer`: a question. Draft a reply. No code change.
   - `escalate`: a design change, or more than 30 lines. Recommend the `spec` skill.

   Grade bot and human comments on the same rules.

9. **Write every reply now.** For each won't-fix and `answer`, write the exact text that will be posted. Format:
   ```
   [won't fix: <category>] <one-line rationale>. Reference: <decision id | spec block id | none>.
   ```
   Be factual. No thanks, no apology, no praise, no emoji.

10. **Show the table and ask for one approval.** Format:
    ```
    PR #1234: 12 unresolved (8 bot, 4 human). Dossier: .claude-plans/<slug>/
     # | Author        | File:Line    | Verdict             | Conf | Action
     1 | copilot[bot]  | auth.go:42   | fix                 | high | add null check
     2 | alice         | mapper.go:9  | won't-fix: decided  | high | d-no-retries
    Stale (not actioned): S1 copilot[bot] auth.go:77 (line removed)
    Replies:
     #2 "[won't fix: decided] Retries were rejected in d-no-retries. Reference: d-no-retries."
    ```
    Print every reply in full under the table. Mark each `low` row with `(check)`.
    Ask the user: approve this triage? Options: approve all, approve rows `<list>`, change row `<n>` to `<verdict>`, edit reply `<n>`, stop.
    The approval covers the fixes, the commit, the push and the replies. Do not ask again. Stop until the user answers. Silence is not approval.

11. **Apply the approved fixes.** Load the `fdm` skill first. Business logic stays in pure functions. IO stays at the edge. Add or change unit tests without mocks or fakes. Apply one verdict at a time. A fix does not apply cleanly (the code moved): mark the row `failed`, do not guess, and continue. A `failed` row gets no "Fixed" reply.

12. **Run the tests.** Use the repo's test command (from the repo's AGENTS.md (or CLAUDE.md), `package.json`, `Makefile` or `build.gradle`). Fix failures, at most 3 attempts. Still red: stop, report the failure, and do not commit.

13. **Commit.** One commit for all fixes. Ticket key from the branch (`^[A-Z][A-Z0-9]+-[0-9]+`) or the dossier's `meta.ticket`:
    - With a key: `<KEY>: Address PR review feedback`. Without: `Address PR review feedback`.
    - Body: one line per applied fix, `- <file>:<line>: <summary>`. Leave out `failed` rows.
    - Check the commit holds each applied fix: `git show --stat HEAD`. A fix missing from it is `failed`.

14. **Push.** Run `git push origin <branch>`. Never force-push. Never rebase. Push rejected: tell the user to pull and run the skill again, and stop.

15. **Reply and resolve.** Get the SHA with `git rev-parse --short HEAD`. Load `references/graphql-queries.md` for the commands. For each approved row:
    - `fix` that applied and is in the pushed commit, inline: reply `Fixed in <sha>. <what changed>.`
    - The same, conversation comment: post `Re: <html_url of that comment>: fixed in <sha>. <what changed>.`
    - `fix` marked `failed`: post nothing. Leave the thread open. List it in the report.
    - Won't-fix or `answer`: post the approved reply text.
    - `escalate`: post `Flagged for design review.`

    Resolve threads only as `references/triage-policy.md` says. Never resolve a human's thread.

16. **Report.** Use this shape and nothing more:
    ```
    PR #1234: 5 fixed in a1b2c3d (pushed). 4 won't-fix, 1 answer, 1 escalated.
    Resolved: 7 bot threads. Open: 3 (1 human, 2 awaiting reviewer).
    Escalate #4 mapper.go:201: load the `spec` skill with "<one-line constraint>".
    Stale: S1 auth.go:77, review by hand. Tests: pass at a1b2c3d.
    Failed: #6 handler.go:30 (code moved), no reply posted.
    ```

## Auto mode

Only in auto mode (`~/.ai-skills/CONVENTIONS.md` § Modes). This section replaces the first-option rule there:
- Apply only `fix` verdicts with `high` confidence. Do steps 11 to 15 for them.
- For every other verdict, add an `auto` decision with `D add F decisions @<file>`. Use `phase: execution` and put the thread URL in `why`. Leave the thread open.
- Never post to a human's thread. Never resolve a human's thread.
- A failed test, a dirty tree or a rejected push still stops the run.
