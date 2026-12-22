# Triage policy

Loaded at steps 6, 8 and 15.

## Grade against

1. The diff hunk the comment points to.
2. The dossier: `spec.latest`, `plan.latest`, `decisions`, `execution.deviations`, `brief.qa`.
3. Repo conventions: lint config, CONTRIBUTING.md, style guides.

A deviation in `execution.deviations` explains the code? Cite it in the reply.

## Verdicts

- `fix`: a problem that can really happen here: bug, typo, missing null check, dead code, security issue, performance regression, broken assertion, wrong docstring. One file or tightly coupled files. About 30 lines or fewer. A single-symbol rename can be `fix`.
- `won't-fix: decided`: a `decisions` entry lists this approach under `alternatives`, or the user chose against it in `brief.qa`. Cite the decision id or the brief entry.
- `won't-fix: false positive`: the comment misreads the code. Name the variable, function or branch it got wrong.
- `won't-fix: style-only`: no lint rule or style guide asks for it. A broad rename is style-only.
- `won't-fix: out of scope`: a new feature, or a refactor of code the PR does not touch. A real problem: offer a ticket, and cite its key in the reply.
- `answer`: a question. A summary or "walkthrough" comment with no line: `answer`, no reply. Still show it.
- `escalate`: more than 30 lines, a design change across files, or a contradiction with the spec.

A comment is both style-only and a false positive: grade it `false positive`.

## Confidence

- `high`: the signal is clear.
- `medium`: a judgment call.
- `low`: it could go either way. Mark the row `(check)` even under "approve all".

## Resolve policy

Resolve only a thread whose approved reply is posted.

| Thread by | When to resolve |
|---|---|
| Bot | right after the reply, for every verdict |
| Person | after that person approves the PR. Until then, reply and leave it open. |

- The person already approved, and it is still their latest verdict: resolve right after the reply.
- The last comment on the thread is theirs, not yours: it is not answered. Triage it. Do not resolve it.
- A `failed` row, or a row the user left out: leave the thread open.

## Bot detection

The account type is the signal: GraphQL `author.__typename == "Bot"`, REST `user.type == "Bot"`. With neither, a login that ends in `[bot]` is a bot.

The tag changes only when the thread is resolved. Grade every comment on its merits.
