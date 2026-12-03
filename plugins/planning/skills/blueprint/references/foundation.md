# Writing `foundation`

The foundation is the part of the change everything else is built on and that is hardest to change later: the persistent data model, an external contract, an event schema, a file or config format, a public library interface. Blueprint settles it **before** the spec, so the technical design is written against something decided.

Mechanics (commands, paths, ids, revisions): `<workspace>/.dossier/GUIDE.md`. Shape: `$defs.foundationRevision`, `entity`, `table`, `code`, `note` in `<workspace>/.dossier/dossier.schema.json`.

## Which foundations does this work have?

Read `brief.foundations` and the repo. Cover every kind that applies:

| Kind | It applies when the change… | Guidance |
|---|---|---|
| `persistent-data` | adds, changes, ports or migrates stored state | `data-model-builder` |
| `external-contract` | adds or changes an API other code or teams call | `api-builder` (`references/rest.md`, `graphql.md`) |
| `event-schema` | publishes or consumes events, messages, webhooks | `api-builder` (`references/events.md`) |
| `file-format` | defines a format someone else writes or parses | § Other foundations |
| `library-interface` | changes exported types or functions other packages import | § Other foundations |

None apply → there is no foundation. Write nothing; blueprint records the skip. Several apply → dependency order: data model first, then the contracts built on it.

## The revision

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "summary": "<which foundations are here, in one or two sentences>",
  "hardestToChange": "<the one or two choices that cost a migration to undo>",
  "riskiestInvariant": "<one line, with its source>",
  "ruledOut": "<kinds that do not apply, a few words of reason each>",
  "gaps": "<unserved access patterns, operations with no pattern; leave the field out when none>",
  "review": "<set after the foundation review>",
  "blocks": [ … ]
} ] }
```

The five lines above the blocks are the decision surface: a human must be able to approve, push back or decide to read on in under a minute. Write them last, from the finished blocks.

## Blocks

One block per thing a later phase will point at. Plan tasks reference these ids in `implements`, so every table, index set, endpoint group and event needs its own block.

| Content | Block | Notes |
|---|---|---|
| A table, item type, document or aggregate | `entity` | `op` (add / modify / remove), `store`, `purpose`, `fields` (`nullable: true` needs a `note` saying why absence is legal), `invariants` |
| An invariant | inside its `entity` | `rule`, `source` (`file:line` or the person who stated it), `enforcedBy` (constraint, key design, code path) |
| Relationships | `table` | columns: From, To, Cardinality, Enforced by, Verdict |
| Access patterns | `table` | columns: Pattern, Used by, Key or index, Notes. Every index names a pattern; every pattern names a key. |
| DDL, key schema, index definitions | `code` | exact text; this is contract, not implementation |
| Operations of a contract | `table` | columns: Operation, Method and path (or topic), Authz, Access pattern, Errors |
| Request, response and event shapes | `code` | one block per shape or closely related group |
| Cross-cutting rules (errors, pagination, idempotency, versioning) | `note` | decided once, applied everywhere |
| Evolution: what is breaking and how it ships | `note` | |

Order: entities, relationships, access patterns, physical design, then contracts (operations, shapes, rules), then evolution. Each block is as long as the work needs; a single new table with two access patterns is one `entity` and one small `table`, not nothing.

Choices with alternatives (single-table versus multi-table, sync versus event) go in `decisions` as `architectural`, with `relates` naming the blocks they shape.

## Other foundations

For a file or config format, or a public library interface, write `note` and `code` blocks that settle:

- **Who consumes it**, and which of them cannot be updated in lockstep.
- **The invariants**: required versus optional, defaults and who applies them, where validation happens.
- **Compatibility**: what a consumer on the old version sees from the new producer, and the reverse.
- **Evolution**: what counts as breaking, and how a breaking change ships.

## Downstream rules

- The **spec** refers to foundation blocks by id and adds only what the foundation does not decide (connections, retries, deployment, behaviour). If drafting the spec shows the foundation is wrong, the drafter stops and raises it. The fix is a new foundation revision, never a quiet divergence in the spec.
- The **plan** gives every foundation block a task (`implements`), and orders schema and migration tasks before the code that uses them.
