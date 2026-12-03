---
name: api-builder
description: Use this skill whenever an external contract needs designing or reviewing — HTTP/REST endpoints, an event or message schema, a GraphQL schema, or an RPC/service interface that other code or teams will call. Triggers on "design the API for", "what endpoints do we need", "how should the routes look", "design the event payload", "what should this webhook send", "review this API", "nested resource", "CRUD for X under Y", "how do we paginate", "versioning the API". Starts from the data model and the callers' jobs, then designs resources, operations, errors, pagination, idempotency and evolution around them. Also invoked by `blueprint` phase=foundation with `caller=blueprint`. Do NOT trigger for implementing a handler against a contract that already exists (that is execution), for schema/table design on its own (that is `data-model-builder`), or for calling a third-party API.
---

# api-builder

Design the contract around how callers use the system, on top of a data model that is already settled. The contract is what other people build against. It outlives the implementation behind it, so it gets the thought first.

**Announce at start:** "Using api-builder: callers and their jobs first, then resources and operations, then the cross-cutting rules."

## Why this order

An API designed from the tables exposes the storage and is hard to evolve: every schema change becomes a breaking change. An API designed from nothing ignores what the data can serve cheaply and ends up with filters that need scans. So: data model first (from `data-model-builder`, or the existing schema), then the callers, then the contract that serves the callers within what the model supports. When a caller's need has no access pattern behind it, that is feedback for the data model, not something to paper over in a handler.

## Inputs

- The data model: entities, relationships, access patterns. In a blueprint run these are the `entity` and `table` blocks already in the dossier's `foundation` (`get <workspace>/dossier.json foundation.latest`). Standalone, read the schema or ask for it. If there is genuinely no persistent state, say so and design from the domain.
- Existing contracts in the repo. Match their conventions unless the change is meant to replace them.
- **`caller=blueprint`:** `WORKSPACE_PATH`. Write the contract as blocks in the dossier's `foundation` section (below) and return blueprint's fixed-shape report.

## The process

### 1. Callers and their jobs

Who calls this (a browser app, another service, a partner, a batch job, a human with curl)? What is each one trying to get done, how often, and from where? A partner integration and an internal admin screen deserve different trade-offs. Write the jobs as sentences ("the console lists a tenant's active API keys, newest first").

### 2. Resources

- Map **entities** to resources, not tables. A join table is rarely a resource; a value object never is.
- **Nesting:** put a resource under its parent (`/tenants/{tenantId}/api-keys/{keyId}`) when it has no meaning without the parent, is always reached through it, and its authorization is the parent's. Keep it **flat with a filter** (`/api-keys?tenantId=`) when callers reach it across parents, or address it by its own ID alone. Stop at one or two levels: deep paths make every client carry IDs it does not need, and they lock the hierarchy in place.
- Decide where identity comes from. A tenant scope taken from the caller's credentials is safer than one taken from the path, because the path can be edited and the token cannot. If both are present, say which one wins and that a mismatch is rejected.

### 3. Operations

- CRUD where the entity is really edited as data.
- **Commands** where a state change carries rules (revoke a key, approve a request, rotate a secret). A named action is clearer, and easier to authorize and audit, than a `PATCH` that happens to flip a status field.
- For each operation: who may call it, what it returns, what it changes, and which access pattern it uses. An operation that maps to no access pattern is a gap; send it back to the data model.

### 4. Cross-cutting rules

Decide each of these once for the whole contract, then apply it everywhere. Consistency is most of what "easy to use" means.

- **Naming and shapes:** casing, ID format, timestamp format, how absent and null differ (if they do).
- **Lists:** pagination (prefer opaque cursors, which survive inserts and do not force the store to count), page-size limits, and which filters and sorts exist. Each filter or sort must be backed by an index or key from the data model.
- **Writes:** idempotency for creates and anything with side effects (an idempotency key or a client-supplied ID), concurrency control for updates (a version or ETag), and partial-update semantics.
- **Errors:** one error shape, machine-readable codes, and which errors are retryable. Validation errors name the field.
- **Authorization:** where it is checked, and how tenant isolation is guaranteed rather than hoped for.
- **Evolution:** what counts as a breaking change, how additive changes ship, how a version or a deprecation is signalled. Design so that the most likely next feature is additive.
- **Performance:** chatty call sequences (N+1 round trips for one screen), payload size, cacheability.

### 5. Check against the model

Walk each operation back to the access pattern it uses, and each access pattern forward to the operations that use it. Patterns no operation uses may be dead; operations with no pattern are gaps.

## Rigor does not scale down with the work

A small API or a spike narrows **which** operations exist. It does not excuse an inconsistent error shape or an unbounded list. Those are the parts that are hard to change once a caller depends on them.

## Protocol references

Load **only** the one that matches the contract:

- `references/rest.md`: HTTP/JSON APIs.
- `references/events.md`: events, messages, webhooks, queues.
- `references/graphql.md`: GraphQL schemas.

They hold the conventions that date. When a repo already has a convention, the repo wins.

## Output

The contract section, in this order: callers and jobs → resources (with nesting decisions) → operations (with authorization and access pattern per row) → cross-cutting rules → evolution notes → gaps sent back to the data model → open questions. Lead with a three-to-five-line **at a glance**: resource count, the nesting decision most worth vetoing, the riskiest cross-cutting choice, any gap.

**`caller=blueprint`:** the output is blocks appended to the current `foundation` revision in `<workspace>/dossier.json`, not a document. Read `<workspace>/.dossier/GUIDE.md` for the commands and blueprint's `references/foundation.md` for the block mapping: operations as a `table` block (Operation, Method and path or topic, Authz, Access pattern, Errors), request, response and event shapes as `code` blocks, cross-cutting rules and evolution as `note` blocks, nesting choices as `architectural` decisions. The at-a-glance lines go into the revision's `summary`, `hardestToChange` and `gaps`, merged with what the data model already put there. A gap sent back to the data model goes in `gaps` and in your report's `EYES-ON`.

## Anti-patterns

- **Exposing tables.** Resources follow entities and callers, not storage.
- **A filter with no index behind it.** It works in test and scans in production.
- **Deep nesting for neatness.** Every level is an ID the caller must carry, forever.
- **Status flips as `PATCH`.** State changes with rules are commands.
- **Per-endpoint conventions.** Decide pagination, errors and idempotency once.
