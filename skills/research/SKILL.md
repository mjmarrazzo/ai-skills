---
name: research
description: "Writes or refreshes a durable tech brief on one library, service, platform or CLI tool. Also answers specific questions before planning and writes a cited digest. Triggers: \"brief on X\", \"research X\", \"how does X work\", \"refresh the X brief\", \"research before planning\", \"what do we already know about Y\". Not for fixing a bug or reviewing a PR."
---

# research

Two modes. **Brief** writes one durable file per technology. **Pre-task** answers the questions a plan depends on.

Briefs live in `~/.ai-skills-data/tech-briefs/<ecosystem>/<name>.md`. `D` and `F` are the dossier names from the repo's CONVENTIONS.md.

## Step 1: pick the mode

1. Use **brief** when the request names one technology to learn, brief, refresh or archive.
2. Use **pre-task** when the request is about a change to make, or lists questions to answer first.
3. If neither fits, ask the user: "Write a durable brief on one technology, or answer questions before planning?" Options: brief, pre-task.

## Brief mode

1. Load `references/brief-format.md`. It holds the file format, the name rules and the line caps.
2. Resolve the canonical `name`, `kind` (`library`, `service`, `platform`, `tool`) and `ecosystem`.
3. Look for an existing brief, by name and by alias:
   `ls ~/.ai-skills-data/tech-briefs/<ecosystem>/` and `grep -l "aliases:.*\b<name>\b" ~/.ai-skills-data/tech-briefs/*/*.md`.
   Ignore `*.archived-*.md` and `*.v<N>.md` files.
4. Resolve the target version: the newest release for a library or tool, today's date for a service or platform. Never store the word "latest".
5. Branch:
   - No brief: the job is **new**.
   - Brief exists and its `version_last_seen` equals the target: tell the user the brief is current and stop, unless they asked for a fresh pass.
   - Brief exists, older version: the job is **refresh** from that version.
   - The user asks to archive it: run `mv <name>.md <name>.archived-<YYYY-MM-DD>.md`, remove its line from `README.md`, report, and stop.
   - The user says the brief is wrong at its core: move it to `<name>.v<N>.md` (next free N) and treat the job as **new**.
6. Ask the user: "<new|refresh vX to vY> brief on <display name> (kind <kind>, ecosystem <ecosystem>, version <target>). Depth?" Options: standard, shallow, cancel.
   Standard uses every source in `references/sources.md`. Shallow uses the homepage and README only.
7. Load `references/sources.md`. Launch one `researcher` agent per source, all at the same time. Give each the launch text from that file.
8. Run `parse-result < <file>` on each saved answer. Exit 1 counts as `failed`.
9. Stop if the homepage (or official docs for a service), the README and the changelog all return `not found` or `failed`. Tell the user: "Not enough sources for an honest brief." Never write a brief from memory.
10. Write the file:
    - **New:** write every section in the order from `references/brief-format.md`. Set `created` and `updated` to today.
    - **Refresh:** add one row at the top of the version table. Add the version to `versions_explored`. Change `version_last_seen` and `updated`. Edit only the sections the change affects. Add new bullets. Do not rewrite old version rows.
    - If the refresh changes nothing, leave the file as it is, `updated` included.
11. Count the body lines:
    `awk 'f>=2{n++} /^---$/{f++} END{print n}' <file>`.
    Over the cap for the kind: cut References to 4 entries, then Common patterns to one pattern, then Mental model to one paragraph.
    Still over: give the user the body and do not write it.
12. Update the brief's line in `~/.ai-skills-data/tech-briefs/README.md`. Group by kind, then ecosystem. Format: `- [<name>](<ecosystem>/<name>.md) — <display name>. <version>. <one-line summary>.`
13. Report in one line: `<path> — <new|refreshed vX to vY> (<N> sources)`.

## Pre-task mode

1. Write the questions the plan depends on. Use 1 to 5 questions. Each question has one answer that a source can confirm.
   One question that the local repo can answer: read the repo and answer it yourself, with a `path:line` citation.
   Skip steps 2 to 5: no source question, no `researcher` agents. Go to step 6.
2. List the sources you can use:
   - local repo (code, the repo's AGENTS.md (or CLAUDE.md), docs)
   - existing briefs in `~/.ai-skills-data/tech-briefs/`
   - official docs on the web
   - Jira, only if the session has a Jira tool
   - Confluence, only if the session has a Confluence tool
   - recent PRs, through `gh`
3. Ask the user: "Research these questions: <numbered list>. Which sources?" Options: the list from step 2, plus "all" and "edit the questions".
   Do not continue until the user answers.
4. Load `references/sources.md`. Launch one `researcher` agent per chosen source, all at the same time. Give each the questions, the source, its search method from that file, and a budget of 30 lines.
5. Run `parse-result < <file>` on each saved answer. Exit 1 counts as `failed`.
   If a researcher reports a login or auth error, tell the user which tool needs a login. Do not retry.
6. Write the digest yourself. Do not paste researcher output.
   - For each question: the answer in 1 to 3 sentences, with a citation (URL, `path:line` or issue key). Write "not found" when no source answered it.
   - When two sources disagree, state both and cite both.
   - Add an "Open" list of questions still unanswered. These feed the plan's open questions.
   - Keep the digest under 40 lines. Do not write `TBD` or `TODO`. The dossier rejects them.
7. Find the dossier: `F=$(D find)`. If it exits 1, print the digest in the chat and stop.
8. Write the digest as an extras tab. Use the JSON shape in `references/sources.md`, saved to `<workspace>/research.json`.
   - First run: `D add F extras @<workspace>/research.json`.
   - A `research` tab exists: `D set F extras[research] @<workspace>/research.json`.
   - The command prints a problem and exits 1: fix the JSON and run it again.
9. Report in one line: `Research: <N> of <M> questions answered, <K> sources. Tab "Research" in <F>.`
