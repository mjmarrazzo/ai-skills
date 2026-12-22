# plain: before and after

Each pair shows one text type. The notes say what changed and what stayed.

## Status report (flavored)

Before:
> I've gone ahead and taken a look at the failing pipeline, and after some investigation it appears that the issue may potentially be related to the recent dependency bump, which seems to have introduced a breaking change in the serializer; I've reverted it for now and the build is now passing.

After:
> CI is green after I reverted the dependency bump. The revert is temporary. Unverified: the bump broke the serializer.

Notes: the result moved to the first sentence. The stacked hedge (`appears ... may potentially ... seems`) became one `Unverified:` line. "For now" became "The revert is temporary", so the fact stays.

## PR body (flavored)

Before:
> This PR introduces a robust new caching layer that seamlessly integrates with the existing service in order to improve performance. Changes have been made to the handler and the repository, and tests have been added.

After:
> Adds a read-through cache for `GET /v1/tenants/{id}/idps`. The handler calls `cache.get` before the repository.
>
> - `src/idps/handler.ts`: cache lookup and write-back.
> - `src/idps/cache.ts`: new, Redis client, TTL 300 s.
> - `test/idps.e2e.kt`: REST Assured test for a hit and a miss.

Notes: "robust", "seamlessly" and "in order to" are gone. "Improve performance" had no number in the source, so the claim went too. The file list is in the source diff. The rewrite only names it.

## Dossier field: decision rationale (flavored)

Before:
> After careful consideration of the various options available, the decision was made to utilize a GSI on email rather than performing a scan, because scans are expensive at our scale.

After:
> Use a GSI on `email`. A scan costs too much at 40M items.

Notes: "the decision was made" hid the actor and the verb. "40M items" comes from the source dossier. If the source has no number, write "at our table size".

## Handoff (flavored)

Before:
> So basically where things stand is that tasks t1 through t3 are done, t4 is kind of blocked on the API contract which hasn't been finalized yet, and t5 hasn't been started.

After:
> t1 to t3 are `done`. t4 is `blocked`: the API contract for `POST /verify` has no approved revision. t5 has not started.

Notes: the status words match the dossier vocabulary. "Kind of blocked" became a plain status with its cause.

## Agent prompt (strict)

Before:
> You should try to make sure that you run the tests before committing, and if they happen to fail you'll want to look into why and fix them up, but don't spend forever on it.

After:
> 1. Run `npm test`.
> 2. If a test fails, find the cause and fix it.
> 3. Stop after 3 failed fix attempts. Report `failed`.
> 4. Commit only after `npm test` passes.

Notes: each instruction has one action. "Don't spend forever" became a count. The count 3 must come from the caller's rules. Do not invent it.

## Error message (strict, hedge kept)

Before:
> An error may have occurred while processing your request due to a possible mismatch in the expected data format.

After:
> Your request may have failed. The cause may be a data format that the server does not expect.

Notes: the system does not know that the request failed. "May have failed" stays. A rewrite to "Your request failed" changes the claim.
