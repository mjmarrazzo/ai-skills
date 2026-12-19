# fdm in TypeScript and JavaScript on Node

Use a discriminated union for the result. The shape works the same in Express, Fastify, Hono, NestJS and Lambda handlers.

## Layout

```
signup/
  verification.ts            domain: pure
  verification.test.ts       unit tests, no mocks
  verification-repository.ts IO: translation only
  handler.ts                 edge
```

## Result type

```ts
export type ValidationError = { field: string; message: string };
export type Result<T> = { errors: ValidationError[] } | { entity: T };
```

## Domain

```ts
export const create = (input: {
  email: string; tenantId: string; ttlMinutes?: number;
  now: number; id: string; code: string; // the edge supplies these values
}): Result<Verification> => {
  const errors: ValidationError[] = [];
  if (!input.email) errors.push({ field: "email", message: "required" });
  else if (!EMAIL.test(input.email)) errors.push({ field: "email", message: "invalid" });
  if (errors.length) return { errors };
  const ttl = input.ttlMinutes ?? 10;
  return { entity: { id: input.id, tenantId: input.tenantId, email: input.email,
    code: input.code, status: "PENDING", expiresAt: input.now + ttl * 60_000 } };
};
```

## Edge (Hono, and the same in Express and Fastify)

```ts
api.post("/v1/tenants/:tenantId/signup/verify", async (c) => {
  const body = await c.req.json();
  const result = create({ email: body.email, tenantId: c.req.param("tenantId"),
    now: Date.now(), id: uuidv7(), code: sixDigits() });
  if ("errors" in result) return c.json({ violations: result.errors }, 400);
  await save(result.entity);
  await sendVerificationEmail(result.entity);
  return c.json({ verificationId: result.entity.id }, 200);
});
```

## Repository

```ts
export const save = async (v: Verification) => {
  await client.send(new PutCommand({ TableName: process.env.DB_TABLE, Item: {
    pk: `TENANT#${v.tenantId}#VERIFICATION#${v.id}`, sk: "VERIFICATION", ...v } }));
};
```

The repository reads `process.env` here, at the edge. The keys `pk` and `sk` never leave this file.

## Unit test

```ts
it("rejects a missing email", () => {
  expect(create({ email: "", tenantId: "t1", now: 0, id: "id1", code: "123456" }))
    .toEqual({ errors: [{ field: "email", message: "required" }] });
});
```

Use the repo's runner (`vitest`, `jest` or `node:test`). No `vi.mock`, `jest.mock`, `vi.fn`, `sinon` or `nock`.

## Rules for Node

- A domain module imports no AWS SDK, HTTP client, database driver, logger or framework.
- A domain module does not read `process.env`, `Date.now()`, `Math.random()` or `crypto.randomUUID()`.
- NestJS: the domain module has no `@Injectable()` and no decorators. The controller or a thin service calls the plain functions.
- Lambda: the exported `handler` is the edge. Keep the domain in a separate module that the handler imports.
