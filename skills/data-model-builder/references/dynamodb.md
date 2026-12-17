# DynamoDB and other key-value / wide-column stores

Loaded at step 8 when the target is DynamoDB (or a similar store such as Cassandra or Bigtable, adjusting the vocabulary). In these stores the access patterns **are** the schema, so the step 7 table must be complete before any key is chosen.

## Principles

- **Keys are designed from patterns, not entities.** List every pattern with its inputs. The partition key is what the hot patterns always know; the sort key gives the range or ordering they need.
- **Item collections:** items sharing a partition key are read together cheaply. Put a parent and the children that are read *with* it under one partition key (`PK=TENANT#t`, `SK=APIKEY#k`, `SK=APIKEY#k#SCOPE#s`).
- **GSIs serve the patterns the base key cannot.** Each GSI names its patterns. GSIs are eventually consistent; any pattern that needs read-your-writes cannot use one.
- **Single-table versus multi-table:** single-table pays off when patterns fetch heterogeneous items together. When entities are never read together, separate tables are simpler to reason about and to operate. Pick per the patterns, not per fashion.

## Invariants have no database enforcer

There are no foreign keys or check constraints. Every invariant from step 4 needs an explicit mechanism:

- **Uniqueness:** a conditional put (`attribute_not_exists`), or a separate uniqueness item written in the same transaction.
- **Relationships:** a transactional write that checks the parent exists (`ConditionCheck`), or an accepted, documented risk of orphans with a cleanup path.
- **Required fields:** validation at the single write path. Name which path that is.

Write down which invariants are enforced by condition expressions, which by transactions, and which only by convention. "Only by convention" is a risk to accept explicitly.

## Scans

Tables hold tens of millions of items. A pattern that needs a `Scan` is a design gap. Never propose a scan without explicit human approval.

1. Try a `Query` on the base table's partition and sort key.
2. Try every existing GSI and LSI.
3. Try a new GSI, a composite or overloaded key, or a sparse index.
4. None works: stop and ask the user to approve the scan. Say why no query or index can serve the pattern. Write no scan code until the user approves.

## Questions to settle

- Hot partitions: does one tenant or one key take a disproportionate share of traffic?
- Item size growth: does a list inside an item grow without bound? (The item size limit makes this an availability risk, not just a performance one.)
- TTL: which items expire, and what reads must tolerate an expired-but-not-yet-deleted item?
- Strongly consistent reads: which patterns need them, and are those patterns on the base table?

## Version-sensitive notes

Check the current DynamoDB documentation for limits (item size, transaction item count, GSI count per table) before designing close to them.
