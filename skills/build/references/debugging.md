# Root-cause debugging

Use this when a task's verify command or a final check still fails after the implementer stopped. Find the cause before you change code. Do it inline, in this session.

## Steps

1. **Reproduce.** Run the failing command. Read the full output, not a truncated copy.
   - If it does not fail, run it 5 more times. Note the failure rate.
   - If it fails only some of the time, remove the variation: fix the seed, fix the clock, run the test alone, turn off retries. Do not go on until it fails every time.
2. **Localize.** Make the failing case as small as you can.
   - Test failure: run the one test alone. Check `git diff <start>` (SKILL.md step 15) for the change that caused it.
   - Build failure: fix the first error only. The other errors usually follow from it.
   - Exception: find the first stack frame in code the repo owns. Trace the bad value back to where it is set.
   - Wrong output: halve the input until the smallest failing input remains. State the difference exactly ("count is 1 too low").
   - Unknown cause in history: `git bisect start; git bisect bad HEAD; git bisect good <last-green-sha>; git bisect run <command>; git bisect reset`.
3. **Hypothesize.** Write 2 or 3 candidate causes before you test any of them. For each one, write the cheapest probe and the result you expect if it is true.
4. **Test one variable at a time.** Run the cheapest probe first: read the code, print a value, run one assertion.
   - Mark every temporary print or skipped test with `DEBUG-TEMP`.
   - Do not change production code while you probe.
   - If the result matches neither expectation, the probe told you nothing. Design a better probe.
   - If every hypothesis fails, go back to step 2. Stop after 3 rounds (step 8).
5. **Fix at the root.** Change the code that causes the failure, not the place it shows.
   - Do not patch the test, loosen an assertion, or wrap the code in a try/catch that hides the error.
   - Do not add cleanup or refactors to the fix.
   - If the fix belongs in domain code, keep it in a pure function (the `fdm` skill).
6. **Capture it in a unit test.** Write a unit test on the pure function that holds the faulty logic. It must fail without the fix and pass with it. Use no mocks or fakes. If the fault is in IO (a handler, a query, a fetch), the e2e test covers it; add an e2e case when none exists.
7. **Verify.** Run the reproduce command, then the module's full test suite. Run `grep -rn DEBUG-TEMP <changed files>`. It must print nothing. Commit the fix.
8. **Stop when stuck.** After 3 rounds with no confirmed cause, or when the cause is in a dependency or service the repo does not own, stop. Give the user this report:
   ```
   Failure: <one line>
   Reproduces: always | <n> of <m> runs
   Smallest failing case: <command or input>
   Tested: <hypothesis> -> <probe> -> <result>   (one line each)
   Next step: <the probe or the person that can settle it>
   ```

## Record it

- When the cause was not obvious (the fix is in another module, or a trusted assumption was wrong), add an `architectural` decision with id `d-rootcause-<short-name>`: `D add F decisions @<file>`. Put the symptom, the cause and the rejected fixes in `why` and `alternatives`.
- When the fix makes the task differ from the plan, record a deviation (SKILL.md step 23).
