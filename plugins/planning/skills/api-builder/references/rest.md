# HTTP / REST

Load when the contract is HTTP/JSON. The repo's existing conventions outrank everything here.

## Methods and status codes

- `GET` is safe and cacheable. `PUT` replaces and is idempotent. `PATCH` partially updates; state which semantics apply (merge patch or JSON Patch). `DELETE` is idempotent: a second delete returns the same outcome, or `404` if the repo's convention says so.
- `POST` to a collection creates. `POST` to `/{id}/{verb}` is a command (`/api-keys/{id}/revoke`).
- `201` with a `Location` header (or the created body) on create. `204` when there is no body. `409` for a conflict with current state, `412` for a failed precondition (`If-Match`), `422` or `400` for validation, by the repo's convention.
- `401` means "who are you?" and `403` means "not allowed". For resources in another tenant, `404` hides their existence, which is usually what you want.

## Shapes

- One error shape across every endpoint, for example `{ "error": { "code": "...", "message": "...", "details": [...] } }`, or RFC 9457 problem details if the repo uses them.
- List responses: `{ "items": [...], "nextCursor": "..." }`. Omit the cursor on the last page; avoid total counts unless a caller truly needs one, because counting is expensive on most stores.
- IDs as strings, even when numeric, so they never lose precision in JavaScript clients.
- Timestamps in RFC 3339, UTC.

## Idempotency and concurrency

- An `Idempotency-Key` header on `POST`s with side effects. The server stores the first response per key for a bounded window and replays it.
- `ETag` plus `If-Match` for optimistic concurrency on updates, especially when two humans may edit the same resource.

## Versioning

- Additive changes (new optional fields, new endpoints) are not breaking. Clients must ignore unknown fields; say so in the contract.
- Removing or renaming a field, tightening validation, or changing a meaning is breaking. Ship it as a new version (path `/v2` or a header, per the repo) with a deprecation window for the old one.
