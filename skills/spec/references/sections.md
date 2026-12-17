# Brief, foundation and spec

Shapes are in `<workspace>/.dossier/dossier.schema.json` under `$defs`. Read the entry before you write.
Write each section as one JSON file in the workspace, then `D set F <section> @<file>`. Delete the file after the write succeeds.

## Plain-speak rule

People read these fields. Lead with the point. One idea per sentence. Sentences under 20 words.

- Overview fields, at most 60 words: `brief.what`, `brief.why`, every revision's `summary`, `hardestToChange`, `riskiestInvariant`, `ruledOut`, `gaps`, `verification`, `approach`, each `veto` text, each decision's `decision` and `why`.
- Block details, at most 120 words: `change.details`, `note.body`, `task.intent`, an entity's `purpose`.
- Use the exact name, path or value. Do not describe it.

## brief

Required: `what`, `why`, `constraints`.

| Field | Content |
|---|---|
| `what` | One sentence: what gets built. |
| `why` | 2 to 4 sentences: the reason, why now, who notices. |
| `constraints` | `{text, source}`. The source is specific: "user, in discovery", "ticket AC", "`api.yaml:293`". |
| `outOfScope` | `{text, why}`: what came up and was deferred. |
| `qa` | `{q, a, implication}`: the discovery questions and answers. |
| `open` | Questions you could not settle. Each one blocks the next gate. Leave the field out when empty. |
| `foundations` | `{kinds: [...], reason}`. Empty `kinds` needs a `reason`. |
| `orientation` | `{path, role}`: where the work lives. A map, not a summary. |
| `conventions` | What a reader cannot infer from the files: test style, error style, naming rules. |
| `known` | `{text, source}`: gotchas from research or tech briefs. |
| `pointers` | `{label, ref}`: related docs, PRs, upstream contracts. Cite a contract; do not copy it. |

## foundation

The parts that cost a migration to undo: stored data, external contracts, event schemas, file formats, library interfaces. Data model first, then the contracts built on it.

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "summary": "<which foundations, 1 or 2 sentences>",
  "hardestToChange": "<the choices that cost a migration to undo>",
  "riskiestInvariant": "<one line, with its source>",
  "ruledOut": "<kinds that do not apply, with a short reason each>",
  "review": "<set after the review>",
  "blocks": [ { "id": "ent-<name>", "type": "entity", "name": "<name>", "purpose": "<why it exists>", "fields": [ { "name": "<field>", "type": "<type>" } ] } ]
} ] }
```

`blocks` needs at least one block. The CLI rejects an empty list. The builders return the blocks. Spec writes the section.

Add `gaps` only when an access pattern or operation is unserved. Write the five overview lines last.

One block per thing a task will point at:

- `entity` (required: `id`, `type`, `name`, `purpose`, `fields`): one table, item type or aggregate. Add `op` and `store`. A field with `nullable: true` needs a `note` saying why absence is legal. Each invariant is `{rule, source, enforcedBy}`.
- `table` (required: `id`, `type`, `title`, `columns`, `rows`): relationships (From, To, Cardinality, Enforced by); access patterns (Pattern, Used by, Key or index); contract operations (Operation, Method and path, Authz, Access pattern, Errors). Every index serves a pattern. Every pattern names a key.
- `code` (required: `id`, `type`, `title`, `lang`, `body`): DDL, key schema, request, response and event shapes. Exact text.
- `note` (required: `id`, `type`, `title`, `body`): errors, pagination, idempotency, versioning, evolution. For a file format or library interface: consumers, invariants, compatibility in both directions, what counts as breaking.

## spec

The human's veto surface: what the work adds, changes and removes. A signature is spec; a body is plan.

```json
{ "revisions": [ {
  "v": 1, "date": "YYYY-MM-DD",
  "summary": "<what changes, then why it matters>",
  "verification": "<one line: how this gets checked>",
  "veto": [ { "text": "<a choice worth pushing back on>", "ref": "<block id>" } ],
  "review": "<set after the review>",
  "blocks": [ { "id": "<block id>", "type": "change", "area": "<area>", "op": "add", "title": "<title>", "summary": "<one line>" } ]
} ] }
```

`blocks` needs at least one block. The CLI rejects an empty list.

`veto` holds the 2 to 5 choices most worth a push back. Each `ref` must be a block in this revision.

- `change` (required: `id`, `type`, `area`, `op`, `title`, `summary`): one per thing added, modified or removed. `area` is `infra`, `data`, `api`, `event`, `ui`, `config`, `library` or `other`. `op` is `add`, `modify` or `remove`. Optional: `details`, `contracts` (`{lang, body}` snippets, signatures only), `refs` (files with line ranges).
  - Removals get their own `remove` block.
  - A change the foundation already defines is one line that names the foundation block id. Do not restate it.
  - For code changes, say which part is pure logic and which edge does the IO (handler, load function, event handler, store).
- `behavior` (required: `id`, `type`, `title`, `cases`): `cases` are `{when, then}` rows. Cover the happy path, each failure, and the edges: empty, maximum, concurrent, retry, partial failure.
- `note`: observability, security, compliance. Skip a topic that does not apply.

A medium feature is 6 to 12 blocks. A design choice with alternatives is an `architectural` decision with `alternatives` and `relates`. A new component always gets one.
