# Errors and statuses

This page lists every error the SDK and the MCP server raise, what causes it and how to fix it, followed by the SEP-31
statuses. Messages are quoted exactly as the code writes them (`<...>` marks a value filled in at runtime).

## SDK error classes

All SDK errors extend `EgressError`, which extends `Error` and adds a string `code`. `error.name` is set to the class
name.

| Class | `code` | Extra properties | Thrown when |
|---|---|---|---|
| `EgressError` | any (`INSECURE_URL`, `TX_NOT_PAYABLE`, `TIMEOUT`, ...) | `code` | Base class; used directly for the three codes below |
| `AnchorHttpError` | `ANCHOR_HTTP_ERROR` | `status`, `url`, `body` | The anchor answered a non-2xx status |
| `CustomerInfoNeededError` | `ANCHOR_HTTP_ERROR` | adds `customerType?` | HTTP 400 with body `error: "customer_info_needed"` |
| `TransactionInfoNeededError` | `ANCHOR_HTTP_ERROR` | adds `fields` | HTTP 400 with body `error: "transaction_info_needed"` |
| `DiscoveryError` | `DISCOVERY_ERROR` | | `stellar.toml` lacks a key a call needs, or is not text |
| `AuthError` | `AUTH_ERROR` | | SEP-10 failed validation |
| `AddressError` | `ADDRESS_ERROR` | | The payment destination or memo cannot be used safely |

`CustomerInfoNeededError` and `TransactionInfoNeededError` extend `AnchorHttpError`, so `instanceof AnchorHttpError` is
also true for them. Check the more specific classes first.

### Messages, causes and fixes

