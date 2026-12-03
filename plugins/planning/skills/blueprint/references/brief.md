# Writing `brief`

The brief is what nothing downstream can regenerate: what the user asked for, why, the constraints and where each came from, and what was deferred. A fresh model, or the user a week later, reads it to pick the work up cold.

Mechanics (commands, paths, ids): `<workspace>/.dossier/GUIDE.md`. Shape: `$defs.brief` in `<workspace>/.dossier/dossier.schema.json`.

Write it once, as one object, when discovery ends:

```bash
node <workspace>/.dossier/dossier.mjs set <workspace>/dossier.json brief @<workspace>/draft-brief.json
```

| Field | What goes in it |
|---|---|
| `what` | One sentence, plain language: what is being built. The first thing the human reads. |
| `why` | Two to four sentences: the business or product reason, why now, what changes for users or other systems. |
| `constraints` | Everything the spec must satisfy. `source` is mandatory and specific: "user, in discovery", "ticket acceptance criteria", "AWS quota", "existing API contract `api.yaml:293`". |
| `outOfScope` | What came up and was deferred, each with `why`. Saves the next reader re-litigating it. |
| `qa` | The discovery questions and answers, verbatim in substance. `implication` is the one line the answer changes. |
| `open` | Questions discovery could not settle. Each blocks the spec until answered; leave the array out when there are none. |
| `foundations` | `kinds`: which of `persistent-data`, `external-contract`, `event-schema`, `file-format`, `library-interface` this change adds or alters. Empty `kinds` needs a `reason` that holds up. |
| `orientation` | Where the work lives: `path` (with a line range when it helps) and a one-line `role`. |
| `conventions` | What a fresh reader would not infer from the files: test approach, error-handling style, naming rules a bundler enforces. Not verify commands; those belong to plan tasks. |
| `known` | Gotchas and stack facts from `.claude-knowledge/`, tech briefs or research, each with its `source`. |
| `pointers` | Related docs, prior PRs, upstream contracts. `ref` is a path or URL. |

## Rules

- **Cite upstream contracts; do not reproduce them.** Give the two or three facts that constrain the design and a `pointers` entry (`../other-repo/docs/api.yaml:293-441`). The full contract belongs in the foundation.
- **Link to source files; do not paraphrase them.** `orientation` is a map, not a summary.
- **`foundations` decides whether a foundation phase runs.** Err toward listing a kind when unsure. A foundation phase that finds nothing costs one short subagent; a missed one is the failure the phase exists to prevent.
- **Continuing earlier work:** deferred decisions from the previous workspace's dossier go into `constraints` or `outOfScope` with `source: "carried over from <prior workspace>"`. A decision that matters is a constraint; one that does not should not be restated.
- **Auto mode:** every assumption you would have asked about is an `auto` decision in `decisions`, not a line in the brief.
