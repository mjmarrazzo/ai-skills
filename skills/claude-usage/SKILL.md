---
name: claude-usage
description: "Reads the five-hour and seven-day utilization of a Claude plan (personal Pro or Max, or a Team or Enterprise seat), so the agent can decide whether to fan out or start a long run. Only for a Claude plan login. Not for API keys or the AI gateway. Triggers - \"check my usage\", \"how much headroom is left\", \"am I near my limit\", \"claude usage\", and before parallel fan-out."
---

# claude-usage

One command reads the Claude plan's five-hour (5h) and seven-day (7d) utilization. The plan is personal (Pro, Max) or a Team or Enterprise seat. It fails loudly.

## Checklist

1. **Run the script** from this skill's directory:
   ```bash
   sh <skill dir>/scripts/usage.sh          # one summary line
   sh <skill dir>/scripts/usage.sh --json   # raw response body
   ```

2. **Read the line.** Example: `5h 51% (resets in 2h13m) · 7d 27% (resets in 4d6h)`. Values are 0 to 100. Per-model buckets may follow. The thresholds below ignore them. `5h n/a` means the reading is unknown.

3. **Apply the thresholds:**
   - 5h above 80%: start no parallel agents. Finish the current work serially.
   - 5h above 90%: stop. Write a resume note and tell the user.
   - 7d above 90%: tell the user before any fan-out.
   - 5h `n/a`: treat it as unknown (step 4).

4. **Handle a failure by exit code:**
   - `3`: setup problem (no OAuth login, missing `curl` or `jq`, unsafe cache dir). Tell the user what the message says is missing.
   - `1` or `4`: usage is unknown, which is not headroom. Report the error. Continue with serial work only.
   - `2`: wrong arguments. Fix the command.

## Facts

- The vendor does not document the endpoint. It can change or go away.
- The script caches results for 3 minutes. After an HTTP 429 it backs off for 5 minutes.
- On macOS the first run can show a keychain prompt. Choose "Always Allow".
