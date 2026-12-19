# Review

Each review runs on a revision you just drafted. Reviewers read only. You apply the fixes.

## Launch

Launch the `reviewer` agent with this text, filled in:

```
Review <foundation|spec|plan> v<N> of the dossier at <F>.
Read it with: node ~/.ai-skills/tools/dossier/dossier.mjs get <F> <section>.latest
Also read: <the inputs for this lens, as get commands>
Repo root: <path>
Lens: <the lens text below>
Do not write to the dossier.
```

Save the agent's answer to a file and run `parse-result < <file>`. If it exits 1 or `status` is `failed`, launch it once more. If it fails again, set the review line to `none: reviewer failed twice, UNREVIEWED` and say so at the gate.

## Lenses

**Foundation.** Inputs: `brief.what`, `brief.constraints`. Do not pass the decisions or your reasoning.
Lens: "First derive the invariants from the code yourself, with file:line. Then diff them against the foundation. Challenge every nullable field, every collection stored as a blob, every relationship with no enforced constraint, every index without an access pattern, and every repository method missing from the access-pattern table. Scope is not a reason for a weaker model. End NOTES with a verdict: SOUND, SOUND WITH FIXES (n), or UNSOUND (why)."

**Spec.** Inputs: `decisions`, `foundation.latest` (if present), `brief`.
Lens: "Is this the right shape? Check architecture, blast radius, alternatives, failure modes and edges, and claims about existing code (cite file:line). Check that each code change keeps business logic pure and IO at the edges. Flag taste as low."

**Plan.** Inputs: `spec.latest` (or `brief` if there is no spec, as the contract), `foundation.latest` (if present). Do not pass `brief` when a spec exists.
Lens: "The design is approved; do not propose another. Would a literal executor build the spec from this plan? Check coverage, paths and line ranges against the repo, contract names, missing `preserve` traps, missed deletions, and gate honesty. Check fdm: business logic only in `pure` tasks, `io` and `ui` tasks thin, unit tests with no mocks or fakes, an e2e case on each edge."

## Second opinion (`full` tier)

Run it next to the `reviewer` agent, on a model from another vendor.

1. Export the sections: `D get F <section>.latest > <workspace>/review-<section>.json`. Export the contract sections the lens needs the same way.
   An export that exits 2 with `not set` or `nothing at` means the section is absent. Leave it out of the inputs.
2. Write the launch text above to `<workspace>/review-prompt.md`, with the exported file names in place of the `get` commands.
3. Run `second-opinion <workspace>/review-prompt.md <workspace>/review-*.json`.
4. Exit 3 means no runner is set. Ask the user: which CLI gives the second opinion? Options: opencode, codex, claude, skip. Save the answer with `second-opinion --set runner=<cli> [model=<id>]`, then run it again. On skip, record "unavailable".
   Any other non-zero exit means it is unavailable. Record that in the review line and go on.
5. Delete the exported files and the prompt file.

## Apply the findings

1. Fix each valid finding in the current revision with `D set` or `D merge`. Review fixes never open a new revision. Ids stay the same.
   Run the review loop in `~/.ai-skills/CONVENTIONS.md` § Review loop: at most 2 rounds, stop early on no `high` and no `medium`.
2. Drop a finding that contradicts a constraint in `brief.constraints`. If it was `high`, record why as an `architectural` decision.
3. A plan finding that argues for another design is a spec concern. Raise it with the user; do not rework the plan around it.
4. Set the review line: `D set F <section>.latest.review "<line>"`. Name every reviewer that ran or failed, the count of findings, and what you did with them:
   - `reviewer: 1 high, 2 medium, all fixed · second-opinion: 1 medium, declined (d-keep-single-table)`
   - `reviewer: none found · second-opinion: unavailable`
   - For the foundation, add the reviewer's verdict word for word, then `→ fixed` once you applied the fixes.
