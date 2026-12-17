# fdm in Svelte and SvelteKit

`load` functions, form actions, event handlers and stores that fetch are edges. Business logic lives in plain `.ts` modules that import nothing from Svelte.

## Edges in SvelteKit

- `load` in `+page.ts`, `+page.server.ts` and `+layout*.ts`.
- Form actions in `+page.server.ts`.
- `+server.ts` endpoints. These are API handlers: apply the API edge shape.
- Event handlers in components (`onsubmit`, `onclick`).
- Stores or rune classes (`.svelte.ts`) whose methods fetch.
- `hooks.server.ts`. It is middleware: its output is an input to the edge.

## Pure modules

The same four kinds as React: state to state, input to result, data to view data, response to next step.

## Layout

```
routes/signup/
  +page.server.ts          edge: load and form action
  +page.svelte             render, plus client event handlers
lib/signup/
  validate-signup.ts       pure
  validate-signup.test.ts  unit tests, no mocks
```

## Edge: form action

```ts
export const actions = {
  default: async ({ request, locals }) => {
    const data = Object.fromEntries(await request.formData());
    const result = validateSignup({ email: String(data.email), password: String(data.password) });
    if ("errors" in result) return fail(400, { errors: result.errors });
    await locals.users.create(result.values);
    redirect(303, "/welcome");
  },
};
```

## Edge: load

```ts
export const load = async ({ fetch, params }) => {
  const res = await fetch(`/api/users/${params.id}`);
  return { view: toUserView(await res.json()) };
};
```

In a component, derive with a pure function: `let view = $derived(toUserView(user))`.

## Rules for Svelte

- A pure module imports nothing from `svelte`, `$app/*`, `$env/*` or a fetch wrapper.
- A pure module does not read a store or a `$state` value. The edge passes plain values in.
- `$effect` that fetches and then decides: move the decision into a pure `decideNext(response)`.
- Do not unit test components or load functions. Do not use `@testing-library/svelte` with `msw` or `vi.mock`. Playwright covers the edges (`references/e2e.md`).
