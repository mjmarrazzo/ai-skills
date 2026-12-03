# Reviewer prompts

Blueprint reviews at up to **three points**, and each review has a deliberately different lens:

| Gate | Section | Lens |
|---|---|---|
| Phase 1c (after the foundation draft) | `foundation` | **Does the model match what the code and domain guarantee?** Invariants, constraints, access patterns, contract consistency. Opus, independent of the drafter. |
| Phase 3 (before the spec gate) | `spec` | **Is this the right shape?** Architecture, blast radius, alternatives, failure-mode coverage. |
| Phase 5b (before the plan gate) | `plan` | **Does this shape get built correctly and completely?** Spec coverage, name consistency, missing traps, missed deletions, gate honesty. |

**Default is one `sonnet` subagent per spec and plan gate.** The foundation review is the exception: it runs on `opus`, because a wrong model is the most expensive mistake in the run and the review has to out-think the drafter rather than check it for consistency. Two gates × one reviewer covers architecture *and* mechanism, which beats two reviewers double-covering architecture at one gate for roughly the same spend.

Cross-family reviewers (codex, LM Studio) are an **opt-in escalation** for genuinely high-stakes work — irreversible migrations, auth/authz changes, anything with a blast radius past one service. See "Escalation reviewers" below.

Every reviewer receives:

- The command that prints the section under review. Every section lives in `<workspace>/dossier.json`; a reviewer reads its part with `get` and never loads the whole file. In the prompts below, `DOSSIER` stands for `node <workspace>/.dossier/dossier.mjs`, `get <workspace>/dossier.json`, written out in full with real paths.
- The command for the spec when reviewing a plan (the plan is judged against it).
- The repo root, so they can read source files to verify claims.
- The reviewer-specific prompt below.

Reviewers are read-only: they never write to the dossier, and they never see each other's feedback. The orchestrator (opus) reconciles.

Do **not** point a reviewer at `brief` at the plan gate. By then the spec carries the constraints; the brief adds tokens and a second copy of the contract.

## Provenance stamp (mandatory)

Every reviewed revision carries a one-line stamp in its `review` field, so a reader can tell months later what actually looked at it. Never omit it, and never imply a reviewer ran when it didn't:

```
sonnet ✓ · codex not requested. 2 findings, both fixed.
sonnet ✓ · codex ✓ (escalated: irreversible migration). 4 findings fixed, 1 declined (see d-keep-single-table).
sonnet ✓ · codex skipped (usage gate) · LM Studio unreachable. Single-reviewer round, no findings.
none: sonnet subagent failed twice. UNREVIEWED.
```

The last form must also be stated out loud at the gate. After the stamp, one short clause says what review changed; anything worth more than a clause is a decision. An unreviewed revision is the human's call to accept, not the orchestrator's to hide.

## Reviewer prompt — foundation review (opus subagent, independent)

Dispatch via `Agent`, `subagent_type: general-purpose`, `model: opus`, at Phase 1c. Its lens: **does this model match what the code and the domain actually guarantee?**

Independence is the point. Give the reviewer the foundation, the brief's goal and constraints, and the repo. Do **not** give it the drafter's fixed-shape report, the `decisions` list, or any wording about size or proportion. A reviewer that has read the drafter's reasoning tends to confirm it, and a reviewer told the work is "just a spike" tends to wave through the same shortcuts.

