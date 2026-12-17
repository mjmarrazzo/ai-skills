---
name: fdm
description: "Functional domain modeling for every code change. IO only at the edges, business logic in pure functions, unit tests with no mocks or fakes, e2e tests (Playwright, REST Assured) for the IO. Loaded by build, ship, and the implementer and reviewer agents. Triggers: FDM, push IO to the edge, keep the domain pure, where should this logic live. Not for docs-only or config-only changes."
---

# fdm

Apply this skill to every code change. Skip it only for docs, config with no logic, and generated files.

## The rule

IO happens only at the edges. Everything that decides something is a pure function.

- **Edge:** the place where a request or an event enters the code and IO happens.
- **API edge:** the handler. It parses the request, calls the pure domain, performs the IO, and maps the response.
- **Frontend edges:** load functions, event handlers, and stores or actions that fetch. One page can have several edges.
- **Domain code:** every function that validates, calculates, decides, transitions state or derives view data. It is pure: the same input gives the same output.
- **IO:** database, HTTP, fetch, files, queues, env vars, the clock, randomness, ID generation, logging, metrics, browser storage, the DOM, global stores.
- **Repository or API client:** an IO module at the edge. It translates between the domain shape and the storage or wire shape. It holds no rules.

The edge reads the clock, generates IDs and reads config. It passes the values to the domain as arguments.

The rule: a unit test can call every domain function with literal arguments. It needs no setup, no mocks, no fakes, no stubs, no test database and no renderer. If a test needs any of these, IO is still inside the domain. Split the function again.

## Steps for a writer

1. Name the edge for the change: a handler route, a load function, an event handler, or a store action.
2. Load the reference for the stack. Load only the one that matches.
   - Go: `references/go.md`
   - Java or Kotlin with Spring: `references/java-spring.md`
   - TypeScript or JavaScript on Node (Express, Fastify, Hono, NestJS, Lambda): `references/typescript-node.md`
   - Python (FastAPI, Flask, Django, Lambda): `references/python.md`
   - React (incl. Next.js): `references/react.md`
   - Vue (incl. Nuxt, Pinia): `references/vue.md`
   - Svelte or SvelteKit: `references/svelte.md`
3. Read the files near the change. If the repo already keeps IO out of domain code, follow its layout. Otherwise use the file layout in the reference.
4. List every decision the change makes: validation, business rules, calculations, state transitions, view data. Each decision goes in a pure function.
5. Write each domain function signature. Inputs are plain values that the edge gathered. The output is a result: errors, or a value. Do not throw and do not return null for a rule failure.
6. Write failing unit tests for each domain function. Use literal inputs. Assert on the return value. Cover every rule branch and each boundary value.
7. Write the domain function. Run the unit tests until they pass.
8. Write the edge as one straight sequence:
   1. Gather inputs: parse the request or event, read IO the decision needs.
   2. Call the domain function.
   3. Branch on the result. Errors map to a response or to UI state.
   4. Perform the IO writes.
   5. Map the response, or set the UI state.
9. Keep the edge free of decisions. Its only `if` statements route on the domain result or on an IO failure.
10. Keep repositories and API clients to translation. They hold no validation, no defaults, no filters and no business rules.
11. If the change adds or changes an edge, add or update its e2e test. Load `references/e2e.md`. APIs use REST Assured. Frontends use Playwright.
12. Do not write unit tests for edges, repositories or components. The e2e test covers them.
13. Run the review checklist below on your own diff. Fix every hit before you report `done`.

## Cases that need a rule

- **A decision needs an IO read in the middle.** Write two pure functions. The edge runs the first. It does the read only if the first passes. Then it runs the second with the read result.
- **A rule needs data from several sources.** The edge gathers all of it. The domain function takes it all as arguments.
- **The database enforces a rule** (a unique key, a conditional put). Let the database enforce it. The edge maps the constraint error to one response. If the response depends on context (reject, upsert, merge), that choice is a domain function.
- **Middleware** (auth, tenant config, request IDs) runs before the edge. The edge treats its output as an input.
- **Existing code mixes IO and logic.** Extract one rule at a time into a pure function. Do not rewrite the module.
- **A passthrough** (the edge reads and returns data with no decision) needs no domain function. Do not create empty layers.
- **A shared result type.** Write the result inline first. Make a shared type only when a second function uses the same shape.

## Review checklist

The `reviewer` agent and the `ship` skill run this list on a diff. The writer runs it at step 13. Report each hit as `[severity] <file:line> <problem>. Fix: <fix>.`

1. `[high]` IO inside domain code. A domain module imports or calls an IO source from the list in "The rule". A framework import (React, Vue, Svelte, Spring, NestJS decorators) also counts. Fix: move the call to the edge and pass the value in.
2. `[high]` A mock, fake, stub or spy in a unit test. Search the changed test files:
   ```
   git diff <base>...HEAD --name-only | grep -iE 'test|spec' | xargs grep -nE 'jest\.(mock|fn|spyOn)|vi\.(mock|fn|spyOn)|sinon|nock|msw|setupServer|Mockito|@Mock|@MockBean|@SpyBean|mockk|unittest\.mock|MagicMock|monkeypatch|mocker\.|gomock|mockery|testify/mock|[Ff]ake[A-Z]|[Ss]tub[A-Z]'
   ```
   Fix: move the logic under test into a pure function and test that with literal inputs.
3. `[medium]` Logic in an edge. A handler, load function, event handler or store action has a condition, loop or calculation that does not route on a domain result. Fix: move it into a domain function.
4. `[medium]` Logic in a component. The template or render code computes values or tests business conditions. Fix: move it into a pure view-data function. The component renders its output.
5. `[medium]` A repository or API client applies a rule: it filters, sets defaults, or validates. Fix: move the rule into a domain function.
6. `[medium]` A domain function throws or returns null for a rule failure. Fix: return an errors result.
7. `[medium]` A new or changed edge has no e2e test. Fix: add a REST Assured or Playwright test (`references/e2e.md`).
8. `[medium]` A new business rule has no unit test, or only an e2e test. Fix: add a unit test on the pure function.
9. `[low]` Storage or vendor shapes (`pk`, `sk`, nested third-party payloads) reach the edge or a component. Fix: translate in the repository or API client.