| Error and message | Cause | Fix |
|---|---|---|
| `EgressError` (`INSECURE_URL`): `Refusing to send a token over plain HTTP to <host>` | A call that carries a JWT targets an `http:` URL whose host is not `localhost`, `127.0.0.1` or `[::1]` | Use an `https:` endpoint. For a local test anchor use `localhost` or `127.0.0.1` |
| `AnchorHttpError`: `Anchor request failed with HTTP <status>: <url>` | The anchor returned an error. `url` has no query string; `body` holds the parsed response | Read `error.body` (the anchor's own explanation) and `error.status`. 401 usually means an expired token: create a new client |
| `CustomerInfoNeededError` | The anchor wants SEP-12 data for the sender or receiver. `customerType` is the SEP-12 `type` it named | `client.customer({ type: err.customerType })` shows the fields; add them with `putCustomer`, then retry. In the MCP server a human adds them to the policy (see [Troubleshooting](../project/troubleshooting.md)) |
| `TransactionInfoNeededError` | The anchor wants extra transaction fields. `fields` is the object it returned | Retry `createTransaction` with `fields: { transaction: { ... } }` |
| `DiscoveryError`: `stellar.toml of <domain> has no <property>` | The anchor's `stellar.toml` does not publish the endpoint needed by this call. `<property>` is an `AnchorInfo` name such as `signingKey`, `webAuthEndpoint`, `directPaymentServer`, `kycServer`, `anchorQuoteServer` | Check the domain and the file at `https://<domain>/.well-known/stellar.toml`. The anchor may not support that SEP |
| `DiscoveryError`: `stellar.toml for <domain> is not text` | The response body parsed as JSON | The domain is serving something else at that path |
| `AuthError`: `Anchor challenge uses a different network passphrase` | Your `networkPassphrase` differs from the anchor's | Use the network the anchor runs on (testnet: `Networks.TESTNET`) |
| `AuthError`: `Invalid SEP-10 challenge: <reason>` | The challenge failed `WebAuth.readChallengeTx`: wrong signing key, wrong home domain or web auth domain, nonzero sequence, expired, malformed. Example reason: `The transaction source account is not equal to the server's account` | Confirm `domain` is the anchor that owns the `WEB_AUTH_ENDPOINT` and that the anchor's `SIGNING_KEY` is current. Never bypass this check |
| `AuthError`: `SEP-10 challenge was issued for a different account` | The challenge names another account than `signer.publicKey()` | Check the signer you passed |
| `AuthError`: `Anchor returned no token` | The anchor accepted the signed challenge but its response had no `token` | Anchor problem; inspect with a manual request |
| `AddressError`: `Anchor did not return a memo; refusing to pay` | `stellar_memo` or `stellar_memo_type` is missing | Wait for the anchor to supply instructions (`payTransaction` does this when given only an id) or contact the anchor |
| `AddressError`: `Contract (C...) destinations need a SAC transfer, not supported yet` | The anchor returned a `C...` account to pay | Not supported in this release; see the [Wave issue](../wave-issues.md) |
| `AddressError`: `Muxed contract (W...) destinations are not supported yet; refusing to pay without the mux id` | The anchor returned a `W...` address (CAP-0084) | Not supported; nothing is sent |
| `AddressError`: `Invalid Stellar destination address: <address>` | The strkey parser rejected the destination | Report to the anchor |
| `EgressError` (`TX_NOT_PAYABLE`): `Anchor ended the transaction as <error\|expired> before payment` | While waiting for payment instructions the transaction became `error` or `expired` | Create a new transaction |
| `EgressError` (`TIMEOUT`): `Timed out waiting for the anchor's payment instructions` | No `stellar_account_id` and memo within `instructionTimeoutMs` (default 120000) | Check the anchor; raise `instructionTimeoutMs` |

Errors the SDK does not wrap: `fetch` network failures (`TypeError: fetch failed`), Horizon submission failures from
`@stellar/stellar-sdk` (for example a transaction that Horizon rejects), and `Keypair.fromSecret` failures
(`invalid encoded string length: expected 56, got 7`).

## MCP server errors

The MCP server returns tool failures as a tool result with `isError: true` and a text message (secrets redacted). Invalid
input is rejected by the tool's schema before any code runs. In the table, "tool" is where it appears.

### Input validation (all tools)

| Message | Cause | Fix |
|---|---|---|
| `MCP error -32602: Input validation error: Invalid arguments for tool egress_prepare_payout: Invalid string: must match pattern /^\d+(\.\d{1,7})?$/ at amount` | `amount` is not a positive decimal string with up to seven places | Send a string such as `"50"` or `"10.25"`; no sign, exponent or thousands separators |

### Errors from tools

| Message | Tool | Cause | Fix |
|---|---|---|---|
| `receiver <id> is not allowlisted for <anchor>` | `egress_get_quote` | No receiver with that id registered with that anchor | Use an id from `egress_list_corridors` |
| `receiver <id> has no destinationAsset configured` | `egress_get_quote` | The receiver is paid in the sent asset, so there is nothing to quote | A human adds `destinationAsset` to the receiver |
| `anchor <domain> is not allowlisted` | `egress_get_quote`, execute | Anchor not in the policy | Use a listed anchor |
| `invalid plan id` | `egress_execute_payout` | The id contains characters outside `A-Za-z0-9-` | Pass the `planId` exactly as returned |
| `unknown plan <id>` | `egress_execute_payout` | No plan file with that id in `<stateDir>/plans` | Prepare again. Check that the server and the plan share the same `EGRESS_STATE_DIR` |
| `plan <id> was already executed` | `egress_execute_payout` | The audit log has a `payout_submitted` entry for this plan | A plan is single use. Prepare a new plan if you really want another payout |
| `plan <id> expired; prepare a new one` | `egress_execute_payout` | More than 30 minutes (default) passed since the plan was created | Prepare again |
| `approval record does not match this plan` | `egress_execute_payout` | The approval file for this plan holds a different plan hash than the plan file | Someone edited the plan or approval file. Investigate; do not approve |
| `unknown transaction <id>` | `egress_payout_status` | No `payout_created` entry for this anchor transaction id in the audit log | Only payouts created by this server (same state directory) can be queried |
| Any other text | any | Network failure, anchor error or SDK error. The message is the SDK or runtime message (redacted), see the SDK table | See the SDK table |

### Results that are not errors

`egress_prepare_payout` returns `allowed: false` with `reasons` instead of failing. The reasons the code can produce:

| Reason | Meaning |
|---|---|
| `Invalid amount "<x>": use a positive decimal with at most 7 decimal places` | Amount could not be parsed (returned alone) |
| `amount must be greater than zero` | Amount is `0` |
| `anchor <domain> is not allowlisted` | Anchor not in the policy |
| `asset <code> is not allowlisted for <domain>` | The requested asset differs from the one configured for the anchor |
| `receiver <id> is not allowlisted` | Unknown receiver id |
| `receiver <id> is not registered with anchor <domain>` | The receiver belongs to a different anchor |
| `no per-payout cap configured for <code>` | No `limits.perPayout` for the asset (with an unknown anchor the code is empty) |
| `amount exceeds the per-payout cap of <cap> <code>` | Above `limits.perPayout` |
| `daily cap of <cap> <code> would be exceeded (already <n>)` | Today's submitted total plus this amount is above `limits.daily` |
| `monthly cap of <cap> <code> would be exceeded (already <n>)` | Same for the month |
| `<anchor> does not accept <code> in SEP-31 /info` | The anchor's `/info` has no enabled entry for the asset |
| `amount is below the anchor minimum of <n>` / `amount is above the anchor maximum of <n>` | Outside `min_amount` / `max_amount` |
| `funding method <m> is not offered by the anchor` | The receiver's `fundingMethod` is not in `funding_methods` |
| `no issuer known for <code>; set anchors[].asset.issuer` | No issuer in the policy or the anchor's `stellar.toml`, and the code is not `XLM` or `native` |

`egress_execute_payout` returns a result object whose `status` is one of:

| `status` | Meaning | Next step |
|---|---|---|
| `submitted` | Anchor transaction created and the Stellar payment submitted. Fields: `transactionId`, `stellarTransactionHash`, `amount`, `assetCode` | Track with `egress_payout_status` |
| `approval_required` | Above the approval threshold and still `pending`. Fields: `approvalId` (equals the plan id), `how` | A human runs `egress-mcp approve <planId>`, then the agent executes again |
| `denied` | The policy no longer allows it (`reasons`), or a human rejected it (`a human rejected this payout`) | Do not retry the same plan |
| `customer_info_needed` | The anchor wants more SEP-12 data. Fields: `customerType`, `message` | A human extends the receiver's `fields` in the policy and restarts the server |
| `transaction_info_needed` | The anchor wants extra transaction fields. Field: `fields` | No tool or CLI command sends these fields in this release; see [Limitations](../project/limitations.md) |

### CLI and startup errors

| Output | Cause | Fix |
|---|---|---|
| `Usage: egress-mcp [serve] \| approvals \| approve <id> \| reject <id>` (exit 2) | Unknown command, or `approve`/`reject` without an id | Use one of the listed commands |
| `Set EGRESS_POLICY to the path of your policy file (see policy.example.yaml)` (exit 2) | `EGRESS_POLICY` is unset | Export the path |
| `Error: Set EGRESS_SENDER_SECRET to a testnet secret key (S...)` (stack trace, exit 1) | `EGRESS_SENDER_SECRET` is unset | Export a testnet secret key |
| `Error: invalid encoded string length: expected 56, got 7` | The value is not a Stellar secret key | Use a valid `S...` seed |
| `Error: no approval request <id>` | The id has no approval file in the state directory the CLI reads | Same `EGRESS_STATE_DIR` as the server; the request is created only when an above-threshold plan is executed |
| `Error: approval <id> is already approved` (or `rejected`) | A decision was already recorded | Decisions are final |
| `Error: Mainnet is not enabled in this release: use the testnet or a local network` | `network.passphrase` is the public network's | Use the testnet passphrase or omit the field |
| A `ZodError` with a path and message, for example `limits.perPayout.USDC: Invalid input: expected string, received number` | The policy file is invalid | See the [policy reference](policy.md) |
| `ENOENT: no such file or directory, open '<path>'` | `EGRESS_POLICY` points to a missing file | Fix the path (relative paths are resolved from the server's working directory) |

## SEP-31 statuses

`pending_sender`, `pending_stellar`, `pending_customer_info_update`, `pending_transaction_info_update`,
`pending_receiver`, `pending_external`, `completed`, `refunded`, `expired`, `error`. The meaning of each and what Egress
does with it is in [How it works](../concepts/how-it-works.md#sep-31-statuses). `waitForStatus` returns on `completed`,
`refunded`, `expired`, `error` and on the two `*_info_update` statuses.

## Audit event types

The MCP server's audit log entry types are listed in [State files](state-files.md#audit-events).
