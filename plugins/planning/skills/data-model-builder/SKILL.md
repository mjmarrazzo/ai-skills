---
name: data-model-builder
description: Use this skill whenever persistent data needs designing or redesigning — a new table, collection or entity; a schema change; porting repositories from one store to another (DynamoDB to Postgres/DSQL, Mongo to SQL, and so on); "design the schema", "model this data", "what tables do we need", "what indexes do we need", "review this data model", "how should I store X", "what's the access pattern". Works from entities, invariants and access patterns first, then derives keys, constraints and indexes from them, so the physical schema is justified rather than mechanically mapped from code structs. Also invoked by `blueprint` phase=foundation with `caller=blueprint`. Do NOT trigger for a query-tuning question on a schema nobody is changing, for writing a single migration the user already designed, or for API endpoint design (that is `api-builder`, which consumes this skill's output).
---

# data-model-builder

Model the domain first, then the storage. Keys, constraints and indexes fall out of entities, invariants and access patterns. They are never read off the shape of today's structs.

**Announce at start:** "Using data-model-builder: entities and invariants first, then access patterns, then keys and indexes."

## Why this order

A schema is the hardest part of a system to change later. Code can be refactored in an afternoon; a primary key, a partitioning choice, or a missing constraint that let bad rows in will cost a migration and a backfill. So the model gets the most thought, and it gets that thought *before* the code that depends on it.

The common failure is mechanical mapping: read the existing structs and turn each field into a column. A slice becomes a `jsonb` column, a `*string` or an `omitempty` tag becomes a nullable column, a string ID becomes an unconstrained text column. The result compiles, and it loses everything the domain guarantees. Struct tags describe what the **old store** needed to serialize. They are evidence about the old storage, not about the domain.

## Inputs

- The goal of the change and the repo root.
- **Standalone:** whatever the user gave you. Ask for the code or the existing schema if neither is present.
- **`caller=blueprint`:** `WORKSPACE_PATH`, with the brief in `<workspace>/dossier.json` (`get … brief`). Write your output as blocks in the dossier's `foundation` section (below) and return blueprint's fixed-shape report, not the content.

## The process

Work through these in order. Each step feeds the next; skipping ahead is how indexes end up serving no pattern and patterns end up served by no index.

### 1. Find the evidence

When code already exists (a port, an extension, a migration), the domain's rules live in it: validation functions, constructors, defaulting logic, the callers of every repository method, and any value that is resolved or substituted at read time. Read those, not just the storage layer. When nothing exists yet, the evidence is the requirements and the user. Ask about lifecycle and ownership, because those are rarely written down.

### 2. Entities

For each thing the system stores:

- Does it have **identity** (it is referenced, updated, deleted on its own), or is it a **value** that only exists inside something else?
- What is its identity: a natural key, a surrogate, a composite? Can the natural key ever change?
- **Lifecycle:** who creates it, what mutates it, can it be deleted, is deletion soft or hard, does anything expire it?
- **Ownership:** does it belong to a parent (a tenant, an account, a user)? Can it outlive that parent?

### 3. Invariants

List every rule that must hold, each with its source (`file:line` for code, or "user, discovery Q3"). Look especially for:

- Fields that validation always requires, even when the storage struct marks them optional.
- **Sentinels:** an empty string, zero, or a magic value that the code resolves to a real thing. An empty tenant ID that resolves to a platform tenant on every read means the relationship is **always present**. The sentinel is a storage shortcut, not optionality. Model the real thing (a real row, a real foreign key) and keep the sentinel out of the new schema.
- Uniqueness the code checks before writing (a "does this already exist" read is an unenforced unique constraint).
- State machines: values that only move in certain directions.

For each invariant, decide **where it is enforced**: by the store (constraint, key, check), by the application, or both. Give the reason for the choice. The default is the store, because the store is the only enforcer every writer passes through, including the next service, the backfill script and the person running SQL by hand. Moving an invariant out of the store needs a stated reason, and "it costs a read" is only a reason once you have checked *which* operations pay that cost (see the storage reference).

### 4. Relationships

For each relationship: cardinality, required or optional, who owns whom, and what happens on delete (cascade, restrict, orphan). Each one gets a **verdict** on enforcement, with a reason.

Collections inside an entity need particular care. For each list or map field, ask:

- Does an element have identity of its own, or get referenced from elsewhere?
- Is it ever queried, filtered or joined on by element ("which keys have scope X")?
- Does it reference another entity (each element is an ID of something)?
- Is each element drawn from a **vocabulary** the system defines: scopes, permissions, roles, feature flags? A vocabulary is an entity in its own right, even if the code keeps it as bare strings. Give it a table, and make the collection a join table to it, so that a typo is rejected, a renamed scope is one update, and "who holds scope X" is answerable.
- Is it updated an element at a time, concurrently?

Any yes points to a child table or item with its own key and a relationship to the parent. An opaque document column is right only when the collection is always read and written whole, never queried by element, references nothing, and is not drawn from a vocabulary. Say which case applies.

A child table can lose an invariant the blob kept easily, such as "at least one element". That is not a reason to fall back to the blob. Enforce the lost invariant at the single write path, and write down where it is enforced.

### 5. Access patterns

Enumerate **every** read and write the system performs. Include writes, deletes and cascades, not just reads. For each:

| Pattern | Caller (file:line) | Hot path? | Inputs | Returns | Consistency | Order / page |
|---|---|---|---|---|---|---|

When porting, there should be one row per repository method at minimum, so count them and make sure the numbers match. Flag hot-path patterns (per request, per auth, per message) separately from admin and batch ones, because they deserve different trade-offs.

### 6. Physical design

Only now choose keys, tables or items, constraints and indexes, using the storage reference for the target store:

- Each index names the pattern or patterns it serves. An index serving no pattern is cost with no benefit.
- Each pattern names the key or index that serves it. A pattern served by nothing is a full scan waiting to happen, so call it out as a gap.
- Each nullable column or optional attribute states why absence is a legal state of the domain.
- Each constraint from step 3 appears, or its omission is justified.

### 7. Evolution

Note what will be hard to change later (primary keys, partition keys, identity formats) and what stays cheap (adding an index, adding a column with a default). Spend the review effort on the hard ones. For a migration, cover the backfill, the cut-over, reversibility, and how old and new data coexist during the transition.

## Rigor does not scale down with the work

A spike or a small change narrows **which** entities and patterns are in scope. It does not make the model in scope any less careful. A spike that skips constraints answers the wrong question, because it measures a system that will not exist. When a brief says "proportionate" or "keep it light", apply that to the scope, and keep the reasoning at full strength.

## Storage references

Load **only** the one that matches the target store, and only at step 6:

- `references/relational.md`: Postgres-family and other SQL stores. Normalization, constraints, index types.
- `references/dynamodb.md`: DynamoDB and other key-value / wide-column stores. Single-table design, GSIs, item collections.
- `references/dsql.md`: Aurora DSQL specifics on top of `relational.md`.

These files hold the parts that date. When one disagrees with the store's current documentation, the documentation wins; note the discrepancy so the reference gets updated.

## Output

The data-model section, in this order: entities → invariants (with sources and an enforcement decision each) → relationships (with verdicts) → access patterns (table) → physical design (keys, constraints, indexes, each justified) → evolution notes → open questions. Lead with a three-to-five-line **at a glance** a reviewer can read in under a minute: entity count, the riskiest invariant, the hard-to-change choices, any unserved pattern.

**`caller=blueprint`:** the output is the `foundation` section of `<workspace>/dossier.json`, not a document. Read `<workspace>/.dossier/GUIDE.md` for the commands and blueprint's `references/foundation.md` for the block mapping: one `entity` block per entity with its fields and invariants (`source` and `enforcedBy` on each), relationships and access patterns as `table` blocks, physical design as `code` (DDL, key schema) or `table` blocks, evolution as a `note`, modelling choices as `architectural` decisions. The at-a-glance lines are the revision's `summary`, `hardestToChange`, `riskiestInvariant` and `gaps`. Open questions that block go in `brief.open`.

Standalone: write it where the user asks, or into the conversation if it is short.

## Anti-patterns

- **Mapping structs to columns.** Slices to blobs, `omitempty` to nullable. Model the domain, then map.
- **Treating a sentinel as optionality.** An empty value that always resolves to something real is a required relationship.
- **Indexes without patterns, patterns without indexes.** Every index serves a named pattern, and every pattern is served.
- **Framing constraints as a cost to minimise.** They are the default; dropping one is the decision that needs a reason.
- **Reading only the repository layer.** The invariants are in validation, constructors and callers.
