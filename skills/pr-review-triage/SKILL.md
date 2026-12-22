---
name: pr-review-triage
description: "Triages review comments on one PR. Checks each comment against the code, shows a verdict, reason and exact reply for each, and waits for the user's answer, also in auto mode. Then applies fixes, commits, pushes, replies with the fix SHA and resolves. Triggers - \"handle the PR comments\", \"respond to the bot review\", \"address the review feedback\", \"the bots commented\". Not for CI failures or for opening a PR (use `ship`)."
---

# pr-review-triage

Turn a PR's open review comments into one table the user approves once. Then fix, commit, push, reply and resolve.

**Never automatic.** Before the user answers step 10, do not edit code, commit, push, post or resolve. Auto mode does not change this.

The user names one comment only ("fix the typo on line 42")? Skip the table. Make the fix, show the diff and the reply text, and wait for a yes before you push, post or resolve.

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

4. **Pull the comments.** Run all four:
   ```bash
   gh api "repos/$OWNER/$REPO/pulls/$NUM/comments" --paginate   # inline comments
   gh api "repos/$OWNER/$REPO/issues/$NUM/comments" --paginate   # conversation comments
   gh api "repos/$OWNER/$REPO/pulls/$NUM/reviews" --paginate    # review summaries (body)
   gh api graphql -f query="$(cat <query file>)" -F owner="$OWNER" -F name="$REPO" -F num=$NUM
   ```
   Load `references/graphql-queries.md` for the thread query. Page both levels until `hasNextPage` is false. A truncated page means missed comments.

5. **Merge into one list.** Join inline comments on `databaseId`. GraphQL gives `isResolved`, `isOutdated` and the thread `id`.
   - Inline threads: keep only `isResolved == false`. Drop a thread whose last comment is yours: it waits for its author.
   - Review summaries: keep each non-empty `body` by someone else. Reviewers put findings there that have no inline thread. Do not list a finding twice when it also has a thread.
   - Conversation comments (REST) have no `isResolved`. Never drop them for that. Keep each one by someone other than the PR author, unless a later comment by the PR author contains that comment's `html_url`. A reply to one comment never hides another.
   - `land` gave you a `since` time: drop conversation comments and review summaries at or before it. An earlier round showed them.
   - The list is empty: tell the user "No open review comments on PR #`<num>`." and stop.

6. **Tag each comment.** Tag it `bot` or `human` (rules in `references/triage-policy.md`). Put each comment with `isOutdated: true` or `position: null` in a separate "stale" list. Never fix a stale comment. The user decides.

7. **Load the dossier, if one exists.** Run `F=$(D find)`. Exit 1 means none. Read with `D get F <path>`:
   - `brief`, `spec.latest`, `plan.latest`, `decisions`, `execution.deviations`.
   - A path that exits 2 with `not set` or `nothing at` is absent. Skip it. It is not a failure.

   No dossier: grade from the diff and repo conventions only. Lower every confidence one step. Say so in the table header.

8. **Check, then grade.** Load `references/triage-policy.md`. For each comment, before any verdict:
   - Read the code it points to, and the callers that matter. Do not trust the comment's description.
   - Name the concrete case that triggers the problem. Check that the case can happen in this system. Check what else already stops it.
   - A case that is not realistic is not a `fix`. Say why in the reason.

   Then give each comment one verdict and a confidence (`high`, `medium`, `low`):
   - `fix`: a real issue in the diff, patch of about 30 lines or fewer.
   - `won't-fix: decided`: the dossier's `decisions` or `brief.qa` already rejected this approach.
   - `won't-fix: false positive`: the comment misreads the code.
   - `won't-fix: style-only`: a style preference with no enforced rule.
   - `won't-fix: out of scope`: work beyond the PR. If the problem is real, offer to draft a ticket.
   - `answer`: a question. Draft a reply. No code change.
   - `escalate`: a design change, or more than 30 lines. Recommend the `spec` skill.

   Grade bot and human comments on the same rules.

9. **Write every reply now.** Write the exact text that will be posted for every row that gets a reply. Use `<sha>` and `<ticket>` for values that do not exist yet. Formats:
   ```
   Fixed in <sha>. <what changes>.
   [won't fix: <category>] <one-line rationale>. Reference: <decision id | spec block id | ticket | none>.
   Flagged for design review. <one-line reason>.
   ```
   Be factual. No thanks, no apology, no praise, no emoji.

