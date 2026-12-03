# Writing `plan`

The plan is the **executor's** section. The spec settled *what* and *why*; the plan settles *where, in what order, and how we know it worked*.

Optimize for one property: **a weaker model, or you six weeks from now, can execute a task without thinking architecturally and without exploring the repo to work out what was meant.**

Mechanics (commands, paths, ids, revisions): `<workspace>/.dossier/GUIDE.md`. Shape: `$defs.planRevision`, `task` in `<workspace>/.dossier/dossier.schema.json`.

## The revision

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "approach": "<two or three sentences: the architecture, from the spec>",
  "verify": "<the commands that gate this repo, e.g. `npm run typecheck && npm run lint`>",
  "traps": [ "<the three riskiest traps across the whole plan>" ],
  "review": "<set after the plan review>",
  "blocks": [ <task>, <task>, … ]
} ] }
```

The viewer derives the rest from the tasks: the file map, the counts, and the **autonomy frontier** (the first task whose gate is not `auto`), which is the most-read line in the plan. So order tasks to put the frontier as late as dependencies allow: pure work first, then I/O, then anything needing eyes, credentials or money. Where dependencies prevent that, say so in `approach`.

## A task

One coherent unit (one module, one endpoint, one migration) that an executor finishes and commits in one sitting.

```json
{
  "id": "t-fetch-401", "type": "task",
  "title": "apiFetch 401 branch",
  "kind": "io", "gate": "auto",
  "implements": ["api-session-refresh"],
  "dependsOn": ["t-refresh-client"],
  "files": [
    { "op": "modify", "path": "src/api/fetch.client.ts:18-34", "note": "the 401 branch" },
    { "op": "test", "path": "src/api/fetch.client.test.ts" }
  ],
  "intent": "Replace the unconditional `invalidateQueries([\"me\"])` with: `refreshSession()` → `refreshed` = replay the original request once (a second 401 is terminal, never re-refresh) · `terminal` = `markSessionExpired()`, invalidate `[\"me\"]`, throw `\"Session expired\"` · `transient` = throw `\"Session refresh unavailable\"` with no mark and no invalidate.",
  "preserve": ["`credentials: \"include\"` stays AFTER the `init` spread; a caller must not be able to drop the cookie."],
  "contract": ["`refreshSession(): Promise<{outcome: RefreshOutcome}>` (from `t-refresh-client`)"],
  "tests": {
    "file": "src/api/fetch.client.test.ts",
    "seam": "Mock `refreshSession`, not `fetch`; the point is the branch logic, not the network.",
    "cases": [
      "refreshed → original request replayed exactly once",
      "replay returns 401 → treated as terminal, no second refresh",
      "terminal → marks expired, invalidates `[\"me\"]`, throws",
      "transient → throws without marking or invalidating"
    ]
  },
  "verify": {
    "command": "npx vitest run src/api/fetch.client.test.ts",
    "expect": "4 pass",
    "failsBefore": "TypeError: refreshSession is not a function"
  },
  "commit": "PROJ-1234: route apiFetch 401s through session refresh"
}
```

| Field | Rule |
|---|---|
| `implements` | Ids of the spec `change` blocks and foundation blocks this task delivers. Every spec `change` must appear in some task; the validator refuses the plan otherwise. With no spec (plan-only), list foundation blocks, or leave it empty. |
| `dependsOn` | Earlier task ids only. |
| `files` | Every file the task creates, modifies, deletes or adds tests to. Exact path, line range when modifying. **`delete` is first-class:** deletions are the most commonly missed part of a change. |
| `intent` | Prose: what to do. Not the code. |
| `preserve` | Existing behaviour that must not change, however refactorable it looks. One line each. The highest-value field in the plan. |
| `contract` | Names and signatures later tasks depend on, and the ones this task consumes (say which task defines them). |
| `tests` | The file, the seam (what gets mocked and why that seam), and the cases, one line each, phrased as the assertion. |
| `code` | Only when pasting beats describing (below). |
| `verify` | `command`, `expect`, and `failsBefore`: the actual pre-implementation failure, not "it fails". The executor needs to tell the right red from a broken setup. |
| `commit` | The commit message, with the ticket prefix when the repo uses one. |

Leave out any optional field that does not apply.

## Kind and gate

**Kind** says what the work is, and so how it is verified:

| `kind` | Covers | Verification | Default gate |
|---|---|---|---|
| `pure` | no I/O; deterministic input → output | unit tests | `auto` |
| `io` | network, filesystem, DB, process boundary | unit tests with the boundary mocked, plus a named integration check | `auto` |
| `ui` | rendering, styling, layout, interaction | component test where meaningful, plus `ui-validation` screenshots | `eyes` |
| `infra` | IaC, CI YAML, Dockerfile, IAM, build config | plan or dry-run diff, or a lint/validate command | `review` |
| `migration` | schema change, backfill, one-shot script | dry run against a copy; state the reversibility story | `live` |
| `codegen` | generated output | regenerate and confirm a clean diff | `auto` |

**Gate** says who has to look, and when execution stops:

| `gate` | Behaviour |
|---|---|
| `auto` | execute, verify, continue |
| `review` | execute, then stop and show the diff |
| `eyes` | execute, then stop with screenshots or output for human judgment |
| `live` | stop **before** executing: touches a real account, costs money, or mutates shared state |

Any gate other than `auto` needs `gateReason`. Override the default when the task warrants it (a `pure` task rewriting a security-critical predicate can be `review`). A `migration` is never `auto`; the validator refuses it. Gates describe the work, not the operator's patience: auto mode does not override them.

The kind is also the TDD exemption. An `infra`, `migration`, `codegen` or styling-only `ui` task verifies per the table and needs no `tests`; state the concrete check in `verify`. Never invent a unit test that does not exercise the change.

For a `ui` task, `verify.expect` names the surfaces to screenshot: URL path, viewports, what to check.

## Not the implementation

Do not write finished function bodies, test files or components into the plan:

- **It goes stale.** Plan code and repo state drift, and the executor then reconciles the two, which is more thinking, not less.
- **It fakes TDD.** A test body and implementation written together were shaped to match each other.
- **It crowds out the useful part.** Tokens spent on an obvious mapping function are not spent naming the trap.

What removes thinking from a weaker executor, in order of value: the exact path, the contract, the traps, the verification.

**Paste code (`code`) when the prose would be longer than the code:** a regex, format string or magic constant where exactness matters; DDL or a migration statement; a config block that must match an external schema; a short algorithm that is harder to describe than to read.

**Pasted blocks carry no comments.** An executor pastes verbatim. The why goes in `intent`, `preserve` and `decisions`. When a comment is load-bearing at the code site, instruct instead: "add a one-line comment noting the tenant namespace is separate from the distribution".

## Tests come first

- Name the file and the cases. Four sharp case lines beat forty lines of pasted test body.
- Name the seam.
- `failsBefore` is required on any task with `tests`.
- The executor writes the tests, runs them red, implements, runs them green. One commit per cycle unless tasks are tightly coupled. Refactor after green.

## Not allowed

- "Add appropriate error handling" without saying which errors and what happens.
- "Similar to the previous task". Restate it; tasks are read out of order.
- A `contract` naming something no earlier task defines.
- A `verify` with a command and no expected result.
- Placeholder text of any kind; the validator rejects it.

## Self-review, once, before you report

1. **Coverage.** Every spec `change` and every foundation block is in some task's `implements`.
2. **Names.** Every `contract` name matches what the defining task declared, and matches the spec.
3. **Files.** Every path a task touches is in its `files`, deletions included.
4. **Frontier.** Is the first non-`auto` task really the first that needs a human? Is anything `auto` that touches a live system, costs money or needs an eye?
5. **Order.** Schema and migration tasks come before the code that uses them; `dependsOn` matches.
6. **Traps.** For each modified file: anything an executor would plausibly "clean up" that must not change has a `preserve` line.

Fix in place. No second pass.
