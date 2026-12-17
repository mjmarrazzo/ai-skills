# fdm in Vue

Composables and Pinia actions that fetch are edges. Business logic lives in plain `.ts` modules that import nothing from Vue.

## Edges in Vue

- Event handlers bound with `@submit` or `@click`.
- Composables that fetch (`useSignupForm`, `useFetch` in Nuxt).
- Pinia actions that call an API.
- Nuxt route middleware and `asyncData` or `useAsyncData` calls.

## Pure modules

The same four kinds as React: state to state, input to result, data to view data, response to next step. `validate-signup.ts` is identical across React, Vue and Svelte.

## Layout

```
auth/
  validate-signup.ts       pure
  validate-signup.test.ts  unit tests, no mocks
  signup-api.ts            IO: the only file that calls fetch
  useSignupForm.ts         edge: composable
  SignupForm.vue           render only
```

## Edge

```ts
export function useSignupForm() {
  const form = reactive({ email: "", password: "" });
  const errors = ref<ValidationError[]>([]);
  const status = ref<Status>("idle");

  async function onSubmit() {
    const result = validateSignup(form);
    if ("errors" in result) return (errors.value = result.errors);
    status.value = "submitting";
    try {
      await signup(result.values);
      status.value = "success";
    } catch {
      status.value = "error";
    }
  }
  return { form, errors, status, onSubmit };
}
```

The component binds to the composable and renders. A `computed` calls a pure function: `const view = computed(() => toUserView(user.value))`.

## Pinia

- State holds data. Getters call pure functions with the state as an argument.
- Actions are edges. An action fetches, calls a pure function, and assigns the result.
- A getter or an action that holds a business rule inline: move the rule into a pure module.

## Rules for Vue

- A pure module imports nothing from `vue`, `pinia`, `vue-router` or a fetch wrapper.
- A pure module does not read `ref` or `reactive` values. The edge passes plain values in.
- Do not unit test components or composables. Do not use `@testing-library/vue` with `msw` or `vi.mock`. Playwright covers the edges (`references/e2e.md`).
