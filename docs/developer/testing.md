# Testing

Both repositories use Vitest 5 with `include: ["test/**/*.test.ts"]` and a 20-second per-test timeout
(`vitest.config.ts`). No test calls a public network unless `EGRESS_TESTNET` is set.

## SDK suites (20 tests plus 2 opt-in)

| File | Tests | What it covers |
|---|---|---|
| `test/flow.test.ts` | 12 | `parseStellarToml` (keys, arrays, `[[CURRENCIES]]`); `discover`; `requireField` failure; `parseDestination` for `G...`, garbage and `W...`; `memoFor`; the full SEP-10 + SEP-12 + SEP-31 flow against the mock anchor including polling order (`pending_stellar`, `pending_receiver`, `completed`) and `updateTransaction`; rejection of a challenge signed by the wrong anchor key; refusing a token over plain HTTP to a remote host; `AnchorHttpError` on a 404; stopping on `pending_customer_info_update`; redaction of JWTs and secret seeds |
| `test/client.test.ts` | 3 | `EgressClient` end to end (info, `putCustomer`, `createTransaction`, `payTransaction` dry run, `waitForStatus`); `CustomerInfoNeededError` with `customerType`; stopping on `pending_transaction_info_update` |
| `test/pay.test.ts` | 5 | A signed payment with the exact amount and memo; submission returning the hash; dry run not submitting; refusing without a memo; refusing `W...` destinations |
| `test/testnet.test.ts` | 2, skipped by default | Discovery and SEP-10 plus `/info` against `testanchor.stellar.org` with a throwaway key. Enabled by `EGRESS_TESTNET=1`; also the manual `testnet` job in CI |

Run:

```sh
npm test                                   # everything except the opt-in file's tests (they are skipped)
npx vitest run test/flow.test.ts           # one file
npx vitest run -t "dry run"                # by test name
EGRESS_TESTNET=1 npm run test:testnet      # opt-in, read-only, needs internet
```

Result on 2026-12-31: `Test Files 3 passed | 1 skipped (4)`, `Tests 20 passed | 2 skipped (22)`; with `EGRESS_TESTNET=1`,
`Tests 2 passed (2)`.

## MCP suites (19 tests)

| File | Tests | What it covers |
|---|---|---|
| `test/policy.test.ts` | 7 | `toStroops`/`fromStroops` round trip and rejects; `evaluate`: inside caps, approval threshold, per-payout, daily and monthly with spend, unknown receiver/anchor/asset; `parsePolicy` fails closed without `perPayout` and refuses mainnet |
| `test/service.test.ts` | 12 | The five tools through an in-memory MCP client: tool list; corridors with caps; prepare, execute and status end to end; single execution; denial before touching the anchor; daily cap from the audit log; hold until approval; rejected plan not paid; anchor minimums at prepare; quotes in the receiver's currency and firm quote on execute; `customer_info_needed` without paying; no secrets or tokens in the audit log |

Result on 2026-12-31: `Test Files 2 passed (2)`, `Tests 19 passed (19)`.

## Test helpers

- `test/anchor.ts` (both repositories, slightly different): an HTTP server on `127.0.0.1:<random port>` that serves
  `/.well-known/stellar.toml`, SEP-10 (`/auth`, building real challenge transactions with `WebAuth.buildChallengeTx`), SEP-31
  (`/sep31/info`, `/sep31/transactions`), SEP-12 (`/sep12/customer`) and, in the MCP copy, SEP-38 (`/sep38/price`,
  `/sep38/quote`). It returns `{ url, host, close() }` plus request logs or counters.
  - SDK options: `destination`, `statuses` (sequence returned by `GET /transactions/:id`; the last repeats), `customerInfoNeeded`.
  - MCP options: `quotesSupported`, `customerInfoNeeded`, `status`, `min`, `max`.
- `test/horizon.ts` (MCP) and inline servers in the SDK tests: a Horizon stand-in that serves any account (`GET`) and accepts
  every submission (`POST`), counting submissions.
- The mock anchor's data (prices, fees, hashes) is fixed and has no economic meaning.

## Writing a test

1. Start the mock anchor (and Horizon stand-in) in `beforeAll`; close them in `afterAll`.
2. Build the object under test with `scheme: "http"` and the anchor's `host`.
3. For MCP behaviour, go through `createServer(service)` and an `InMemoryTransport` client, as `service.test.ts` does, and
   parse the JSON text result.
4. For policy semantics add a table row to `policy.test.ts`; `evaluate` needs no I/O.
5. A new audit event should be asserted through `service.audit.entries()`.
6. Do not weaken an assertion to make a test pass; fix the cause.

## What is not tested

- A complete payout against a live anchor (none is available without KYB; SDF's reference anchor lists no SEP-31 asset).
- Real Horizon behaviour (the Horizon servers are stand-ins). Transaction building and signing are real; submission is not.
- Behaviour on Node 20 (the CI matrix includes it; see [Compatibility](../project/compatibility.md)).
- The stdio entry point (`bin.ts`) in an automated test. It was exercised manually for this documentation: usage text, error
  exits, a stdio `tools/list` session and `approvals` on an empty state directory.
- Concurrency across processes.
