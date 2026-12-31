# Compatibility matrix

Versions are read from `package.json` and `package-lock.json` of each repository and from the installed packages in the
development tree on 2026-12-31. "Declared" is the range in `package.json`; "Installed" is what the lockfile resolved and what
the tests ran against.

## Packages

| Package | Version | Node.js declared (`engines`) | Module format |
|---|---|---|---|
| `@egress90/sdk` | 0.1.0 | `>=20` | ESM only (`"type": "module"`, `exports["."]` with `import` and `types`) |
| `@egress90/mcp` | 0.1.0 | `>=20` | ESM only; one executable, `egress-mcp` |

Neither package is published to npm yet. The MCP package depends on the SDK as `"@egress90/sdk": "file:../Egress-sdk"`, so
both repositories must be checked out as siblings and the SDK built first.

## Runtime dependencies

| Dependency | Used by | Declared | Installed | Its own Node.js engine range |
|---|---|---|---|---|
| `@stellar/stellar-sdk` | SDK, MCP | `^17.5.0` | 17.5.0 | `>=22.12.0` |
| `@modelcontextprotocol/sdk` | MCP | `^1.32.3` | 1.32.3 | `>=18` |
| `yaml` | MCP | `^2.9.1` | 2.9.1 | `>= 14.6` |
| `zod` | MCP | `^4.6.7` | 4.6.7 | none declared |

## Development dependencies

| Dependency | Declared | Installed (SDK / MCP) | Its Node.js engine range |
|---|---|---|---|
| `typescript` | `^6.0.3` | 6.0.3 / 6.0.3 | `>=14.17` |
| `vitest` | `^5.1.2` | 5.1.2 / 5.1.2 | `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` |
| `eslint` | `^10.16.0` | 10.16.0 / 10.17.0 | `^20.19.0 \|\| ^22.13.0 \|\| >=24` |
| `@eslint/js` | `^10.0.1` | 10.0.1 / 10.0.1 | `^20.19.0 \|\| ^22.13.0 \|\| >=24` |
| `typescript-eslint` | `^8.74.0` | 8.74.0 / 8.77.0 | `^18.18.0 \|\| ^20.9.0 \|\| >=21.1.0` |
| `@types/node` | `^26.6.11` | 26.6.11 / 26.6.12 | none |
| `tsx` (SDK only) | `^4.23.15` | 4.23.15 | `>=18.0.0` |

## Node.js

| Node.js | Status |
|---|---|
| 24.15.0 (Windows 11, npm 11.12.1) | Used for every result in these docs: SDK 20 tests passed (2 skipped), MCP 19 passed, `tsc --noEmit` clean for both |
| 22.x | In the CI matrix (`node: [20, 22]`). Satisfies the engine ranges of every dependency above |
| 20.x | In the CI matrix and in the packages' `engines`. **Note:** `@stellar/stellar-sdk` 17.5.0 and `vitest` 5.1.2 declare a minimum of 22.12, so installing on Node 20 produces engine warnings from npm, and this documentation has not verified that the install and test run succeed there. Treat 22.12 or later as the verified baseline until the CI results for Node 20 are confirmed |

If you use Node 20 and see `EBADENGINE` warnings, that is the cause. The repositories' CI runs both versions on every pull
request; check the workflow results for the current state.

## Stellar network

| Item | Support |
|---|---|
| Networks | Stellar testnet and local networks (for example a Quickstart container). The MCP server refuses `Public Global Stellar Network ; September 2015` |
| Protocol version | Not tied to a protocol version: the SDK builds classic payment transactions and validates SEP-10 challenges with `@stellar/stellar-sdk` |
| Horizon | Required (account loading and transaction submission). The SDK does not use Stellar RPC |
| Addresses | `G...` and `M...` destinations are paid. `C...` (needs a SAC transfer) and `W...` (CAP-0084, Protocol 30 muxed contract addresses) are refused with an error. Contract-account (`C...`) senders cannot authenticate: SEP-45 is not implemented |

## Specifications

| SEP | Used for | Status |
|---|---|---|
| SEP-1 | Discovery of endpoints and signing key | Implemented (reads the keys listed in [Functions](../reference/sdk-functions.md#discovery-tomlts) with a minimal TOML reader) |
| SEP-10 | Authentication for `G` accounts | Implemented with challenge verification; no `client_domain`, no memo accounts |
| SEP-45 | Authentication for contract accounts | Not implemented (`WEB_AUTH_FOR_CONTRACTS_ENDPOINT` and `WEB_AUTH_CONTRACT_ID` are read from `stellar.toml` only) |
| SEP-9 / SEP-12 | Customer fields and records | `GET`/`PUT /customer` with text fields; no file upload, no delete |
| SEP-31 | Cross-border payments | Sending side: `GET /info`, `POST /transactions`, `GET /transactions/:id`, `PATCH /transactions/:id`. No callbacks |
| SEP-38 | Quotes | `GET /price` and `POST /quote`; responses are not validated |
| SEP-23 | Strkey | Via `@stellar/stellar-sdk` |
| MCP | Agent interface | stdio transport, tools capability, via `@modelcontextprotocol/sdk` 1.32 |

## Operating systems

Developed and tested on Windows 11. The CI workflows run on `ubuntu-latest`. The code uses only Node.js file, crypto and
HTTP APIs and no shell commands, so macOS and Linux are expected to work; Windows paths with backslashes are accepted for
`EGRESS_POLICY` and `EGRESS_STATE_DIR`.

## Anchors

The SDK follows the SEP-31 flow described in the specification. It was tested against local mock servers and, read-only,
against SDF's reference anchor `testanchor.stellar.org` (discovery, SEP-10 and `/info`). No full payout has been run against
a live anchor, so anchor-specific behaviour (required fields, memo types, status transitions) is not verified.
