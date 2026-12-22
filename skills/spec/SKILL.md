---
name: spec
description: "Plans engineering work into a reviewed dossier before any code. Sizes it (direct, plan-only, full), asks discovery questions, settles data and contracts, drafts spec and plan, gets them reviewed, stops for approval. Also opens a dossier and applies a pasted \"Review of <slug>\". Triggers: plan this, spec this, new feature, refactor, migration, open the dossier. Not for writing code (use build)."
---

# spec

Turn a request into an approved dossier. You never write code in this skill.

`D` is `node ~/.ai-skills/tools/dossier/dossier.mjs`. `F` is the workspace's `dossier.json`.
Write every dossier change through `D`. Never edit `dossier.json` by hand.

## Entry

1. If the user pasted text whose first words are `Review of <slug>`: load `references/review-apply.md` and follow it. Then return to the gate the dossier is at (step 17 or step 20).
2. If the user only asks to see a dossier: find it (step 3), run `D status F` and `D build F --open`.
   Lead the reply with what waits on the user: pending decisions, an open gate, deviations, blocked tasks. Stop.
3. Find an existing workspace: `F=$(D find)`. It exits 1 when there is none. If one matches, run `D status F` and `D get F meta.approvals`.
   - Jump to a gate only if its section exists and is the latest one drafted. Foundation without spec (`full`): continue at step 15. Foundation and spec without plan: step 17 (`plan-only`, foundation only: step 19). Plan exists: step 20. A section that exists but has no approval and is the latest: its gate.
   - Otherwise continue drafting at the first step whose section is missing.
   - `D get` exits 2 with `not set` or `nothing at` for a missing path. That means "absent", not a failure.
4. Read the context: the repo's AGENTS.md (or CLAUDE.md), the README, the directories the work touches, and `git log -10` there. Also read the ticket if the session has a Jira tool.
   Do not research yet. Size first (step 5).

## Size

5. Pick the tier from facts, not feel. Grep the importers of each file you expect to touch.
   - `full` if any is true. New infra. A new or changed external contract. A migration. Auth, billing, secrets or crypto. Root config. A module most of the codebase imports. The goal itself is unclear. More than 10 files.
   - `direct` if all are true. At most 2 files. One obvious change. A familiar area. No stored data, contract or format changes.
   - `plan-only` otherwise.
6. List the foundation kinds the change adds or changes: `persistent-data`, `external-contract`, `event-schema`, `file-format`, `library-interface`.
   A non-empty list moves `direct` up to `plan-only`. When unsure, list the kind.
7. The user's own words override the tier: "just make the change" is `direct`, "I want a spec" is `full`.
   Research only after you size. `direct` never loads `research`.
   For `plan-only` or `full`, load the `research` skill if the area is unfamiliar or the change touches more than 5 files.

The tier decides which sections you fill:

| Tier | Sections |
|---|---|
| `direct` | a short brief (`what`, `why`, `constraints`, required by the CLI), plan with 1 or 2 tasks |
| `plan-only` | brief, foundation (if step 6 lists kinds), plan |
| `full` | brief, foundation (if step 6 lists kinds), spec, plan |

## Discovery

8. Ask the user, in one message: the tier check and at most 3 questions.
   - Tier check: "I sized this as `<tier>` because <one fact>. Options: keep, direct, plan-only, full."
   - Ask only what the repo cannot answer: success criteria, a constraint, scope, or a design fork. Give options where you can.
   - For `direct`, ask only the tier check unless the request is ambiguous.
9. Ask at most one follow-up round. Stop asking when you can draft.
10. Auto mode applies only when the user said so ("go full auto", "don't ask"). Rules: `~/.ai-skills/CONVENTIONS.md` § Modes. In auto mode, skip steps 8 and 9, and pass `--oversight auto` in step 12.
    Record each assumption you would have asked about as an `auto` decision (shape in `<workspace>/.dossier/GUIDE.md`, section Decisions).

## Workspace

11. Make sure `.gitignore` lists `.claude-plans/`. Add the line if it is missing.
12. Create the workspace. Slug: the ticket key plus 3 to 5 words, kebab-case.
    ```
    D init .claude-plans/<YYYY-MM-DD>-<slug> --title "<title>" --tier <tier> [--ticket <KEY>] [--branch <branch>] [--oversight auto]
    ```
    Read `<workspace>/.dossier/GUIDE.md` once. It defines paths, ids, revisions and decisions.