10. **Show every comment and ask for one approval.** Format:
    ```
    PR #1234: 3 open (2 bot, 1 human). Dossier: .claude-plans/<slug>/
     # | Author        | File:Line    | Verdict             | Conf | Action
     1 | <bot>         | auth.go:42   | fix                 | high | add null check
     2 | alice         | mapper.go:9  | won't-fix: decided  | high | d-no-retries
     3 | <bot>         | (summary)    | answer              | high | none, no reply
    Stale (not actioned): S1 <bot> auth.go:77 (line removed)

    #1 Says: `user` can be nil. Reason: true, an expired session reaches this line.
       Reply: "Fixed in <sha>. Returns 401 when the session has no user."
    #2 Says: retry the call. Reason: retries were rejected during planning.
       Reply: "[won't fix: decided] Retries were rejected in d-no-retries. Reference: d-no-retries."
    #3 Says: coverage is 72%. Reason: a report, it asks for nothing.
    ```
    Print the claim, the reason and the full reply for every row. Leave no comment out. Mark each `low` row with `(check)`.
    Ask the user: approve this triage? Options: approve all, approve rows `<list>`, change row `<n>` to `<verdict>`, edit reply `<n>`, draft a ticket for row `<n>`, stop.
    Stop until the user answers. Silence is not approval.
    The approval covers the fixes, the commit, the push, the replies and the resolves of those rows. Do nothing on a row the user left out.
    If the user changes a verdict, show that row's new action and reply, and wait again.
    Ticket: show the draft. Create it only after a yes. Then put its key in the row's reply.

11. **Apply the approved fixes.** Load the `fdm` skill first. Business logic stays in pure functions. IO stays at the edge. Add or change unit tests without mocks or fakes. Apply one verdict at a time. A fix does not apply cleanly (the code moved): mark the row `failed`, do not guess, and continue. If the fix must differ from the approved action, show the new one and wait. A `failed` row gets no "Fixed" reply.

12. **Run the tests.** Use the repo's test command (from the repo's AGENTS.md (or CLAUDE.md), `package.json`, `Makefile` or `build.gradle`). Fix failures, at most 3 attempts. Still red: stop, report the failure, and do not commit.

13. **Commit.** Save `OLD=$(git rev-parse HEAD)` first. One commit for all fixes. Ticket key from the branch (`^[A-Z][A-Z0-9]+-[0-9]+`) or the dossier's `meta.ticket`:
    - With a key: `<KEY>: Address PR review feedback`. Without: `Address PR review feedback`.
    - Body: one line per applied fix, `- <file>:<line>: <summary>`. Leave out `failed` rows.
    - Check that `git rev-parse HEAD` is not `$OLD`. A hook can reject a commit while the script continues. HEAD did not move: show the hook's output, fix the cause, and commit again. Never use `--no-verify`.
    - Check the commit holds each applied fix: `git show --stat HEAD`. A fix missing from it is `failed`.

14. **Push.** Run `git push origin <branch>`. Never force-push. Never rebase. Push rejected: tell the user to pull and run the skill again, and stop.
    Then check that `git ls-remote origin refs/heads/<branch>` prints the sha of `git rev-parse HEAD`. If not, post nothing and stop.

15. **Reply and resolve.** Start only after the checks in steps 13 and 14 pass, or when no row needed a commit. Get the SHA with `git rev-parse --short HEAD`. Load `references/graphql-queries.md` for the commands. For each approved row:
    - `fix` that applied and is in the pushed commit, inline: post the approved reply with the sha filled in.
    - The same, conversation comment: post the approved reply, with `Re: <html_url of that comment>: ` in front. Do this for every verdict on a conversation comment or review summary.
    - `fix` marked `failed`: post nothing. Leave the thread open. List it in the report.
    - Won't-fix, `answer` or `escalate`: post the approved reply text.

    Then resolve threads as `references/triage-policy.md` says: a bot's thread now, a person's thread only after that person approves the PR.

16. **Report.** Use this shape and nothing more:
    ```
    PR #1234: 5 fixed in a1b2c3d (pushed). 4 won't-fix, 1 answer, 1 escalated.
    Resolved: 7 bot threads. Open: 1 (human, resolves when they approve).
    Escalate #4 mapper.go:201: load the `spec` skill with "<one-line constraint>".
    Stale: S1 auth.go:77, review by hand. Tests: pass at a1b2c3d.
    Failed: #6 handler.go:30 (code moved), no reply posted.
    ```

## Auto mode

Auto mode changes nothing here. Do steps 1 to 10, then wait for the user's answer. Do not take the first option. Do not record an `auto` decision in place of the answer.
If nobody can answer in this run, stop at step 10 and report the table as pending.
