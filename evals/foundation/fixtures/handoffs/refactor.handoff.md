# extract-scope-check — Handoff

**Goal (one sentence):** Extract the scope and permission checks in `internal/auth/resolve.go` into one `hasGrant` helper, with no behaviour change.

## At a glance
**Goal:** as above.
**Constraints:** no behaviour change; no storage or contract change.
**Still open:** none

**Foundations:** none — internal refactor behind unchanged repositories and an unchanged authorizer contract

## Repo orientation
- `internal/auth/resolve.go:44-46,66-68` — the two `slices.Contains` checks
