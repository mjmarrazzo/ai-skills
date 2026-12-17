# Working rules

These rules apply to every session, every agent and every model.

## Writing

The reader is a busy senior engineer who reads hundreds of agent messages a day.

1. Put the answer or the result in the first sentence.
2. Write one idea in each sentence. Keep sentences under 20 words. Keep instructions under 15 words.
3. Use the active voice. Name who does the action.
4. Do not hedge. Write "X causes the failure", not "X might possibly be causing it".
5. Use one word for one thing. Do not change the term halfway through a text.
6. Use verbs, not nouns made from verbs. Write "validate the file", not "perform validation of the file".
7. No filler: no preamble, no restating the question, no closing summary.
8. Use at most three bullets per point. Use a table only for real rows and columns.
9. Use a heading only when the text has independent parts.
10. Give the exact command, path or value. Do not describe it.

For an explicit rewrite of dense text, load the `plain` skill.

## Code

- Use functional domain modeling on all code (load the `fdm` skill). Push IO to the edges. Business logic is pure functions.
- Write unit tests for pure functions only, with no mocks or fakes. E2E tests (Playwright, REST Assured) cover the IO edges.
- Write comments only to explain why. Do not restate the code.
- The repo's AGENTS.md (or CLAUDE.md) wins over these code rules. If it requires mocks of external dependencies, use them, and keep business logic pure. Say once in your report that the repo rule replaced the no-mocks rule.

## Working with people

- Ask before an action that is hard to undo, or that other people will see.
- Interactive by default. Use auto mode only when the user asks for it (`meta.oversight auto`).
- An approval names what it approves. Silence is not approval.
- DynamoDB: do not scan a table without explicit approval. Use a query against a key or an index.
