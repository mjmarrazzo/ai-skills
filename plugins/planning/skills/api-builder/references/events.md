# Events, messages, webhooks

Load when the contract is asynchronous: domain events, queue messages, webhooks, stream records.

## Questions to settle

- **Event or command?** An event says something happened (`ApiKeyRevoked`) and has any number of consumers. A command asks one consumer to do something. Naming follows: past tense for events, imperative for commands.
- **Thin or fat payload?** A thin event (IDs plus the change) forces consumers to call back, which couples them to your API and races with later changes. A fat event (the state after the change) is self-contained but makes its payload a contract. Choose per consumer needs, and say which.
- **Ordering:** what ordering do consumers rely on, and what provides it (a partition or group key, a sequence number)? Assume no global order.
- **Delivery:** at-least-once is the realistic default. Every consumer must be idempotent, so every event needs a stable unique ID. Say how a consumer detects a duplicate.
- **Envelope:** event ID, type, schema version, occurred-at, producer, and correlation or causation IDs. Keep the envelope identical across event types.
- **Failure:** retry policy, dead-letter destination, poison-message handling, and who gets told.

## Evolution

- Version the schema in the envelope. Consumers ignore unknown fields.
- Additive fields are safe. Removing or renaming a field, or changing its meaning, needs a new event type or version, with both published during a transition.
- A schema registry or shared type package, if the repo has one, is where the contract lives.

## Infrastructure coupling

When a queue or Lambda consumes the message, check that the visibility timeout exceeds the consumer's maximum processing time. Otherwise a message becomes visible again mid-processing and is handled twice.
