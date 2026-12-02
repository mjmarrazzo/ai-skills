# foundation.v<N>.md template

The foundation is the part of the change that everything else is built on and that is hardest to change later: the persistent data model, an external contract, an event schema, a file or config format, a public library interface. Blueprint settles it **before** the spec, so the technical design is written against something decided instead of deciding it in passing in section six.

## Which foundations does this work have?

Answer this first, from `handoff.md` and the repo. List every kind that applies, and the ones ruled out with a one-line reason:

| Kind | It applies when the change… | Guidance |
|---|---|---|
| Persistent data | adds, changes, ports or migrates stored state | `data-model-builder` |
| External contract | adds or changes an API other code or teams call | `api-builder` (`references/rest.md`, `graphql.md`) |
| Event / message schema | publishes or consumes events, messages, webhooks | `api-builder` (`references/events.md`) |
| File / config format | defines a format someone else writes or parses | § Other foundations below |
| Public library interface | changes exported types or functions other packages import | § Other foundations below |

None apply (a pure refactor behind an unchanged interface, a docs change, a bug fix inside existing contracts) → there is no foundation. Write nothing here; blueprint records the skip in `decisions.md`.

Several apply → do them in dependency order: data model first, then the contracts built on it.

## Shape

```markdown
# <Slug> — Foundation

> Goal and constraints: `handoff.md`. The spec and plan build on this document and do not restate it.

## At a glance

**Foundations:** <kinds present> · ruled out: <kinds, one-word reason each>
**Hardest to change later:** <the one or two choices that cost a migration to undo>
**Riskiest invariant:** <one line, with source>
**Gaps:** <unserved access patterns, operations with no pattern, or "none">
**Review:** <verdict line from the foundation review>

## Data model
<data-model-builder's output order: entities → invariants (source + enforcement) →
relationships (verdict each) → access patterns (table) → physical design (each index
names its pattern; each nullable names its reason) → evolution>

## Contract
<api-builder's output order: callers and jobs → resources (nesting decisions) →
operations (authz + access pattern per row) → cross-cutting rules → evolution>

## Other foundations
<one subsection per file/config format or library interface>

## Open questions

## Review record
**Reviewers:** <provenance stamp>
<substantive changes made from review>
```

Each section is as long as the work needs. A single new table with two patterns is half a page, not absent.

## Other foundations

For a file or config format, or a public library interface, think through:

- **Who consumes it**, and which of them you cannot update in lockstep.
- **The invariants**: required versus optional, defaults and who applies them, validation and where it happens.
- **Compatibility**: what a consumer on the old version sees from the new producer, and the reverse.
- **Evolution**: what counts as breaking, and how a breaking change ships.

## Downstream rules

- The **spec** cites this document for the data model and contracts, and adds only what the foundation does not decide (connections, retries, deployment, behaviour). If drafting the spec shows the foundation is wrong, the spec drafter stops and raises it rather than diverging silently. A foundation change is a revision (`foundation.v<N+1>.md`), not a quiet edit in the spec.
- The **plan** gives every table, constraint, index, endpoint and event in the foundation a task, and orders schema and migration tasks before the code that uses them.
