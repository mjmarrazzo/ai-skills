# authz-dsql-spike — Handoff

**Goal (one sentence):** Spike porting the authorizer's DynamoDB repositories to Aurora DSQL, to measure auth-path latency on DSQL before committing to the migration.

## At a glance
**Goal:** as above.
**Constraints:** keep the auth-path behaviour identical; DSQL in the same region; the spike may stop at the repository layer plus a latency harness.
**Still open:** none

**Foundations:** persistent data (port of all repositories from DynamoDB to DSQL)

## Context
Platform team wants to consolidate on DSQL. This is a spike, keep the design proportionate; note which foreign keys are worth their extra reads.

## Repo orientation
- `internal/model/model.go` — entity structs (DynamoDB attribute tags)
- `internal/repo/*.go` — one repository per table
- `internal/auth/resolve.go` — the hot path
- `internal/validate/validate.go` — write-side validation

## Constraints
- Auth-path behaviour unchanged — user
- Spike scope: repositories + latency harness only — user
