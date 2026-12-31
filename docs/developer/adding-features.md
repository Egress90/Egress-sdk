# Adding a feature

A worked procedure for the most common changes. Each follows the same loop: write the test against the mock anchor, make it
pass, update the docs and the changelog, run the four CI commands.

## The general loop

1. Read the relevant Wave issue in [Wave issues](../wave-issues.md) (or open one) for context, acceptance criteria and
   the files to touch.
2. Write a failing test first, in `test/` of the affected repository, using the mock anchor.
3. Implement in `src/`. Keep policy logic in `policy.ts` (MCP) and anchor protocol logic in the SDK.
4. Export public additions from `src/index.ts` (the SDK's index re-exports whole modules; the MCP index does too).
5. Update the documentation (see the table at the end) and `CHANGELOG.md`.
6. Run `npm run typecheck && npm run lint && npm test && npm run build` in the repository. If you changed the SDK, rebuild it and
   run the same four commands in Egress-mcp.
7. Open a pull request using the template; write `Closes #<issue>`.

## Add or change an SDK function

Example: a new SEP-31 call.

1. Add the function to the module for that SEP (`src/sep31.ts`) following the existing shape: a context object
   (`server`, `jwt`, optional `fetch`), then arguments; build the URL with `encodeURIComponent` for path parameters; call the
   internal `request` helper. Do not call `fetch` directly: the helper provides token safety and error mapping.
2. Export the types it needs.
3. If it belongs on the high-level client, add a method to `EgressClient` (`src/client.ts`) that takes the server, token and
   `fetch` from the cached context.
4. Add the endpoint to `test/anchor.ts` (for example a `GET /sep31/...` branch) and a test in `test/flow.test.ts`.
5. Document it in [Functions](../reference/sdk-functions.md) and [EgressClient](../reference/sdk-client.md) and add types to
   [Types](../reference/sdk-types.md).

## Add a new error

1. Add a class in `src/errors.ts` extending `EgressError` with a unique string `code`, or reuse `EgressError` with a code, as
   `INSECURE_URL` and `TIMEOUT` do.
2. Throw it at the point of detection, with a message that says what to do.
3. Add a row to [Errors and statuses](../reference/errors.md) with the exact message, cause and fix, and a test that asserts the
   message.

## Add or change a policy field (MCP)

1. Extend `PolicySchema` in `src/policy.ts`. Decide the default and whether the field is required; prefer failing closed.
   Remember that zod ignores unknown keys, so a new optional control that is silently ignored when misspelled needs a
   test and a documentation warning.
2. If the field affects a decision, implement it in `evaluate` (pure) and add rows to `test/policy.test.ts`.
3. If it affects a tool's behaviour, change `src/service.ts` and test through `test/service.test.ts`.
4. Update `policy.example.yaml`, the [policy reference](../reference/policy.md) (type, default, constraints, example) and the
   validation message table.

## Add an audit event

1. Call `this.audit.append("<type>", { ... })` at the point in `service.ts`; write it before the action it describes if the
   action can fail ambiguously (as `payout_submitted` precedes the payment).
2. Assert it in `service.test.ts` through `service.audit.entries()`.
3. Add it to the table in [State files](../reference/state-files.md#audit-events). If it changes the meaning of the caps
   (`spent`) or the single-execution guard, document that in the same page.

## Add an MCP tool

1. Register it in `src/server.ts` with `server.registerTool(name, { title, description, inputSchema }, handler)`, wrapping the
   handler with `run(...)` so errors are redacted. Use the shared `amount` schema for amounts.
2. Put the logic in `EgressService`, not in the handler. Policy checks must happen before any signing.
3. Add the tool to the expected list in the `exposes the five tools` test (update the name and the count) and test it.
4. Document it in [MCP tools](../reference/mcp-tools.md) with arguments, result, errors and side effects, and in the README's
   tool table.

## Change the CLI

`src/bin.ts` is the whole CLI. Add the command to the `usage()` text and the dispatch, document it in
[CLI and environment](../reference/mcp-cli.md). `bin.ts` has no automated test; verify by running `node dist/bin.js <command>`
after `npm run build` and record the output in the documentation.

## Documentation to update

| You changed | Update |
|---|---|
| SDK public API | `docs/reference/sdk-*.md`, README feature table, `CHANGELOG.md` |
| Errors | `docs/reference/errors.md` |
| Policy fields | `policy.example.yaml`, `docs/reference/policy.md`, README |
| Tools | `docs/reference/mcp-tools.md`, README table, agent guide if the call sequence changes |
| Audit or state files | `docs/reference/state-files.md`, threat model if guarantees change |
| Limitations closed or opened | `docs/project/limitations.md`, README "Current limitations", Wave issues if a task is finished |
| Dependencies or Node versions | `docs/project/compatibility.md` |
| Scripts or CI | `docs/developer/*.md`, CONTRIBUTING |

Check every number you write in the docs by running the code; `docs/concepts/worked-numbers.md` lists the commands that
produced its figures.

## Keeping `docs/wave-issues.md` valid

`scripts/create-issues.sh` parses it. Each issue is a `## <commit-style title>` section with `- Complexity: Trivial|Medium|High`,
`- Type: <kind>`, and the headings `### Summary`, `### Acceptance Criteria` and `### Tech Stack`. `## ` lines inside code fences
are ignored. Verify with `scripts/create-issues.sh --dry-run`, which does not contact GitHub.
