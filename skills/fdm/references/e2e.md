# e2e tests for edges

Unit tests cover the business rules. E2e tests cover the edges: the wiring, the IO and the contracts. Do not test every business rule through e2e.

## What each new or changed edge needs

1. One happy-path test that runs the real IO.
2. One test for each distinct error mapping: a validation error, a not-found, a conflict.
3. One test for an IO failure, only if the environment can produce it.

## APIs: REST Assured

Add the test to the service's REST Assured project. Follow its existing layout, base URI config and auth helpers. Kotlin DSL:

```kotlin
@Test
fun `verify returns 400 for a missing email`() {
    Given {
        spec(requestSpec)
        body(mapOf("email" to ""))
    } When {
        post("/v1/tenants/$tenantId/signup/verify")
    } Then {
        statusCode(400)
        body("violations[0].field", equalTo("email"))
    }
}
```

The test runs against a deployed or locally started service. It does not stub the database or downstream services.

## Frontends: Playwright

```ts
test("signup shows the success state", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`e2e+${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("abcdefgh");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("Account created")).toBeVisible();
});
```

- Select by role, label or text. Do not select by CSS class.
- Run against the real backend. Do not use `page.route` to stub the API in an e2e test.
- Create the test data the test needs. Do not depend on data from another test.
