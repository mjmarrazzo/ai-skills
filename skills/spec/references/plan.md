# Plan

The plan is for the executor. A weaker model must finish each task without design work and without exploring the repo.
Shape: `$defs.planRevision` and `$defs.task` in `<workspace>/.dossier/dossier.schema.json`.

## The revision

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "approach": "<2 or 3 sentences: the design, from the spec>",
  "verify": "<the repo's gate commands, e.g. `npm run typecheck && npm test`>",
  "traps": [ "<the 3 riskiest traps in the whole plan>" ],
  "review": "<set after the review>",
  "blocks": [ ]
} ] }
```

Required: `v`, `date`, `approach`, `verify`, `blocks`.

## Functional domain modeling

Load the `fdm` skill before you split tasks.

- A `pure` task holds the business logic: pure functions, no IO. Unit tests call the functions directly. No mocks, no fakes.
- An `io` task is a thin edge: an API handler, a repository, a client. It parses input, calls pure functions, does the IO, and maps the result. It has no business branching.
- A `ui` task is a thin edge too: a load function, an event handler, a fetching store, or a component that renders state.
- E2E tests cover the edges: REST Assured for an API, Playwright for a UI. Name the e2e file and cases on the `io` or `ui` task.
- Order: `pure` tasks first, then `io`, then `ui`, then anything that needs a human.

## A task

```json
{
  "id": "t-refund-rules", "type": "task",
  "title": "Refund eligibility rules",
  "kind": "pure", "gate": "auto",
  "implements": ["chg-refund-policy"],
  "files": [
    { "op": "create", "path": "src/refunds/eligibility.ts" },
    { "op": "test", "path": "src/refunds/eligibility.test.ts" }
  ],
  "intent": "Add `decideRefund(order, now)`. It returns `{kind: 'full'}` within 30 days, `{kind: 'partial', pct: 50}` within 60, else `{kind: 'denied', reason}`.",
  "contract": ["`decideRefund(order: Order, now: Date): RefundDecision`"],
  "tests": {
    "file": "src/refunds/eligibility.test.ts",
    "cases": ["day 30 → full", "day 31 → partial 50", "day 61 → denied 'window closed'", "already refunded → denied"]
  },
  "verify": { "command": "npx vitest run src/refunds", "expect": "4 pass", "failsBefore": "Cannot find module './eligibility'" },
  "commit": "PROJ-1234: add refund eligibility rules"
}
```

The edge task that uses it:

```json
{
  "id": "t-refund-handler", "type": "task",
  "title": "POST /orders/{id}/refund handler",
  "kind": "io", "gate": "auto",
  "implements": ["api-refund-post"],
  "dependsOn": ["t-refund-rules"],
  "files": [
    { "op": "modify", "path": "src/handlers/orders.ts:40-72" },
    { "op": "test", "path": "tests/api/RefundTest.kt" }
  ],
  "intent": "Load the order, call `decideRefund`, write the result, map `denied` to 409. No refund rules in the handler.",
  "preserve": ["The auth check at `orders.ts:41` stays first."],
  "contract": ["`decideRefund` from `t-refund-rules`"],
  "tests": { "file": "tests/api/RefundTest.kt", "cases": ["eligible order → 200 and refund row", "closed window → 409"] },
  "verify": { "command": "./gradlew test --tests RefundTest", "expect": "2 pass against local API" }
}
```

Required on every task: `id`, `type`, `title`, `kind`, `gate`, `implements`, `files`, `intent`, `verify` (`command` and `expect`).

- `implements`: spec `change` ids and foundation block ids. Every spec `change` needs a task; the validator refuses a gap. With no spec, list foundation ids, or use `[]`.
- `dependsOn`: earlier task ids only.
- `files`: every file, with `op` `create`, `modify`, `delete` or `test`. Line ranges when modifying. List orphaned files as `delete`.
- `intent`: what to do, in prose, at most 120 words. Not the code.
- `preserve`: behaviour that must not change, however refactorable it looks. The highest-value field.
- `contract`: names and signatures other tasks use or define. Say which task defines each one.
- `tests`: `file` and `cases`, each case phrased as the assertion. Leave out `seam`: unit tests use no mocks.
- `verify.failsBefore`: the real failure before the change. Required when the task has `tests`.
- `code`: only when exact text is shorter than prose: a regex, DDL, a config block. No comments in pasted code.
- `commit`: the message, with the ticket prefix if the repo uses one.

## Kind and gate

| kind | Verified by | Default gate |
|---|---|---|
| `pure` | unit tests, no mocks | `auto` |
| `io` | e2e test (REST Assured or similar) | `auto` |
| `ui` | Playwright e2e and screenshots | `eyes` |
| `infra` | plan, dry run or lint output | `review` |
| `migration` | dry run on a copy; state how to reverse it | `live` |
| `codegen` | regenerate, clean diff | `auto` |

- `auto` runs straight through. `review` stops after, with the diff. `eyes` stops after, with screenshots or output. `live` stops before: real accounts, money or shared state.
- A gate other than `auto` needs `gateReason`. A `migration` is never `auto`. Auto mode does not change gates.
- `infra`, `migration`, `codegen` and styling-only `ui` tasks need no `tests`. Put the concrete check in `verify`.

## Self-check before review

1. Every spec `change` and foundation block is in some task's `implements`.
2. Every `contract` name matches the task that defines it.
3. Every touched file is in `files`, deletions too.
4. Business logic sits only in `pure` tasks. No `io` or `ui` task decides a business rule.
5. No unit test uses a mock or a fake. Each edge has an e2e case.
6. The first non-`auto` task is the first one that needs a human.
7. Schema and migration tasks come before the code that uses them.
