# fdm in React

A React app has several edges. Business logic lives in plain `.ts` modules that import nothing from React.

## Edges in React

- Event handlers: `onSubmit`, `onClick`.
- Custom hooks that fetch, and React Query or SWR query and mutation functions.
- Route loaders and actions (React Router), and server components or server actions that read data (Next.js).
- `useEffect` bodies that call IO.

## Pure modules

- **State to state:** reducers and transitions. `reducer(state, action) => state`.
- **Input to result:** validation. `validateSignup(input) => { errors } | { values }`.
- **Data to view data:** derivations. `toUserView(apiUser) => { initials, fullName, badge }`.
- **Response to next step:** `decideNext(response) => { kind: "ok" } | { kind: "login" } | { kind: "retry" }`.

## Layout

```
auth/
  validate-signup.ts       pure
  validate-signup.test.ts  unit tests, no mocks
  signup-api.ts            IO: the only file that calls fetch
  SignupForm.tsx           edge (onSubmit) and render
```

## Edge

```tsx
export function SignupForm() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [status, setStatus] = useState<Status>("idle");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateSignup(form);
    if ("errors" in result) return setErrors(result.errors);
    setStatus("submitting");
    try {
      await signup(result.values);
      setStatus("success");
    } catch {
      setStatus("error");
    }
  };
  // render form, errors and status
}
```

A component with a list or a computed label calls a pure function and renders its output:

```tsx
const view = toUserView(user);
return <div>{view.fullName} ({view.initials})</div>;
```

## Unit test

```ts
it("lowercases the email", () => {
  expect(validateSignup({ email: "A@B.co", password: "abcdefgh" }))
    .toEqual({ values: { email: "a@b.co", password: "abcdefgh" } });
});
```

## Rules for React

- A pure module imports nothing from `react`, a router, a store, or a fetch wrapper.
- A `useEffect` that fetches and then decides: move the decision into a pure `decideNext(response)`. The effect dispatches its result.
- Redux, Zustand and Context values are IO for a pure function. Pass the current value in as an argument.
- Only an edge reads or writes `localStorage` and `sessionStorage`.
- Do not unit test components or hooks. Do not use Testing Library with `msw` or `vi.mock`. Playwright covers the edges (`references/e2e.md`).
