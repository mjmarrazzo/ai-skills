# Gates

Loaded at step 2. Detect once. Check the repo root and each package the diff touches.

## Where commands come from

1. The repo's AGENTS.md (or CLAUDE.md), if it names the commands. This wins.
2. Manifest scripts: `package.json` `scripts`, Makefile targets, Gradle tasks.
3. The fallbacks below.

A monorepo orchestrator runs the affected set:

- `nx.json`: `npx nx affected --target=lint,typecheck,test --base=origin/<base>`
- `turbo.json`: `npx turbo run lint typecheck test --filter=...[origin/<base>]`

Without one, run each package on its own. A failure in one package does not stop the others. Report all failures together.

## Fallbacks

| Stack | Format | Lint | Typecheck / build | Tests |
|---|---|---|---|---|
| TS/JS | `npx prettier --check .` | `npx eslint .` | `npx tsc --noEmit` | `npx vitest run` or `npx jest` |
| Python | `ruff format --check .` | `ruff check .` | `mypy .` or `pyright` | `pytest` |
| Go | `gofmt -l .` | `golangci-lint run` | `go build ./... && go vet ./...` | `go test ./...` |
| Rust | `cargo fmt -- --check` | `cargo clippy -- -D warnings` | `cargo check` | `cargo test` |
| Gradle | `./gradlew spotlessCheck` or `ktlintCheck` | `./gradlew detekt` or `checkstyleMain` | `./gradlew classes` | `./gradlew test` |

Run Gradle tasks one class at a time. `./gradlew build` hides which class failed.

## Rules

- Formatters run in check mode. Never write files unless the user asks ("fix the formatting").
- Never run `--fix` linters without asking. They can change behaviour.
- Run the full test suite. A run under ten minutes is fine. If it is longer, run the packages the diff touches and record the rest as `skipped` with the reason.
- Integration tests that need cloud credentials: if the repo names env vars for them and they are unset, say so before you run.
- Never retry a failing check. Never report a pass for a check that did not run.
