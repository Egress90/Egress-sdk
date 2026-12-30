# Wave issues

Open tasks, each sized for one contributor in a one-week Wave sprint.
Points: Trivial 100, Medium 150, High 200.

Every task starts from the same setup and must keep CI green:

```sh
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

`scripts/create-issues.sh` turns each `## ` section of this page into a GitHub
issue, so keep the layout: a commit-style title, the `Complexity` and `Type`
lines, then `### Summary`, `### Acceptance Criteria` and `### Tech Stack`.

---

## feat(auth): SEP-45 authentication for contract accounts

- Complexity: High
- Type: feature

### Summary

`authenticate()` implements SEP-10, which covers `G` accounts. A business that
operates from a smart contract (`C...`) account must authenticate with SEP-45.
Anchors publish `WEB_AUTH_FOR_CONTRACTS_ENDPOINT` and `WEB_AUTH_CONTRACT_ID` in
`stellar.toml`; `discover()` already exposes them as `webAuthContractEndpoint`
and `webAuthContractId`.

Add `authenticateContract()` that requests the challenge (a list of Soroban
authorization entries), verifies it against the anchor's signing key and the web
auth contract, has the `Signer` sign the entry for the client account, and
exchanges it for a JWT. Extend `Signer` with an optional method for signing
authorization entries and keep the existing SEP-10 path unchanged.

Affected files: `src/auth.ts`, `src/signer.ts`, `src/client.ts`, `src/errors.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `authenticateContract()` verifies the challenge before signing and rejects a challenge for another account, contract or home domain.
- [ ] `EgressClient` picks SEP-45 when the signer's account is a `C...` address.
- [ ] Tests run against a local mock web-auth endpoint and cover the rejection cases.
- [ ] The README states which SEP-45 version of the spec was followed.

### Tech Stack

TypeScript, `@stellar/stellar-sdk` (authorization entries, `rpc`), SEP-45.

## feat(pay): pay C... destinations with a SAC transfer

- Complexity: High
- Type: feature

### Summary

`buildPayment()` sends classic payments and refuses `C...` destinations. An
anchor may return a contract address as `stellar_account_id`. Pay it by invoking
`transfer` on the asset's Stellar Asset Contract through Stellar RPC
(`simulateTransaction`, assemble, sign, `sendTransaction`, poll `getTransaction`),
attaching the anchor's memo as the transaction memo.

Affected files: `src/pay.ts`, `src/address.ts`, `test/pay.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `pay()` accepts an `rpcUrl` option and uses it for `C...` destinations only; `G...` and `M...` keep using Horizon.
- [ ] The SAC contract id is derived from the asset with `Asset.contractId(networkPassphrase)`.
- [ ] A failed simulation or transaction surfaces the RPC error without leaking the signer's secret.
- [ ] Tests use a local RPC stub; an opt-in test documents how to run against testnet.

### Tech Stack

TypeScript, `@stellar/stellar-sdk` `rpc.Server`, SEP-41 / SAC.

## feat(address): support W... muxed contract destinations (CAP-0084)

- Complexity: Medium
- Type: feature

### Summary

From Protocol 30 an anchor can return a `W...` muxed contract address. The SDK
refuses it with a clear error because it cannot yet carry the mux id. Once
`@stellar/stellar-sdk` can decode `W...` strkeys, parse the address into the
contract id and mux id, and pass both to the SAC `transfer` call (depends on the
SAC transfer issue) so the payment is never sent without the mux id.

Check the installed `@stellar/stellar-sdk` for a strkey decoder before starting;
if it is not available yet, implement the decoder in `src/address.ts` from CAP-0084
and test it against the CAP's test vectors.

Affected files: `src/address.ts`, `src/pay.ts`, `test/flow.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `parseDestination()` returns `kind: "muxed-contract"` with the contract id and the mux id.
- [ ] A payment to a `W...` address carries the mux id, verified in a test that decodes the built transaction.
- [ ] A malformed `W...` string raises `AddressError`.
- [ ] The README compatibility table lists the Protocol 30 support.

### Tech Stack

TypeScript, strkey (SEP-23), CAP-0084.

## feat(status): register SEP-31 transaction callbacks

- Complexity: Medium
- Type: feature

### Summary

Status tracking only polls. SEP-31 lets the sender register a callback URL with
`PUT /transactions/:id/callback`; the receiving anchor then POSTs the transaction
object on every status change.

Add `registerCallback()` in `src/sep31.ts` and a small `createCallbackHandler()`
that returns a Node `http` request listener. The listener must verify the anchor's
signature header when the anchor sends one (`Signature` / `X-Stellar-Signature`,
per the SEP) using the `SIGNING_KEY` from `stellar.toml`, and pass the parsed
transaction to a user callback.

Affected files: `src/sep31.ts`, `src/callback.ts` (new), `src/index.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `registerCallback()` handles the `204` success and the `404` "callbacks not supported" response with a typed error.
- [ ] The handler rejects an unsigned or wrongly signed request when verification is enabled.
- [ ] Tests cover the handler with a mock anchor that posts status changes.
- [ ] Documented in `docs/reference/sdk.md`.

