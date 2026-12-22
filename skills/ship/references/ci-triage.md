# CI triage

Loaded at step 5.3.

## Commands

```bash
gh pr checks <number> --json name,bucket,link,workflow,description
```

`bucket` is `pass`, `fail`, `pending`, `skipping` or `cancel`. Act on `fail` and `cancel`. Never classify a `pending` check.

Get the run id from the check's `link`, which looks like `.../actions/runs/<run-id>/job/<job-id>`:

```bash
echo "$link" | sed -n 's#.*/actions/runs/\([0-9]*\)/.*#\1#p'
```

If the link has no run id, match the run by workflow name and head SHA:

```bash
gh run list --branch <branch> --json databaseId,workflowName,headSha,conclusion --limit 20
```

Pull only the failed steps:

```bash
gh run view <run-id> --log-failed
```

Rerun only the failed jobs:

```bash
gh run rerun <run-id> --failed
```

A check with no Actions run behind it (external CI, a deploy gate, a scanner) has no log in gh. It is `external`.

## Verdicts

| Verdict | Evidence in the log | Action |
|---|---|---|
| `real` | failing assertion, compile or type error, lint rule with a file and line, coverage below the threshold | reproduce locally, find the root cause, propose a fix |
| `flaky` | timeout, network error, runner out of memory, registry unreachable, a cancelled run on the current HEAD | one rerun |
| `external` | no Actions run, or a gate that waits on a person or another system | show the link |

## Ask before you act

Show this for each failed check, then wait for the user's answer. Auto mode waits too.

```
<n>. <check> - <real | flaky | external>
   Evidence:   <log line>
   Root cause: <why it fails, with file:line. Say "not found" if you did not find it.>
   Proposal:   <the exact change, rerun, or "continue without it">
```

Do not edit code, rerun or push before the answer. If the fix must differ from the proposal, show the new one and wait.

## Notes

- A check whose run is not on the current HEAD is stale. Ignore it; the newer run replaces it.
- If a test failure could be `real` or `flaky`, call it `real`. A wrong `flaky` call hides a defect.
- If a `real` failure does not reproduce locally, report it as `flaky` and say it did not reproduce.
- A coverage failure is `real`. Add tests for the pure functions the diff added. Do not lower the threshold.
