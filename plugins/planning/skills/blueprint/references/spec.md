# Writing `spec`

The spec is the **human's** section. It exists so the one person gating this work can read it in a few minutes and say *"no, we don't need CloudFront here"* before a line of code is written. It states what the work adds, modifies and removes, at the level a reviewer would veto it.

Mechanics (commands, paths, ids, revisions): `<workspace>/.dossier/GUIDE.md`. Shape: `$defs.specRevision`, `change`, `behavior`, `note`, `code`, `table` in `<workspace>/.dossier/dossier.schema.json`.

## The boundary against the plan

Both sections describe the same change; they may not describe it at the same depth.

**Spec:** decisions and the alternatives they beat · signatures, type definitions, DDL, event shapes, HTTP contracts · the boundaries between components · behaviour at the edges and under failure.

**Plan, not here:** function bodies, component markup, query and handler internals · test code · file-by-file ordering, commands, commit messages.

**A signature is a contract; a body is an implementation.** If a reader could hold you to it at review time, it is spec. If it is one of several correct ways to satisfy the contract, it is plan.

## The revision

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "summary": "<what this changes, then why it matters; two sentences>",
  "verification": "<one line: how this gets checked>",
  "veto": [ { "text": "<a choice worth pushing back on>", "ref": "<id of the block that carries it>" } ],
  "review": "<set after the spec review>",
  "blocks": [ … ]
} ] }
```

`veto` is the decision surface: the two to five choices most worth a human's push-back, each pointing at its block. They appear at the top of the viewer with accept and push-back buttons. Write `summary`, `verification` and `veto` last, from the finished blocks.

## Blocks

**`change`: one per thing added, modified or removed.** This is the core of the spec, and the viewer builds its at-a-glance list from these.

- `area`: `infra` · `data` · `api` · `event` · `ui` · `config` · `library` · `other`. `op`: `add` · `modify` · `remove`.
- `title`: the thing itself (`notification_prefs table`, `GET /users/{id}/preferences`, `Settings → Notifications panel`).
- `summary`: one or two sentences a reviewer can veto.
- `details`: only what the summary cannot carry: boundaries, semantics, what it guarantees and never does.
- `contracts`: signatures, schemas, DDL, payload shapes. No bodies. Concrete, never a placeholder.
- `refs`: existing files touched, with line ranges when modifying.

Split until each block is one vetoable thing: three endpoints are three blocks; a queue and its dead-letter queue are one. **Removals are first-class.** Anything the change orphans or deletes gets its own `remove` block.

**When a foundation exists,** a `data`, `api` or `event` change that the foundation already defines is a short block: the title, a one-line summary naming the foundation block id in backticks, and nothing restated. Two copies drift. Spell out only what the foundation does not decide (write ordering, transaction boundaries, internal signatures).

**`behavior`:** the interesting cases as `when` / `then` rows: the happy path, each failure mode, the edges (empty input, maximum size, concurrent calls, retries, partial failure). One block per surface or flow. This is where the reviewer earns their keep; do not compress it.

**`note`:** observability (what will be visible in production, and what existing telemetry already covers), security and compliance when load-bearing (authz, PII, audit, rate limits, secrets), a component diagram in words. Skip a topic that does not apply; no "N/A" blocks.

**`table` / `code`:** a comparison, a state machine, an ASCII diagram.

## Decisions live in `decisions`

Every architectural choice is an `architectural` decision with `alternatives` (each with why it lost) and `relates` naming the blocks it shapes. Lead with the decision and state a one-line boundary rule where one exists; it settles the next ten arguments:

> **decision:** A new `foo-service`, not an extension of `bar-service`. Composition lives in config; content lives in the content service.
> **alternative:** extend `bar-service` → **rejected:** it is on a fail-closed path; a fetch failure 503s the whole tenant.

Introducing a new component makes its decision mandatory.

## Scale

A medium feature is six to twelve blocks. A migration across three services, perhaps twenty. A small change that ran through blueprint anyway can be three. Block count is not thoroughness.

Open questions that survive drafting go in `brief.open`; each one blocks the plan until resolved. Things deliberately not addressed go in `brief.outOfScope`.
