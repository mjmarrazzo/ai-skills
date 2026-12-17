---
name: data-model-builder
description: "Designs or reviews persistent data - a new table or entity, a schema change, or a port between stores (DynamoDB to Postgres/DSQL). Derives keys and indexes from invariants and access patterns. Triggers - \"design the schema\", \"model this data\", \"what indexes do we need\", \"review this data model\", \"how should I store X\". Not for API design (`api-builder`) or query tuning on an unchanged schema."
---

# data-model-builder

Model the domain first, then the storage. Keys, constraints and indexes follow from entities, invariants and access patterns. Never map today's structs to columns: struct tags describe what the old store needed, not what the domain guarantees.

Do every step in order. A small change or a spike narrows which entities are in scope. It never makes the reasoning lighter.

## Checklist

1. **Get the goal.** With a dossier, run `D get F brief`. Without one, use what the user gave. No code and no schema: ask the user for one.

2. **Find the evidence.** For existing code, read the validation functions, constructors, defaulting logic, every caller of every repository method, and every value resolved at read time. Do not read only the storage layer. For new work, the evidence is the requirements. Ask the user about lifecycle and ownership.

3. **List the entities.** For each thing stored, record:
   - Identity or value: is it referenced, updated or deleted on its own?
   - Its key: natural, surrogate or composite. Can a natural key change?
   - Lifecycle: who creates it, what changes it, soft or hard delete, expiry.
   - Ownership: its parent, and whether it can outlive the parent.

4. **List the invariants.** Give each one a source (`file:line`, or "user, discovery Q3"). Look for:
   - Fields validation always requires, even where the struct marks them optional.
   - Sentinels: an empty string or magic value the code resolves to a real thing. That is a required relationship, not optionality. Model the real row. Keep the sentinel out.
   - "Does this exist" reads before a write: an unenforced unique constraint.
   - State machines: values that move in one direction only.

   For each invariant, choose the enforcer: the store, the application, or both. Default to the store, because every writer passes through it. Moving a rule out of the store needs a reason. "It costs a read" counts only after you name which operations pay it.

5. **List the relationships.** For each: cardinality, required or optional, owner, and what a delete does (cascade, restrict, orphan). Give an enforcement verdict and a reason.

6. **Check every collection field.** A list or map inside an entity becomes a child table or child item when any answer is yes:
   - Does an element have its own identity, or get referenced elsewhere?
   - Is it queried, filtered or joined by element?
   - Is each element an id of another entity?
   - Is each element from a vocabulary (scopes, roles, permissions, feature flags)? A vocabulary is an entity: give it a table and join to it.
   - Is it updated one element at a time, concurrently?

   An opaque document column is right only when every answer is no. Say which case applies. A child table that loses an invariant ("at least one element") enforces it at the single write path. Write down where.

7. **List every access pattern.** Include writes, deletes and cascades. One row each:

   | Pattern | Caller (file:line) | Hot path? | Inputs | Returns | Consistency | Order / page |
   |---|---|---|---|---|---|---|

   For a port, write at least one row per repository method, and check the counts match. Mark hot paths (per request, per auth, per message).

8. **Load one storage reference** for the target store:
   - `references/relational.md` for Postgres and other SQL.
   - `references/dsql.md` together with `relational.md` for Aurora DSQL.
   - `references/dynamodb.md` for DynamoDB and other key-value stores.

   The store's current documentation beats the reference. Report any conflict so the file gets fixed.

9. **Design the physical schema.** Choose keys, tables or items, constraints and indexes:
   - Each index names the patterns it serves. Drop an index that serves none.
   - Each pattern names the key or index that serves it. A pattern served by nothing is a gap.
   - Each nullable column or optional attribute states why absence is legal.
   - Each invariant from step 4 appears, or its omission has a reason.

10. **Never propose a DynamoDB Scan without explicit human approval.** First try the base key, every GSI and LSI, a new GSI, a composite or overloaded key, and a sparse index. Only when none can serve the pattern: stop and ask the user to approve the scan. Give the reason no query works. Do not write scan code before the user approves.

11. **Note evolution.** Name what is hard to change later (primary keys, partition keys, id formats) and what is cheap (a new index, a column with a default). For a migration, cover the backfill, the cut-over, reversal, and how old and new data coexist.

12. **Write the output.** With a dossier, go to step 13. Without one, write it where the user asks, in this order:
    - At a glance (3 to 5 lines): entity count, the riskiest invariant, the hard-to-change choices, any unserved pattern.
    - Entities, invariants, relationships, access patterns, physical design, evolution, open questions.

13. **Write into the dossier.** Read `$defs` in `.dossier/dossier.schema.json` next to F for each block before you write it. No foundation revision yet (`D get F foundation.latest` prints "nothing"): create it with `D set F foundation @<file>`, where the file holds `{"revisions":[{"v":1,"date":"<YYYY-MM-DD>","blocks":[<first block>]}]}`. Write each further block to a JSON file, then run `D add F foundation.latest.blocks @<file>`:
    - One `entity` block per entity: `name`, `purpose`, `store`, `fields` (with `nullable` and a `note` on each nullable field), and `invariants` (each with `rule`, `source`, `enforcedBy`).
    - Relationships and access patterns: `table` blocks, ids `tbl-<name>-relationships` and `tbl-<name>-patterns`.
    - Physical design: `code` blocks (DDL, key schema) or `table` blocks (indexes with the patterns they serve).
    - Evolution: a `note` block.
    - Each modelling choice a reader would question: an `architectural` decision with `alternatives`, via `D add F decisions @<file>`.
    - At a glance:
      ```bash
      D merge F foundation.latest '{"summary":"...","hardestToChange":"...","riskiestInvariant":"...","gaps":"..."}'
      ```
    - A blocking open question: `D add F brief.open "<question>"`.
    - Run `D validate F`. Fix every problem it prints.

14. **Report.** Give the at-a-glance lines and any gap or approval the user must give. Nothing else.
