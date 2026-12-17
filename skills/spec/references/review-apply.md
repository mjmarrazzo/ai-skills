# Apply a pasted review

The viewer's **Copy review** button makes this text:

```
Review of <slug> (spec v1, plan v1)
Accepted (2): decision d-default-optin, spec api-prefs-get
Push back (1):
- [decision d-hide-sms] Hide the SMS toggle
  <their note>
Flagged blocks (1):
- [plan/t-backfill] Backfill existing users
  <their note>
Not reviewed (0): none
```

1. Check that `<slug>` equals `meta.slug` (`D get F meta.slug`). If it does not, stop and ask the user which workspace they mean.
   Check each revision in the header (`spec v1, plan v1`) against `D get F <section>.latest.v`. If one is older, the review is stale.
   Stop and tell the user which section moved. Apply nothing.
2. Accepted `decision <id>` of kind `auto`: `D set F 'decisions[<id>].status' accepted`. An accepted `architectural` decision stays `locked`.
3. Pushed-back `decision <id>` of kind `auto`: `D set F 'decisions[<id>].status' overridden`. The note is a change request.
   For an `architectural` decision, the note is a change request on the blocks in its `relates`.
4. Pushed-back or flagged `foundation`, `spec` or `plan` block: open one new revision per section, for all its notes.
   `D revise F <section> --reason "<the notes, condensed>"`. Then change the new revision.
   Work in order: foundation, then spec, then plan.
5. Pushed-back `deviation <id>`: the code already differs from the plan. Tell the user what a change would take. Do it only if they say so.
6. Accepted `spec <id>` or `deviation <id>`: write nothing.
7. Not reviewed items: list them back. They are not approved.
8. The tool refuses to revise a plan after execution starts. Then a plan push back is new work; tell the user.
9. Approve only when nothing was pushed back, flagged or left unreviewed. A section is approved only if the header names that exact revision (`<section> v<N>` equals `D get F <section>.latest.v`) and the Accepted line lists at least one item of that section. A review with no Accepted items approves nothing.
   Then run `D approve F <section> v<N>` for each revision the header names, and no other. Go in order: foundation, spec, plan.
   Any push back, flag or unreviewed item: approve nothing. The new revisions go to their gate.
10. Run `D build F --open`. Report one line per change, and one line per approval.
