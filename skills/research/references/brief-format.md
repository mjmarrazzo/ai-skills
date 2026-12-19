# Brief format

One brief per technology at `~/.ai-skills-data/tech-briefs/<ecosystem>/<name>.md`. Keep this format so older briefs stay readable. `schema_version` stays `2`.

## Frontmatter

```yaml
---
name: dsql                      # canonical name, matches the file name
display_name: Amazon Aurora DSQL
kind: service                   # library | service | platform | tool
ecosystem: aws-service          # from the list below
homepage: https://aws.amazon.com/rds/aurora/dsql/
repo: https://github.com/aws/aurora-dsql-samples   # omit when there is no public repo
aliases: [aurora-dsql, aws-dsql]
versions_explored: [2026-06-12, 2026-11-17]        # add to the end; never remove
version_last_seen: "2026-11-17"
created: 2026-06-12
updated: 2026-11-17             # change only when the file changes
tags: [database, sql, serverless]                   # at most 6
stale_threshold_days: 180       # optional; overrides the ecosystem default
see_also: [aws-service/dynamodb]                    # <ecosystem>/<name>; do not follow these automatically
schema_version: 2
---
```

- Library, tool: `versions_explored` holds release versions (`19.1.0`). `version_last_seen` is the highest.
- Service, platform: the values are dates (`2026-11-17`) or milestone ids (`dsql-ga`). `version_last_seen` is the newest one added.
- Some older briefs use `snapshots_explored` and `snapshot_last_seen`. Read them as the same fields. Keep the names the file already uses.

## Body sections, in this order

```
# <display_name> — Brief
## TL;DR                              one paragraph, at most 5 lines
## When to reach for it / When NOT to   two short bullet groups
## Mental model                       2 to 4 paragraphs of prose
## Common patterns                    at most 4 patterns; snippets at most 15 lines
## Pricing model                      service only: billing dimensions, not prices
## Quotas & limits                    service only: hard and soft limits
## IAM / permissions cheatsheet       service only: common actions and resources
## Gotchas                            at most 8 bullets; things a user WILL hit
## Specifics worth remembering        long-tail facts that are not gotchas
## Version history (newest first)     one table row per researched version
## References                         at most 8 canonical URLs
```

- Every section appears, even when empty. An empty section holds `_none yet_`.
- Leave the three service sections out of library, platform and tool briefs.
- Link to upstream docs for depth. Do not restate them, and do not write tutorials.

## Version history row

```
| Date examined | Version | Key changes since prior |
|---|---|---|
| 2026-11-17 | 2026-11-17 | Per-transaction limits added; JSON/JSONB and foreign keys now supported. |
```

- The newest row goes at the top. Never edit an older row.
- The last cell is 1 to 3 sentences on what changes for a user.
- The first row of a new brief says `(initial brief)`.
- When no changelog source answered a refresh, the row says `(no upstream changelog found; update by hand)`.

## Line caps

Count body lines with `awk 'f>=2{n++} /^---$/{f++} END{print n}' <file>`.

| kind | cap |
|---|---|
| library | 200 |
| service | 280 |
| platform | 220 |
| tool | 180 |

## Canonical name

Use the install name, lowercase, with hyphens.

| ecosystem | name source | example |
|---|---|---|
| `js`, `ts` | npm name; `/` in a scope becomes `__` | `@aws-sdk/client-s3` -> `aws-sdk__client-s3` |
| `python` | pip name | `fastapi` |
| `go` | last segment of the module path | `github.com/gin-gonic/gin` -> `gin` |
| `java`, `kotlin` | Maven artifactId | `spring-boot-starter-web` |
| `rust`, `ruby`, `dotnet`, `php`, `swift` | crate, gem, NuGet, Composer or SwiftPM name | `tokio` |
| `cli`, `npm` | binary name | `kubectl` |
| `aws-service`, `gcp-service`, `azure-service` | service code | `dsql`, `lambda` |
| `platform` | product name | `github-actions` |

Other ecosystems: `aws`, `gcp`, `azure` (SDKs), `gradle`, `maven`, `db`, `infra`, `general`.

## Staleness

A brief is stale when `updated` plus the threshold is before today. Say "stale" when you cite it. Do not refresh it unless the user asks.

Default thresholds in days: `js`, `ts`, `aws-service`, `gcp-service`, `azure-service`: 180. `rust`, `swift`, `npm`, `aws`, `gcp`, `azure`, `platform`: 270. All others: 365.
