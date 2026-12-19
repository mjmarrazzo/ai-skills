---
name: plain
description: "Rewrites dense text into plain English for a busy senior engineer, with rules taken from ASD-STE100. For dossier fields, PR bodies, status reports, handoffs, agent prompts. Keeps every fact, id, path and number. Triggers: \"plain\", \"humanize\", \"make this readable\", \"too dense\", \"STE rewrite\", \"simplify this text\". Not for code comments or marketing copy."
---

# plain

Rewrite text so a busy senior engineer can read it once and act. The `editor` agent loads this skill. Any session can load it for an explicit rewrite.

The scripts path below is relative to this skill's directory.

## Pick the mode

1. Pick **strict** for text that an agent or a person executes: instructions, agent prompts, tool descriptions, error messages, checklists.
2. Pick **flavored** for text that a person reads: PR bodies, status reports, dossier fields, handoffs, READMEs.
3. If the user names a mode, use it. Do not announce the mode.

## Rules for both modes

1. Put the answer, the result or the decision in the first sentence.
2. Write one idea in each sentence.
3. Use the active voice. Name the actor: `the handler retries`, not `a retry is performed`.
4. Use the verb, not a noun made from it: `validate the file`, not `perform validation of the file`.
5. Use one term for one thing. Do not rotate synonyms (`job`, `task`, `run` for one thing).
6. Do not hedge for safety. Delete stacked hedges and filler qualifiers.
7. Keep real uncertainty, stated once: `Unverified: the cache causes the delay.` Never turn `may have failed` into `failed`.
8. Use the plain single verb, not a phrasal verb: `start`, not `spin up`. `contact`, not `reach out`.
9. Delete filler: preamble, restated questions, `it is worth noting`, closing summaries, offers to help.
10. Delete marketing words: `seamless`, `robust`, `powerful`, `effortless`. Give the measurement, or delete the claim.
11. Do not use semicolons. Write two sentences.
12. Use a numbered list for 3 or more steps. Use at most 3 bullets per point.
13. Give the exact command, path, id or value. Do not describe it.
14. Keep every fact, id, path, command, number, link and condition from the source.
15. Add no fact, cause, frequency or step that the source does not state.

## Rules for strict mode only

1. Keep each instruction under 15 words. Keep each description sentence under 20 words.
2. Write one instruction in each sentence. Use the imperative: `Run the tests.`
3. Use the simple present or simple past. Keep a compound tense only when it carries meaning (`may have failed`, `has finished and is ready now`).
4. Keep noun stacks to 3 words or fewer.
5. Do not drop articles or subjects to save words.
6. Put a condition before its action: `If the build fails, stop.`
7. Use one fixed word for each action in the whole text: always `check`, or always `verify`.

## Rules for flavored mode only

1. Keep sentences under 20 words. You may write a longer sentence when a split loses a condition.
2. Prefer one term per thing. You may use a synonym when it does not change the meaning.
3. Use a heading only when the text has independent parts.

## Steps

1. Read the source once for meaning. List its facts, ids, paths, numbers, conditions and hedges.
2. Pick the mode (see above).
3. Rewrite the text. Apply the rules for the mode.
4. Check the fact list from step 1 against the rewrite. Restore anything missing.
5. Write the rewrite to a scratch file. Run the linter on it:
   ```
   python3 scripts/plain-lint.py <file>
   ```
   In flavored mode, add `--disable synonym-rotation`.
6. Fix each hard hit. For an advisory hit (`passive-voice`, `present-perfect`), fix it unless the actor is unknown or the tense carries meaning.
7. Run the linter again. Stop after 2 runs. If a hit remains because the fix would lose a fact or a condition, keep the text.
8. If the source already follows the rules, say so. Do not change compliant text.
9. Output the rewrite only. Add no preamble, no mode name, no change list and no closing line.
10. If step 7 kept a hit, add one last line: `Kept as-is: <phrase>, because <the fact it keeps>.`

## On request

- If the user asks for a diff, a before and after, or the rules that changed, output a table instead: `| Rule | Before | After |`. Add one line under it for each phrase you kept and why.
- For a dossier field, the `editor` agent writes the rewrite back with `D set`. Rewrite each field on its own. Keep its type: a list stays a list.

## Limits

- Do not rewrite code, code comments, commands, log lines, quoted errors or text inside backticks.
- Do not rewrite marketing or creative copy. The voice is the point there.
- A rewrite fixes form, not content. If the text says nothing, say so instead of polishing it.
- Stop cutting when the text is unambiguous. Shorter is not the goal. Clear is the goal.

## References

- `references/examples.md`: before and after pairs for agent output. Load it at step 3 when the text type is new to you.
- `LICENSE-NOTICE`: the source and license of the rules and the linter.
