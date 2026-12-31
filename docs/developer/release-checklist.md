# Release checklist

Releases are made by maintainers. Nothing here has been run as a release yet: the packages are at 0.1.0, unpublished, and
`CHANGELOG.md` lists 0.1.0 as "unreleased". Use this list as the procedure for the first release and the ones after it. It
describes steps for the maintainers; contributors do not tag or publish.

## Before the release

1. **Scope.** All issues planned for the version are closed or moved. `docs/project/limitations.md` and the README "Current
   limitations" reflect reality.
2. **Green checks.** On each repository's default branch: typecheck, lint, test and build pass on Node 20 and 22 in CI. For
   Egress-mcp, CI builds the SDK default branch, so release the SDK first. Confirm the Node 20 result explicitly (see
   [Compatibility](../project/compatibility.md)); if the dependencies' engine ranges require 22.12 or later, change `engines`
   in both `package.json` files and the CI matrix to match.
3. **Opt-in testnet check.** Run the SDK `testnet` job (Actions, "Run workflow", tick `testnet`) or `EGRESS_TESTNET=1 npm run
   test:testnet` and record the result. Re-check whether the reference anchor now enables a SEP-31 asset; if it does, run
   the example (`DRY_RUN=1 npm run example`, then without) with a funded testnet key and update the "not verified end to end"
   statements everywhere they appear.
4. **Dependencies.** Update to the latest compatible versions, re-run everything, and update
   [Compatibility](../project/compatibility.md) from `package-lock.json`. Confirm that no secret, `.env`, `policy.yaml` or
   `.egress/` directory is tracked (`git ls-files`).
5. **Documentation.** Every page in `docs/SUMMARY.md` exists; every relative link resolves; command blocks match script names
   in `package.json`; figures in the docs were produced by running the code on the release commit.

## Versioning

Semantic versioning. While below 1.0, a minor bump may contain breaking changes and must say so in the changelog.

1. Set `version` in `package.json` (and the matching entries at the top of `package-lock.json`: run `npm install
   --package-lock-only`).
2. Egress-mcp only: `createServer(service, version = "0.1.0")` in `src/server.ts` is a constant default; update it to the new
   version (it is reported to MCP clients as the server version).
3. Update `CHANGELOG.md` (and `docs/project/changelog.md`): move "unreleased" to the version with the date, listing user-visible
   changes, fixes and any breaking changes.
4. Update version numbers quoted in the README and docs ("Version 0.1.0").

## Publishing to npm (when the maintainers decide to)

The repositories are not published today. Things to settle first:

- **The SDK** has `files: ["dist"]` and no `prepublishOnly` script, so run `npm run build` before `npm publish` and check
  `npm pack --dry-run` lists `dist/` and no source, tests or `.env` files.
- **The MCP server** declares `"@egress90/sdk": "file:../Egress-sdk"`, which cannot be published. Change it to the published SDK
  version range, regenerate the lockfile, and adjust the CI workflow (the sibling checkout is no longer needed). It also has a
  `bin` entry (`dist/bin.js`) whose first line is the `#!/usr/bin/env node` shebang; confirm it survives the build and is
  executable in the package. `files` includes `dist` and `policy.example.yaml`.
- Decide the package scope (`@egress90`) and access (`--access public`) and who holds the npm account. Use the maintainers'
  own credentials; never put tokens in the repository.
- Publish the SDK first, then the MCP server.

## Tagging and notes

1. Tag the release commit `vX.Y.Z` on each repository, annotated, after CI passes on that commit.
2. Create the GitHub release from the changelog text. State plainly what is verified and what is not (testnet only, not audited,
   anything unverified).
3. Update `docs/wave-issues.md`: remove or mark finished tasks; keep the section format intact (see
   [Adding a feature](adding-features.md#keeping-docswave-issuesmd-valid)).

## After the release

- Smoke test from a clean directory: clone, `npm ci`, build, run the quick start local script and, for the MCP server, one stdio
  session with a policy file (`tools/list`, then `egress_list_corridors`).
- If a documentation site is published (the docs folders are GitBook compatible, root `./docs/`), confirm that the site shows the
  new pages and that internal links work.
- Open the next "unreleased" section in `CHANGELOG.md`.

## Hot-fix rules

A security fix is prepared privately (the GitHub security advisory flow described in [Security policy](../project/security.md)),
released with a patch version, and announced in the changelog with the affected versions. Do not disclose details before a fix is
available.
