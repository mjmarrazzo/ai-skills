# GraphQL

Load when the contract is a GraphQL schema.

## Questions to settle

- **Types follow the domain, not the tables.** Relationships become fields; join tables usually disappear.
- **Nullability:** a non-null field that later fails to resolve takes its parent down with it. Make fields non-null only where the data model guarantees them (the invariants from `data-model-builder`), and nullable where a resolver can fail independently.
- **Lists:** use connections (cursor pagination) for anything unbounded. Plain lists are only for small, bounded collections.
- **N+1:** every relationship field is a potential query per parent. Name the batching mechanism (dataloader or similar) and check that each batched lookup has an access pattern and index behind it.
- **Mutations as commands:** `revokeApiKey(id)` over a generic `updateApiKey(status:)`. Return a payload type that carries the result and user-facing errors.
- **Authorization** per field or per type, enforced in resolvers or a directive. Say which.
- **Cost:** query depth and complexity limits, so one client cannot ask for the whole graph.

## Evolution

- Add fields freely. Deprecate with `@deprecated(reason:)` before removing.
- Changing a field from nullable to non-null breaks clients' assumptions in one direction, and the reverse breaks them in the other. Treat both as breaking.
