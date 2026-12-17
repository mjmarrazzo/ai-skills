# Triage policy

Loaded at steps 6, 8 and 15.

## Grade against

1. The diff hunk the comment points to.
2. The dossier: `spec.latest`, `plan.latest`, `decisions`, `execution.deviations`, `brief.qa`.
3. Repo conventions: lint config, CONTRIBUTING.md, style guides.

A deviation in `execution.deviations` explains the code? Cite it in the reply.

## Verdicts

- `fix`: bug, typo, missing null check, dead code, security issue, performance regression, broken assertion, wrong docstring. One file or tightly coupled files. About 30 lines or fewer. A single-symbol rename can be `fix`.
- `won't-fix: decided`: a `decisions` entry lists this approach under `alternatives`, or the user chose against it in `brief.qa`. Cite the decision id or the brief entry.
- `won't-fix: false positive`: the comment misreads the code. Name the variable, function or branch it got wrong.
- `won't-fix: style-only`: no lint rule or style guide asks for it. A broad rename is style-only.
- `won't-fix: out of scope`: a new feature, or a refactor of code the PR does not touch.
- `answer`: a question. A summary or "walkthrough" comment with no line: `answer`, no reply.
- `escalate`: more than 30 lines, a design change across files, or a contradiction with the spec.

A comment is both style-only and a false positive: grade it `false positive`.

## Confidence

- `high`: the signal is clear.
- `medium`: a judgment call.
- `low`: it could go either way. Mark the row `(check)` even under "approve all".

## Resolve policy

| Verdict | Bot thread | Human thread |
|---|---|---|
| fix | reply, resolve | reply, leave open |
| won't-fix: false positive | reply, resolve | reply, leave open |
| won't-fix: style-only | reply, resolve | reply, leave open |
| won't-fix: decided | reply, leave open | reply, leave open |
| won't-fix: out of scope | reply, leave open | reply, leave open |
| answer | reply, leave open | reply, leave open |
| escalate | reply, leave open | reply, leave open |

Reviewers resolve their own threads. Never resolve a human's thread.

## Bot detection

Check in this order:
1. GraphQL `author.__typename == "Bot"`. This is the reliable signal.
2. No typename (REST conversation comments): the login ends in `[bot]`, or is one of `copilot-pull-request-reviewer`, `coderabbitai`, `greptile-app`, `sourcery-ai`, `codex-bot`.

The tag changes the resolve policy only. Grade every comment on its merits.
