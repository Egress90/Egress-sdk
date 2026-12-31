# Developer setup

For contributors and maintainers of the two repositories. Contribution rules are in [Contributing](../project/contributing.md).

## Prerequisites

- Node.js 22.12 or later is the verified baseline (the packages declare `>=20`; see [Compatibility](../project/compatibility.md)).
- npm (the repositories use `package-lock.json` and CI uses `npm ci`).
- Git. No Docker, Rust or global tools are needed.

## Layout on disk

Clone both repositories into the same parent directory. The MCP repository depends on the SDK through
`"@egress90/sdk": "file:../Egress-sdk"`, which npm installs as a symbolic link to the sibling directory.

```
workspace/
  Egress-sdk/
  Egress-mcp/
```

## First build

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp

cd Egress-sdk
npm ci
npm run typecheck && npm run lint && npm test && npm run build     # build writes dist/, which the MCP package imports

cd ../Egress-mcp
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

Order matters: Egress-mcp resolves `@egress90/sdk` through the SDK's `package.json` (`main` and `types` point into `dist/`),
so the SDK must be built before the MCP repository can typecheck, test or build. After changing SDK code, rebuild the SDK
before running the MCP checks.

Expected results on a healthy tree: SDK `Tests 20 passed | 2 skipped (22)` in 3 files plus one skipped file; MCP
`Tests 19 passed (19)` in 2 files; `tsc --noEmit` prints nothing for both.

## Scripts

SDK (`package.json`):

| Script | Command | Purpose |
|---|---|---|
| `npm run build` | `tsc -p tsconfig.build.json` | Compile `src/` to `dist/` (ES2022, NodeNext, declarations) |
| `npm run typecheck` | `tsc --noEmit` | Typecheck `src`, `test`, `examples`, `vitest.config.ts`, `eslint.config.js` |
| `npm run lint` | `eslint .` | ESLint with `@eslint/js` recommended and `typescript-eslint` recommended; ignores `dist` and `node_modules` |
| `npm test` | `vitest run` | All tests under `test/**/*.test.ts` (20 seconds per-test timeout) |
| `npm run test:testnet` | `vitest run test/testnet.test.ts` | The opt-in read-only testnet test; runs only with `EGRESS_TESTNET` set |
| `npm run example` | `tsx examples/pay-invoice.ts` | The invoice example (needs environment variables) |

MCP (`package.json`): the same `build`, `typecheck`, `lint` and `test`, plus `npm start` (`node dist/bin.js`). There is no
`example` or `test:testnet` script.

## Environment for development

| Variable | Needed for |
|---|---|
| `EGRESS_SENDER_SECRET` | `npm run example`; running the MCP server. A throwaway **testnet** key |
| `EGRESS_ANCHOR_DOMAIN`, `HORIZON_URL`, `DRY_RUN` | `npm run example` |
| `EGRESS_TESTNET` | `npm run test:testnet` |
| `EGRESS_POLICY`, `EGRESS_STATE_DIR` | Running the MCP server |

The tests need none of them. No `.env` file is read by any code; `.env.example` is documentation of names. Never commit
secrets, `policy.yaml` or `.egress/` (all are in the MCP `.gitignore`).

## Editor and style

- TypeScript strict mode with `noUncheckedIndexedAccess`; module `NodeNext`, so relative imports end in `.js`
  (`import ... from "./errors.js"`) even though the files are `.ts`.
- No formatter is configured; keep the surrounding style (two-space indentation, double quotes, trailing commas, semicolons).
- Errors extend `EgressError`; add new codes in `src/errors.ts`.

## Running things by hand

```sh
# SDK single test file (fastest feedback)
npx vitest run test/pay.test.ts

# a single test by name
npx vitest run -t "refuses W muxed contract destinations"

# MCP server against your own policy, from the built output
EGRESS_POLICY=./policy.yaml EGRESS_SENDER_SECRET=S... node dist/bin.js
```

On a loaded machine the first vitest run can take minutes, almost all of it module import time; subsequent runs are faster.

## Documentation

Both repositories contain a GitBook-compatible `docs/` folder with `SUMMARY.md` and a `.gitbook.yaml` (`root: ./docs/`).
Keep every page listed in `SUMMARY.md` and every relative link valid, and update the pages when behaviour changes (see
[Adding a feature](adding-features.md)).
