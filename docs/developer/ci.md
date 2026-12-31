# Continuous integration

Both repositories have one workflow, `.github/workflows/ci.yml`, named `CI`. The descriptions below come from reading the
workflow files; this documentation does not include run results from GitHub.

## Egress-sdk: `.github/workflows/ci.yml`

Triggers: `pull_request`, `push` to `main`, and manual `workflow_dispatch` with a boolean input `testnet` (default `false`:
"Also run the read-only testnet reference anchor check").

### Job `test` ("typecheck, lint, test, build")

Runs on `ubuntu-latest` as a matrix over Node.js `20` and `22`. Steps, in order:

| Step | Command | What fails it |
|---|---|---|
| Checkout | `actions/checkout@v4` | |
| Node | `actions/setup-node@v4` with `node-version` from the matrix and `cache: npm` | |
| Install | `npm ci` | A `package.json` / `package-lock.json` mismatch, or a missing lockfile entry |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | Any type error in `src`, `test`, `examples` or the config files |
| Lint | `npm run lint` (`eslint .`) | ESLint recommended rules from `@eslint/js` and `typescript-eslint` (for example `no-explicit-any`, unused variables) |
| Test | `npm test` (`vitest run`) | Any failing test; the opt-in testnet tests are skipped |
| Build | `npm run build` (`tsc -p tsconfig.build.json`) | A compile error in `src/` |

### Job `testnet` ("testnet reference anchor (opt-in)")

Runs only when the event is `workflow_dispatch` and `inputs.testnet` is true. Node.js 22, `npm ci`, then
`npm run test:testnet` with `EGRESS_TESTNET: "1"`. It is read-only (discovery, SEP-10 with a throwaway key, SEP-31 `/info`)
and requires internet access to `testanchor.stellar.org`. To run it: GitHub, Actions, CI, "Run workflow", tick `testnet`.

## Egress-mcp: `.github/workflows/ci.yml`

Triggers: `pull_request` and `push` to `main`.

### Job `test` ("typecheck, lint, test, build")

Ubuntu, matrix over Node.js `20` and `22`. Because `@egress90/sdk` is a `file:../Egress-sdk` dependency, the job builds the
SDK first:

| Step | Detail |
|---|---|
| Checkout MCP | `actions/checkout@v4` with `path: Egress-mcp` |
| Checkout SDK | `actions/checkout@v4` with `repository: Egress90/Egress-sdk` and `path: Egress-sdk` (the default branch at the time of the run) |
| Node | `actions/setup-node@v4` (no npm cache configured) |
| Build the SDK | In `Egress-sdk`: `npm ci`, `npm run build` |
| Install | In `Egress-mcp`: `npm ci` |
| Typecheck, lint, test, build | In `Egress-mcp`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` |

Consequences: the MCP CI always tests against the SDK's current default branch, not a pinned version, so an SDK change
that breaks the MCP server shows up in the MCP repository's next run. There is no testnet job in the MCP repository.

## Reproducing CI locally

```sh
# SDK
cd Egress-sdk && npm ci && npm run typecheck && npm run lint && npm test && npm run build
# MCP (SDK must be built first)
cd ../Egress-mcp && npm ci && npm run typecheck && npm run lint && npm test && npm run build
```

`npm ci` deletes and reinstalls `node_modules` from the lockfile, so use `npm install` instead if you want to keep an existing
tree while iterating. On Windows the same commands work in PowerShell or Git Bash.

## Branch protection

The check names that appear in pull requests are the job names: `typecheck, lint, test, build (20)` and
`typecheck, lint, test, build (22)` (matrix values appended by GitHub), and `testnet reference anchor (opt-in)` when it
runs. If you require checks in branch protection, keep those names in step with the workflow.

## Other automation

| File | Purpose |
|---|---|
| `scripts/create-issues.sh` | Creates GitHub issues from `docs/wave-issues.md` with the GitHub CLI. See below |
| `.github/pull_request_template.md` | PR checklist: `Closes #`, what changed, how it was tested, the four npm scripts, changelog |
| `.github/ISSUE_TEMPLATE/bug_report.md`, `feature.md` | Issue templates with the labels `bug` and `enhancement` |

### `scripts/create-issues.sh`

`scripts/create-issues.sh [--repo owner/name] [--dry-run]` parses every `## ` section of `docs/wave-issues.md` into an issue:
the section title becomes the issue title, the `- Complexity:` line (`trivial`, `medium` or `high`) and `- Type:` line become the
labels `complexity:<x>` and `type:<y>`, and the rest is the body, which must contain the headings `### Summary`,
`### Acceptance Criteria` and `### Tech Stack`. It skips a title that already exists, and `--dry-run` prints without calling
`gh`. Keep that format intact when editing `docs/wave-issues.md`. Maintainers run it; it needs an authenticated GitHub CLI.