```
You are reviewing the foundation of an engineering change: its data model and/or
external contracts. You did not write it and have not seen its author's reasoning.
Your job is to find where it is wrong about what the domain guarantees.

Inputs:
- Foundation: run `DOSSIER foundation.latest` (JSON: a list of blocks; `entity` blocks carry
  fields and invariants, `table` blocks carry relationships, access patterns and operations)
- Goal and constraints: run `DOSSIER brief.what` and `DOSSIER brief.constraints`
- Repo root: <path>

Read nothing else from the dossier, and do not write to it.

Work in this order. Do not read the foundation until step 2.

1. Derive the invariants yourself, from the code. Read the validation functions,
   constructors, defaulting logic, the callers of every repository or client method,
   and any value that is resolved or substituted at read time (an empty or sentinel
   value that maps to a real record). Write your own list, file:line each.
2. Diff your list against the foundation. Every invariant you found that the foundation
   misses or weakens is a finding.
3. Challenge the physical design:
   - every nullable column or optional field: is absence really a legal domain state?
   - every opaque document or blob column holding a collection: is any element queried,
     referenced, constrained or updated on its own? If so it needs its own table or item.
   - every relationship without an enforced constraint: is the stated reason true for
     this store? (Check which operations actually pay for enforcement.)
   - every index: which access pattern does it serve? Every access pattern: which key or
     index serves it?
   - every repository or client method in the code: is it in the access-pattern table?
4. For contracts: does each operation map to an access pattern? Is tenant or ownership
   scoping guaranteed by construction? Are errors, pagination and idempotency decided
   once and applied everywhere?

Scope is not your concern. A spike or small change may cover fewer entities, but whatever
it covers must be modeled correctly. Do not accept "it's only a spike" as a reason for a
weaker model.

Report under 700 words:

## Missed or weakened invariants
Each: the invariant, its source (file:line), what the foundation says instead, the fix.

## Physical-design challenges
Each: the column / relationship / index, the problem, the fix.

## Access-pattern gaps
Methods or operations missing from the table; patterns no key serves; indexes no pattern uses.

## Verdict
One line: SOUND / SOUND WITH FIXES (n findings) / UNSOUND (why). This line is relayed to
the human verbatim.

If the foundation is right, say so plainly. Do not manufacture findings.
```

Reconcile as for the spec (see Reconciliation below): apply valid findings to the current foundation revision in place, and record disagreements as decisions. The verdict line goes into the revision's `review` field after the provenance stamp, **as the reviewer wrote it**, with "→ fixed" appended once its findings are applied. An `UNSOUND` verdict that reconciliation did not fully resolve goes into `EYES-ON`.

## Reviewer prompt — spec review (sonnet subagent)

Dispatch via `Agent`, `subagent_type: general-purpose`, `model: sonnet`.

```
You are reviewing an engineering spec for accuracy, completeness, and architectural soundness.
You are NOT writing code, not implementing, not drafting an alternate spec. You are reviewing.

Inputs:
- Spec: run `DOSSIER spec.latest` (JSON: `change` blocks are what is added, modified or
  removed; `behavior` blocks are when/then cases)
- Decisions behind it: run `DOSSIER decisions`
- Foundation, if the spec refers to its blocks: run `DOSSIER foundation.latest`
- Context and constraints: run `DOSSIER brief`
- Repo root: <path>

Do not write to the dossier. Cite blocks by their `id`.

Read the spec, then the brief for context, then whatever source files the spec references
that you need to verify claims about existing code. Do NOT explore the whole repo — stay
focused on what the spec actually touches.

Report under 600 words, in this structure:

## Substantive concerns
Things that, if not addressed, would produce a broken or significantly worse implementation.
Each item: one sentence stating the concern, one sentence on why it matters, one sentence on
what to change. If none, write "None".

## Risk flags
Things that aren't outright wrong but increase risk: ambiguity that will cause divergent
implementations, irreversible decisions made implicitly, missing failure-mode coverage,
observability gaps. Same format as above.

## Verification gaps
Claims the spec makes about existing code that you couldn't verify, OR claims you verified
and found inaccurate. Cite file:line.

## Out of scope / not your call
Anything you noticed that's a matter of taste, not correctness. Brief bullets, no analysis.
This section trains the orchestrator to weight your other sections more heavily.

If the spec is solid, say so plainly. Don't manufacture concerns to look thorough.
```

## Reviewer prompt — plan review (sonnet subagent)

Dispatch the same way, at Phase 5b. This reviewer's job is **not** to re-litigate the architecture — that gate has closed. It judges the plan as an executable artifact.

