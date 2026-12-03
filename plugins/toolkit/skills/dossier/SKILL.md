---
name: dossier
description: Use this skill when the user wants to see or act on a piece of planned work's dossier — "open the dossier", "show me the plan", "show the spec", "what did you decide for me", "what changed from the plan", "where are we on <slug>" — or pastes review text that starts with "Review of <slug>" (the viewer's Copy review output). Builds the workspace's `dossier.json` into one HTML page and opens it, reports status, and applies a pasted review back into the JSON. Skip when no `.claude-plans/` workspace exists and the user is not asking to create one; planning itself belongs to `blueprint` / `hive`.
---

# dossier

A blueprint workspace keeps everything about one piece of work in `<workspace>/dossier.json`: brief, foundation, spec, decisions, plan and the execution record. The human reads it as `dossier.html`. This skill is the human's handle on it.

`D` is `node <workspace>/.dossier/dossier.mjs`, `F` is `<workspace>/dossier.json`. `<workspace>/.dossier/GUIDE.md` is the reference for every command and field; read it before writing anything.

## Find the workspace

1. A path the user gave (a workspace directory, or its `dossier.json`).
2. Otherwise the directories in `.claude-plans/*/` that contain a `dossier.json`: exactly one → use it; several → the one whose slug carries the current branch's ticket key, else the most recently modified `dossier.json`. Say which one you picked.
3. None → say so. Offer `blueprint` or `hive` if they want to plan something.

A workspace with a `dossier.json` but no `.dossier/` (copied from elsewhere): run the plugin's own copy, `node "$(ls -d ~/.claude/plugins/cache/*/toolkit/*/dossier | sort -V | tail -1)/dossier.mjs"`.

## Show it

```bash
D build F --open     # validates, writes dossier.html, opens the browser
D status F           # the same state in a few lines, for the chat
```

Lead the reply with what is waiting on them, from `status`: pending decisions made for them, an open approval gate, deviations that need a look, blocked tasks. Then the path of the HTML. Do not paste the dossier's contents into chat; the page is the reading surface.

If `build` reports validation errors, show them and fix the JSON (they are one line each, with the path). Never hand-edit `dossier.html`.

## Apply a pasted review

The viewer's **Copy review** button produces:

```
Review of <slug> (spec v1, plan v1)
Accepted (2): decision d-default-optin, spec api-prefs-get
Push back (1):
- [decision d-hide-sms] Hide the SMS toggle
  <their note>
Flagged blocks (1):
- [plan/t-backfill] Backfill existing users
  <their note>
Not reviewed (0): none
```

Match `<slug>` to the workspace (`meta.slug`) before changing anything, then:

| Line | Do |
|---|---|
| Accepted `decision <id>` | `D set F 'decisions[<id>].status' accepted` (only `auto` decisions change; an accepted architectural one stays `locked`) |
| Push back `decision <id>` | An `auto` decision: `status: overridden`, and their note is a change request. An architectural one: their note is a change request against the blocks in its `relates`. |
| Push back `spec <id>`, or a flagged `foundation/` · `spec/` · `plan/` block | A new revision of that section: `D revise F <section> --reason "<their notes, condensed>"`, then change the new revision. One revision per section per review, covering all its notes. |
| Push back `deviation <id>` | Not an edit: the code already differs from the plan. Tell the user what it would take to change it, and do that only on their say. |
| Accepted `spec <id>`, `deviation <id>` | Nothing to write. |
| Not reviewed | List them back; do not treat silence as approval. |

Order matters when several sections are hit: foundation, then spec, then plan, because each is written against the one before. A plan cannot be revised once execution has started (the tool refuses): a push-back on the plan at that point is new work, so say so.

**Who makes the changes.** If a run is in progress in this session (`hive`, `blueprint`), hand the notes to it: revisions go through its drafting and review. Otherwise make small changes yourself (a decision status, a field, a reworded block) and route anything that changes the design to `blueprint` with the notes as the reason.

Finish with `D build F --open` and one line per thing changed.

## Rules

- Every write goes through `D`; it validates first and refuses a write that would break the file. A direct edit is fine for a typo, followed by `D validate F`.
- Earlier revisions are never edited. Ids never change.
- This skill never starts execution, opens a PR or resolves a gate on its own; it records what the human said.