13. Load `references/sections.md`. Write the brief to `<workspace>/draft-brief.json`, then run `D set F brief @<workspace>/draft-brief.json`.
    Put each choice made in discovery that a reader would question into `decisions` as `architectural`.

## Foundation (only if step 6 listed kinds)

14. Load `data-model-builder` for `persistent-data`, then `api-builder` for `external-contract` and `event-schema`.
    Each builder returns `<workspace>/foundation-data-model.json` or `foundation-api.json`. It never writes `foundation`. You are the only writer.
    Join their `blocks` and overview lines into foundation v1 per `references/sections.md`: `D set F foundation @<workspace>/draft-foundation.json`.
    Add each returned decision with `D add F decisions @<file>`, and each `open` line with `D add F brief.open "<question>"`.
    A later change to an approved foundation: run `D revise F foundation --reason "<why>"` first, then write the new revision.
    Review it: load `references/review.md` and run the foundation review.
    In `plan-only`, the foundation goes to the plan gate (step 20). In `full`, it goes to the spec gate (step 17).

## Spec (`full` only)

15. Write spec v1 per `references/sections.md`: `D set F spec @<workspace>/draft-spec.json`.
    Review it per `references/review.md` (spec lens, plus `second-opinion`).
16. Check the word caps in `references/sections.md`. Run `D set F meta.status awaiting-approval` and `D build F --open`.
17. Ask the user: "Foundation v<N> and spec v<N> are open in the browser. Reviewed by <review line>. Approve foundation v<N> and spec v<N>? Options: approve, push back, I am reading it."
    Name only the sections that exist. With no foundation, ask about spec v<N> alone.
    In auto mode, do not ask. Run `D approve F <section> v<N> --by auto` for each section the question would name.
18. On push back: `D revise F <foundation|spec> --reason "<what the user asked for>"`. Change the new revision.
    Re-review only if the scope or a constraint moved. Rebuild and ask step 17 again.
    On approval: run `D approve F <section> v<N>` for each section the question named, and no other.

## Plan

19. Load `references/plan.md`. Write plan v1: `D set F plan @<workspace>/draft-plan.json`.
    - Every task names its `kind`. Business logic goes only in `pure` tasks. `io` and `ui` tasks are the thin edges.
    - `direct`: 1 or 2 tasks with `"implements": []`.
    - Run the self-check at the end of `references/plan.md`. Fix in place.
    - Review the plan per `references/review.md` (plan lens). For `full`, also run `second-opinion`.
    - Word caps on fields people read: overview fields at most 60 words, block details at most 120 words (lists in `references/sections.md`).
      Fix any field over its cap. For many dense fields, launch the `editor` agent with the field paths.
20. Gate. Run `D set F meta.status awaiting-approval` and `D build F --open`. Tell the user, in at most 3 bullets:
    - the review line of each new revision, word for word.
    - the autonomy frontier: the first task whose gate is not `auto`.
    - the count of `auto` decisions still `pending`.

    Ask the user: "Approve plan v<N>? Options: approve plan v<N>, push back, I am reading it."
    In `plan-only` with a foundation, name foundation v<N> in the same question.
    In auto mode, do not ask. Go to step 23 and pass `--by auto` to each `D approve`.
21. On push back: `D revise F plan --reason "<what the user asked for>"`. Change the new revision.
    Re-review only if tasks, order or gates moved. Rebuild and ask step 20 again.
22. An approval must name the revision ("plan v2 approved", or "approve" to your question that named it).
    Silence, "looks fine" to a different question, or "no comments" is not approval.
23. On approval: in `plan-only` with a foundation, first run `D approve F foundation v<N>`. Then run `D approve F plan v<N>`. It refuses a revision that is not the latest, and sets `meta.status executing`. Tell the user: "Plan v<N> approved. Run the `build` skill to execute it." Stop.
    In auto mode, if the user also asked for the build, load the `build` skill instead of stopping. Otherwise print the exact next command: "Run the `build` skill on <F>."


## Rules

- Never write or edit code in this skill. The `build` skill does that.
- If drafting shows the tier is too small, run `D set F meta.tier <tier>` and fill the missing sections. Tell the user in one line.
- If the spec or plan cannot be written without changing an approved foundation, stop and ask the user. The fix is a new foundation revision.
- Every revision has a `review` line that says what reviewed it. Never imply a review that did not run.
- Never edit an earlier revision. Never rename an id. Never write markdown planning files.
- `TBD`, `TODO` and `FIXME` fail validation. Decide it, or put the question in `brief.open`.
- Do not commit the workspace.