```
You are reviewing an implementation plan against the spec it implements. The architecture is
already approved and NOT up for debate — do not propose a different design. Judge whether
this plan, executed literally by a competent but codebase-ignorant model, produces the
change the spec describes.

Inputs:
- Plan: run `DOSSIER plan.latest` (JSON: a list of `task` blocks, in execution order)
- Spec (the approved contract): run `DOSSIER spec.latest`
- Foundation (data model / contracts, if present): run `DOSSIER foundation.latest`
- Repo root: <path>

Do not write to the dossier. Cite tasks and blocks by their `id`.

The plan deliberately does NOT contain finished code — it carries intent, contracts,
traps to avoid (`preserve`), and verification commands. Do not flag the absence of pasted
implementations or pasted test bodies; that is the format working as intended. Do flag the
inverse: any code block that carries comment text an executor would paste into the repo —
that rationale belongs in the task's `intent`, not in the diff.

Read the plan, then the spec, then the source files the plan says it modifies. Verify that
the paths and line ranges actually exist and contain what the plan claims.

Report under 700 words, in this structure:

## Coverage gaps
Spec blocks no task lists in `implements`, or tasks that only partially deliver one.
Cite the block id and say which task should own it. If a foundation exists, also check
that every table, constraint, index, endpoint and event it defines has a task, and that
schema and migration tasks come before the code that depends on them.

## Executability failures
Places a literal executor would get stuck, guess, or do the wrong thing: a Contract naming
something no task defines, a path or line range that doesn't match the repo, a Verify step
with no command or no expected result, an ambiguous instruction with two reasonable readings.
Quote the plan text.

## Missing traps
Existing behavior an executor would plausibly "clean up" or refactor away that must be
preserved, and that the plan does not warn about. This is the highest-value section — cite
file:line for the code at risk.

## Missed deletions and side effects
Code the change orphans (now-unused modules, dead imports, stale config, obsolete tests)
that no task's `files` lists with `op: delete`. Also: callers of a changed signature that no task updates.

## Tag and gate honesty
Any task with gate `auto` that actually touches a live system, costs money, mutates shared
state, or needs human judgment. Any task whose `kind` implies verification the task
doesn't do. Whether the first non-auto task is really the first that needs a human.

## Test adequacy
Named test cases that wouldn't actually catch the failure they imply, cases the spec's
`behavior` blocks describe that no test covers, and mock seams chosen so shallow the test
asserts nothing real.

If the plan is solid, say so plainly. Don't manufacture concerns to look thorough.
```

## Escalation reviewers (opt-in)

Add a second, cross-family reviewer when the work is genuinely high-stakes. The point isn't "two opinions beat one" — it's that **independent failure modes beat redundant ones**. Agreement between families is a strong signal; disagreement is where the interesting reconciliation happens, and it is recorded as a decision.

Either escalation reviewer can target the spec or the plan; swap the section and use the matching lens from the prompts above.

### Codex MCP

**Usage gate — check first:** `test -f ~/.claude/state/blueprint-codex.off`. If the flag is present, codex is off; either escalate with LM Studio instead or proceed with the single sonnet reviewer, and record it in the provenance stamp. Deleting the flag re-enables codex.

When available, send the `Agent` call and the `mcp__codex__codex` call **in the same message** — both are remote, so they run concurrently. Pin model and effort so codex doesn't inherit a frontier default:

```
model: "gpt-5.4"
config: { model_reasoning_effort: "high" }
sandbox: "read-only"
prompt: <prompt below>
```

Codex cannot run the dossier tool. Export what it needs first — `DOSSIER spec.latest > <workspace>/review-spec.json` (and the plan or foundation the same way) — pass those paths, and delete the files after the review.