### Tech Stack

TypeScript, Node `http`, SEP-31 callbacks, SEP-10 signing key verification.

## feat(quote): validate SEP-38 quotes before creating a transaction

- Complexity: Medium
- Type: feature

### Summary

`createQuote()` returns the anchor's quote unchecked. Before a payout the SDK
should confirm the quote matches what the caller asked for: same sell and buy
assets, `sell_amount` equal to the amount that will be sent, and `expires_at` far
enough in the future to finish the payment (configurable margin). It should also
read SEP-38 `GET /info` to confirm the asset pair and delivery method are offered.

Affected files: `src/quote.ts`, `src/client.ts`, `src/errors.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `validateQuote(quote, expected, { marginSeconds })` throws a typed `QuoteError` naming the mismatching field.
- [ ] `EgressClient` exposes `quoteInfo()` for SEP-38 `/info`.
- [ ] Table-driven tests cover each mismatch and an expired quote.

### Tech Stack

TypeScript, SEP-38, `vitest`.

## test(toml): stellar.toml fixtures and parser hardening

- Complexity: Trivial
- Type: test

### Summary

`parseStellarToml()` is a small reader for the top-level keys and `[[CURRENCIES]]`
tables that discovery needs. Add fixture files copied from real public
`stellar.toml` files (testnet reference anchor plus two others; check each
license or write equivalents) and tests proving discovery works on them. Fix
whatever the fixtures expose (multi-line arrays, single-quoted strings, inline
tables, `[DOCUMENTATION]` sections, comments after values).

Affected files: `src/toml.ts`, `test/fixtures/*.toml` (new), `test/toml.test.ts` (new).

Test command: `npm test`

### Acceptance Criteria

- [ ] At least three fixtures with the expected `AnchorInfo` asserted.
- [ ] Parser bugs found by the fixtures are fixed with a test each.
- [ ] No new runtime dependency unless justified in the pull request.

### Tech Stack

TypeScript, TOML, `vitest`.

## feat(http): timeouts and bounded retries for anchor requests

- Complexity: Trivial
- Type: feature

### Summary

`request()` has no timeout and never retries. Add an `AbortSignal` timeout
(default 30 s, configurable on `EgressClient`) and retry idempotent `GET`
requests on network errors and HTTP 502/503/504 with capped exponential backoff.
Never retry `POST`, `PUT` or `PATCH`: a repeated `POST /transactions` could create
a second payout.

Affected files: `src/http.ts`, `src/client.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] Timeout raises `EgressError` with code `TIMEOUT`.
- [ ] GET retries are bounded and covered by a test with a flaky mock server.
- [ ] A test proves a failed `POST` is not retried.

### Tech Stack

TypeScript, `fetch`, `AbortSignal.timeout`.

## feat(kyc): SEP-12 binary fields and customer deletion

- Complexity: Medium
- Type: feature

### Summary

`putCustomer()` sends text fields as multipart form data. SEP-12 also accepts
binary files (for example `photo_id_front`) and has `DELETE /customer/:account`
and `PUT /customer/verification`. Add file support (`Blob`/`Uint8Array` values),
`deleteCustomer()` and `verifyCustomer()` with the SEP-12 request shapes.

Affected files: `src/kyc.ts`, `src/http.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] Binary values are sent as multipart file parts and tested against the mock anchor.
- [ ] `deleteCustomer()` and `verifyCustomer()` are implemented per SEP-12 and documented.
- [ ] Values are never logged; errors pass through `redact()`.

### Tech Stack

TypeScript, `FormData`, SEP-12.

## docs(example): pay an invoice on testnet with the reference anchor

- Complexity: Trivial
- Type: docs

### Summary

`examples/pay-invoice.ts` runs the whole flow, but the instructions for obtaining
testnet USDC/SRT for a throwaway key, setting the trustline, and registering a
receiver with `testanchor.stellar.org` are not written down. Run the example end
to end on testnet, fix what breaks, and write `docs/guides/testnet-walkthrough.md`
with real commands and a sample of the output (secrets removed).

Affected files: `examples/pay-invoice.ts`, `docs/guides/testnet-walkthrough.md` (new), `docs/SUMMARY.md`, `README.md`.

Test command: `npm run typecheck && npm run lint`

### Acceptance Criteria

- [ ] The walkthrough lists each command with its expected result.
- [ ] The example exits non-zero with a clear message when a required env var is missing.
- [ ] The README says which parts were verified and on what date.

### Tech Stack

TypeScript, `tsx`, Stellar testnet (Friendbot, Horizon), SDF reference anchor.
