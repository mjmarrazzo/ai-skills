# Relational stores (Postgres family and other SQL)

Loaded at step 8 when the target is a SQL store. Principles first; the version-specific notes at the bottom date fastest.

## Mapping the logical model

- **Entity with identity → table.** Primary key is the identity from step 3. Prefer a stable surrogate (UUID or identity column) when the natural key can change; keep the natural key with a `UNIQUE` constraint when it cannot.
- **Collection with identity, query-by-element, or references → child table** with a foreign key to the parent and, usually, a composite primary key `(parent_id, element)` or its own surrogate. This is also what lets "who has scope X" be an index lookup instead of a scan through every row's blob.
- **Collection that is opaque and always read and written whole → `jsonb` (or similar).** Name the reason in the model. If the reason is "it was a slice in the old struct", it is not a reason.
- **Many-to-many → join table** with both foreign keys and a composite primary key.
- **Value objects** (an address, a money amount) → columns on the owning table, or a composite type, not a table.

## Constraints are cheap documentation that the database enforces

- `NOT NULL` is the default. A nullable column needs the domain reason absence is legal.
- `FOREIGN KEY` for every required relationship. Pick `ON DELETE` deliberately: `RESTRICT` when the child must not silently disappear, `CASCADE` when the child has no meaning without the parent (and you have accepted the blast radius of one delete), `SET NULL` only when the relationship is genuinely optional.
- `UNIQUE` for every "does this already exist" check the code performs. An application-only check races.
- `CHECK` for enumerations and simple ranges the code validates.

Where FK enforcement costs something, find out **which** operations pay it. In most engines FK checks run on inserts, updates and deletes of the referencing or referenced rows, not on `SELECT`. A read-heavy hot path usually pays nothing for them.

## Indexes from patterns

- Each index lists the access patterns it serves.
- The leading columns are the equality predicates of the pattern, then the range or sort column.
- A foreign key column that is used to find children (or that cascades) usually wants an index. Many engines do not create one automatically.
- Partial indexes for patterns that only ever ask for a subset (`WHERE revoked_at IS NULL`).
- Covering (`INCLUDE`) columns only for a measured hot path; they cost write amplification.

## Questions to settle

- Which side of each relationship is queried from? That decides where the index goes.
- What does a delete of the top-level parent do, end to end?
- Which uniqueness rules are per-tenant (`UNIQUE (tenant_id, name)`) rather than global?
- Timestamps: `timestamptz`, and who sets them (database default or application)?

## Version-sensitive notes

Check against current documentation; these change.

- Postgres `GENERATED ... AS IDENTITY` is preferred over `serial` in current versions.
- `jsonb` supports GIN indexes, but a GIN index on a blob is usually a sign the blob should have been a table.