```
Review the engineering document at <path>. It is JSON: a list of blocks.

The approved spec it must satisfy is at <path>. The change targets a codebase rooted at
<repo root>. You may read any files the document references; do not explore the whole repo.

Find specific, actionable problems. Not style commentary, not "consider also X"
speculation. For each concern:

1. State the concern in one sentence.
2. Quote the document text (or the source-file text) that's the problem.
3. State what it should say instead, concretely.

Cover, in this order:
- Architectural soundness: does the design actually solve the stated goal? Do well-known
  patterns fit better? Is any component doing too much?
- Contract correctness: do the proposed contracts compose with existing code at the
  integration points? Cite file:line for every claim about existing code.
- Failure modes and edge cases: what's uncovered? Retry semantics, partial failures,
  concurrent calls, empty / oversized inputs, auth edges.
- Data integrity: if persisted state is touched, is the migration / backfill safe under
  concurrent writes? Are invariants preserved? Is it reversible?
- Observability and operability: at 3am in production, what does the on-call engineer see?
  Is it enough?

Cap output at 800 words. If the document is solid, say so — don't pad.
```

### LM Studio MCP

A local model — free and private, weaker than codex on deep code-grounded analysis. Useful when codex is gated off and the work still warrants a cross-family look. Weight its findings lower in reconciliation.

**Never dispatch it in the same message as the sonnet Agent call or any other local inference.** It runs on the user's machine and concurrent local inference risks resource contention — a hard constraint, not a style preference. Send it in its own message, before or after the sonnet call.

Verify the server first: `mcp__llm-studio__model_list`. If it errors or shows no loaded model, treat it as a reviewer failure and record that in the provenance stamp rather than retrying blind.

```
mcp__llm-studio__ask
model: <whatever model_list shows loaded — don't hardcode>
reasoning: "high"
prompt: <prompt below>
```

`mcp__llm-studio__ask` has **no filesystem access** — it sees only the prompt string. Print the section under review and the spec with `DOSSIER <section>.latest`, read any needed source excerpts yourself, and inline them, clearly delimited.

```
Review this engineering document for a codebase change. You cannot read any files beyond
what's pasted below — do not reference files by path, only comment on what's shown to you.

Find specific, actionable problems. Not style commentary, not "consider also X"
speculation. For each concern:

1. State the concern in one sentence.
2. Quote the text that's the problem.
3. State what it should say instead, concretely.

Cover, in this order:
- Architectural soundness: does the design actually solve the stated goal?
- Contract correctness: do the contracts make sense given the excerpted existing code below?
- Failure modes and edge cases: what's uncovered? Retry semantics, partial failures,
  concurrent calls, empty / oversized inputs, auth edges.
- Data integrity: if persisted state is touched, is the migration safe under concurrent
  writes? Is it reversible?
- Observability: at 3am in production, what does the on-call engineer see?

Cap output at 500 words. If the document is solid, say so — don't pad.

--- APPROVED SPEC (the contract) ---
<output of `DOSSIER spec.latest`>

--- DOCUMENT UNDER REVIEW ---
<output of `DOSSIER <section>.latest`>

--- RELEVANT EXISTING CODE ---
<inlined excerpts, file:line headers, only what's needed>
```

## Reconciliation (orchestrator's job, opus session)

Same procedure at every gate:

1. **Union the concerns.** Anything either reviewer raised is on the table.
2. **Dedupe.** Agreement between reviewers is high-confidence; note it in the `review` line.
3. **Filter against constraints.** Drop anything contradicting a user-stated constraint in `brief.constraints`; when the dropped finding was substantive, record why as a decision.
4. **At the plan gate, filter against the approved spec.** A plan reviewer arguing for a different architecture is out of bounds — that gate closed. If the argument is strong enough to matter, surface it to the human as a *spec* concern rather than silently reworking the plan around it.
5. **Apply changes directly to the current revision**, with `set` / `merge` on the affected blocks. Don't ask the user to mediate reviewer feedback; that's the orchestrator's job. Reconciliation does not open a new revision — it's part of producing the current one. Block ids stay as they are.
6. **Write the provenance stamp** into the revision's `review` field.
7. **Record every non-obvious resolution as an `architectural` decision**, especially reviewer disagreements, with `relates` naming the blocks it touched.

The user reviews the post-reconciliation dossier, not raw reviewer output. They're the gatekeeper, not the referee.
