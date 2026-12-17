---
name: api-builder
description: "Designs or reviews an external contract - REST endpoints, event or webhook payloads, a GraphQL schema, an RPC interface. Starts from the data model and callers. Triggers - \"design the API for\", \"what endpoints do we need\", \"design the event payload\", \"review this API\", \"how do we paginate\", \"versioning the API\". Not for table design (`data-model-builder`) or implementing an existing contract."
---

# api-builder

Design the contract from the callers' jobs, on top of a settled data model. A contract designed from the tables exposes storage. A contract designed from nothing needs scans.

## Checklist

1. **Get the data model.** Pick the first that exists:
   - Loaded from `spec` in this run: read `<workspace>/foundation-data-model.json`, the file `data-model-builder` returned.
   - A dossier: run `D get F foundation.latest` and read the `entity` and `table` blocks. Exit 2 with `not set` or `nothing at` means no foundation yet.
   - The repo's schema or migrations.
   - Neither: ask the user for it, or establish that there is no persistent state and design from the domain.

2. **Read existing contracts in the repo.** Match their conventions unless this change replaces them. The repo's convention beats every reference file.

3. **List the callers and their jobs.** One sentence per job, with who, how often and from where. Example: "The console lists a tenant's active API keys, newest first."

4. **Choose resources.** Map entities to resources, not tables. A join table is rarely a resource. A value object never is.
   - Nest (`/tenants/{tenantId}/api-keys/{keyId}`) only when the child has no meaning without the parent, is always reached through it, and shares its authorization.
   - Otherwise keep it flat with a filter (`/api-keys?tenantId=`).
   - Stop at two levels.
   - Take tenant scope from the credentials, not the path. Both present: the credentials win and the API rejects a mismatch. Say so.

5. **Choose operations.** For each one, record who may call it, what it returns, what it changes, and which access pattern it uses.
   - CRUD where callers edit the entity as data.
   - A named command where a state change has rules (`/api-keys/{id}/revoke`), not a `PATCH` that flips a status.
   - An operation with no access pattern behind it is a gap. Send it back to the data model (step 9).
   - Each operation is a thin handler (the IO edge) around a pure domain function, per the `fdm` skill.

6. **Decide the cross-cutting rules once, for the whole contract:**
   - Naming: casing, id format, timestamp format, absent versus null.
   - Lists: opaque cursor pagination, page-size limit, filters and sorts. Each filter and sort needs a key or index in the data model.
   - Writes: idempotency key or client id on creates and side effects. Version or ETag on updates. Partial-update rules.
   - Errors: one error shape, machine-readable codes, which errors are retryable. Validation errors name the field.
   - Authorization: where the API enforces it, and how the design guarantees tenant isolation.
   - Evolution: what is breaking, how additive changes ship, how the API signals deprecation. Make the likely next feature additive.
   - Performance: N+1 call sequences for one screen, payload size, caching.

   A small API narrows which operations exist. It never excuses an inconsistent error shape or an unbounded list.

7. **Load one protocol reference** that matches the contract:
   - `references/rest.md` for HTTP/JSON.
   - `references/events.md` for events, queues, webhooks, streams.
   - `references/graphql.md` for GraphQL.

8. **Check against the model.** Walk each operation to its access pattern. Walk each access pattern to the operations that use it. A pattern with no operation may be dead. An operation with no pattern is a gap.

9. **Write the output.** With a dossier, go to step 10. Without one, write it where the user asks, in this order:
   - At a glance (3 to 5 lines): resource count, the nesting choice most worth a veto, the riskiest cross-cutting rule, any gap.
   - Callers and jobs, resources, operations table, cross-cutting rules, evolution, gaps for the data model, open questions.

10. **Return the blocks to `spec`.** Never write `foundation` yourself. `spec` is its only writer.
    Read `$defs` in `.dossier/dossier.schema.json` next to F for each block. Write one file, `<workspace>/foundation-api.json`:
    ```json
    { "blocks": [ ], "decisions": [ ], "summary": "...", "hardestToChange": "...", "gaps": "..." }
    ```
    - Operations: one `table` block, id `api-<name>-ops`. Columns: `Operation`, `Method and path or topic`, `Authz`, `Access pattern`, `Errors`.
    - Request, response and event shapes: one `code` block each (`lang` is `json`, `graphql` or the schema language).
    - Cross-cutting rules and evolution: `note` blocks.
    - Each nesting or command-versus-CRUD choice: an `architectural` decision with `alternatives`, in `decisions`.
    - `summary`, `hardestToChange`, `gaps`: your at-a-glance lines. `spec` joins them with the data model's lines.
    - A gap for the data model goes in `gaps`. Tell the caller about it.
    - An approved foundation revision is never edited. A change to it goes back to `spec`, which runs `D revise` first.
    - Not loaded from `spec`: tell the user to load `spec` to write the file into the dossier.

11. **Report.** Give the at-a-glance lines and the gaps. Nothing else.
