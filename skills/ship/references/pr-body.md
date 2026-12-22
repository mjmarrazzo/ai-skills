# PR title and body

Loaded at step 4. Follow the writing rules in AGENTS.md. Reviewers read this fast.

## Title

- `<TICKET>: <imperative description>`, for example `MSP-7032: Add Orchestrion build-time tracing`.
- No ticket key: `<imperative description>` alone.
- Source: `brief.what`, else `meta.title`, else the last commit subject. At most 70 characters.

## Body

The dossier is gitignored. Put the content in the body. Never link to `.claude-plans/`.

```markdown
<One sentence: what this PR does and why.>

**Decisions**
- <title>: <why, one sentence>

**Differences from the plan**
- <actual> (planned: <planned>): <why>

**Verification**
- `<command>`: <pass | fail | skipped: reason>

<TICKET URL line, when meta.ticketUrl exists>
```

Fill each part from these sources. Leave a part out when its source is empty. Never invent content.

| Part | Source |
|---|---|
| First sentence | `brief.what` and `brief.why`. Without a dossier: the commits. |
| Decisions | at most 3 `architectural` decisions with status `locked`, plus any shipped `high` review finding |
| Differences | `execution.deviations` with impact `follow-up` or `spec-change` |
| Verification | `execution.verification`, else the gate results from step 2 |
| Ticket | `meta.ticketUrl`, as `Jira: <url>` |

Limits:

- The whole body is under 25 lines.
- At most 3 bullets per part.
- No praise words ("robust", "dramatically"). State facts.
- If the user skipped a gate, add: `Gates were not run against this commit.`
