# Aurora DSQL

Load at step 6 together with `relational.md` when the target is Aurora DSQL. Everything in `relational.md` applies. This file lists only what differs.

**Dated content.** DSQL's feature set has moved quickly. Before relying on any line below, confirm it against the current DSQL user guide (the `aws-documentation` MCP server, or a `tech-brief` on DSQL if one exists). When a line is wrong, the docs win; update this file.

Last checked against AWS docs: 2026-12-01.

## Concurrency model

- Optimistic concurrency: conflicting transactions fail at commit with a serialization error (SQLSTATE `40001`, `OC000`) instead of waiting on locks. Every write path needs a bounded retry, and that is part of the design, not an afterthought.
- Keep transactions small. Hot rows whose **key** columns change often cause conflicts; keep referenced keys stable and put changing values in non-key columns.

## Foreign keys

- Supported, including `NO ACTION`, `RESTRICT`, `CASCADE`, `SET NULL`, `SET DEFAULT`, and deferrable FKs (deferral is FK-only).
- Enforcement adds reads to **DML** on referencing and referenced tables (inserts, updates, deletes). Plain reads do not pay it. For a read-heavy hot path such as an authorizer, the FK cost lands on admin writes, not on the request path, so that cost is rarely a reason to drop an FK.
- A concurrent delete of a referenced row and an insert of a referencing row conflict at commit, so one of them retries. Plan for that in the write paths that create children.

## Things to verify before designing around them

Each of these has differed between DSQL releases. Check the current docs rather than assuming either way:

- Sequences and identity columns, versus application-generated UUIDs.
- `jsonb` / `json` as stored column types, and which operators and indexes work on them.
- Index creation on a populated table (asynchronous, and the syntax for it).
- Triggers, extensions, temporary tables, `TRUNCATE`.
- Per-transaction limits on rows modified and on transaction duration. These affect backfills: batch them.
- Multi-region behaviour and the consistency of reads in a peer region.
