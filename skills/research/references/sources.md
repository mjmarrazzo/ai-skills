# Sources

Launch one `researcher` agent per source. Each launch text holds four parts: the questions, the source, the search method below, and the line budget. Ask for one fact per line in this form:

```
- <fact in under 25 words> — <URL, path:line, or issue key>
```

Tell every researcher: "Write `not found` when the source has no answer. If a tool fails with a login or auth error, set STATUS to blocked and name the tool in SUMMARY."

## Brief mode

The questions are fixed for each source. Replace `<name>`, `<kind>`, `<version>` and `<prior>`.

| Source | Search method | Budget |
|---|---|---|
| homepage or official docs | Fetch the homepage and the getting-started page. For an AWS service, use the AWS docs tool if one is connected, else the AWS docs site. Answer: what is it, core concepts, when not to use it. Service: billing dimensions, quotas, common IAM actions, features added in the last 6 months. | 30 |
| repo README | Fetch `https://raw.githubusercontent.com/<org>/<repo>/HEAD/README.md`. Answer: install command, main entry point, known sharp edges. | 15 |
| changelog or releases | Library, tool or platform only. Fetch `CHANGELOG.md` (or `HISTORY.md`, `RELEASES.md`, `NEWS.md`). If none exists, run `gh release list -R <org>/<repo> --limit 20` and `gh release view <tag> -R <org>/<repo>`. New brief: the main themes of `<version>`. Refresh: user-facing changes from `<prior>` to `<version>`, breaking changes first. Skip internal refactors and dependency bumps. | 20 |
| Confluence | Only for an in-house library, and only if a Confluence tool is connected. Search for `<name>`. Answer: purpose in the org, owning team, integration points. | 10 |

Map the answers into the brief: concepts into Mental model, sharp edges into Gotchas, changelog lines into the version row, URLs into References.

## Pre-task mode

The questions come from the user. The budget is 30 lines for each source.

| Source | Search method |
|---|---|
| local repo | Search the code with `rg`. Read the repo's AGENTS.md (or CLAUDE.md) and `docs/`. Cite `path:line`. |
| existing briefs | List `~/.ai-skills-data/tech-briefs/*/*.md`. Match names and aliases against the questions and the repo manifests (`package.json`, `go.mod`, `pyproject.toml`, `pom.xml`, `build.gradle.kts`, `Cargo.toml`). Read at most 5 briefs: TL;DR, Gotchas, Quotas & limits. Cite the file path. Mark a brief stale with the rule in `brief-format.md`. |
| official docs | Search the web for the vendor's own docs. Prefer the vendor's docs tool if one is connected (AWS docs, Microsoft Learn). Cite the URL. Ignore blogs unless the vendor wrote them. |
| Jira | Only if a Jira tool is connected. Search the project from the branch's ticket key (`git branch --show-current`, pattern `[A-Z][A-Z0-9]+-[0-9]+`). Include that ticket and its linked issues. Report key, summary, status and the updated date. Do not copy ticket bodies. |
| Confluence | Only if a Confluence tool is connected. Search with the question's key terms. Report page title, URL and one fact from each page. |
| recent PRs | Run `gh pr list --state merged --limit 30 --search "<key terms>" --json number,title,url,mergedAt,files`. Keep PRs whose files touch the paths in question. If `gh` fails, use `git log --since=6.months --format='%h %ad %s' --date=short -- <paths>`. |

## Digest tab JSON

Save this to `<workspace>/research.json`. Use one `note` block per question and one `table` block for the sources. Ids are lowercase letters, digits and hyphens.

```json
{
  "id": "research",
  "title": "Research",
  "blocks": [
    {
      "id": "r-fk-support",
      "type": "note",
      "title": "Does DSQL support foreign keys?",
      "body": "Yes, since mid-2026. Enforcement is at commit time. ([docs](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/working-with-foreign-key-constraints.html))"
    },
    {
      "id": "r-open",
      "type": "note",
      "title": "Open",
      "body": "- Is point-in-time restore available? No source answered it."
    },
    {
      "id": "r-sources",
      "type": "table",
      "title": "Sources",
      "columns": ["Source", "Status", "Facts"],
      "rows": [["official docs", "done", "6"], ["Jira", "blocked", "0"]]
    }
  ]
}
```

Leave out the `r-open` block when every question has an answer.
