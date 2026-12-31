# Limitations and known gaps

A factual list of what the 0.1.0 release does not do, grouped by area. Items marked with a Wave issue are scoped tasks in
[Wave issues](../wave-issues.md) (SDK repository) or the same page in the Egress-mcp repository. Nothing here is hidden:
the same facts appear in the READMEs, the [Threat model](../security/threat-model.md) and the code.

## Release status

- Pre-1.0 (0.1.0), not published to npm, not audited.
- Testnet and local networks only. The MCP server refuses the public network's passphrase.
- Not verified end to end against a live anchor. The full flow (discovery, SEP-10, SEP-12, SEP-38, SEP-31, payment, status)
  is verified against local mock anchor and Horizon servers. Against SDF's reference anchor `testanchor.stellar.org` the
  opt-in test verifies discovery, SEP-10 (with a throwaway key) and `/info` only, because on 2026-12-31 that anchor's
  `/info` returned `{ "receive": {} }`, with no SEP-31 asset enabled. Anchor-specific behaviour is therefore not verified.
- GitHub Actions results are not part of this documentation's evidence; local runs on Node 24.15.0 are. See
  [Compatibility](compatibility.md) for the Node 20 note.

## SDK

| Gap | Detail | Task |
|---|---|---|
| No SEP-45 | Only `G` accounts authenticate (SEP-10). A business operating from a contract account cannot use the SDK | Wave issue: SEP-45 authentication |
| No `C...` destinations | The anchor's `stellar_account_id` must be `G...` or `M...`. A `C...` address needs a Stellar Asset Contract transfer; `buildPayment` throws `AddressError` | Wave issue: SAC transfer |
| No `W...` destinations | CAP-0084 muxed contract addresses are refused rather than paid without the mux id | Wave issue: `W...` support |
| No callbacks | Status is polled with `waitForStatus`; SEP-31 callback registration is not implemented | Wave issue: callbacks |
| No quote validation | Quote ids, prices and expiry are passed through; the SDK does not check that a quote matches the transaction | Wave issue: quote validation |
| Minimal `stellar.toml` parsing | Multi-line arrays, inline tables, escapes and triple-quoted strings are not supported; numbers stay strings | Wave issue: toml fixtures and hardening |
| No timeouts or retries | `fetch` has no timeout; nothing is retried; network failures surface as the runtime's `TypeError` | Wave issue: timeouts and bounded retries |
| No JWT lifecycle | `EgressClient` caches the token forever and does not refresh it; concurrent first calls can authenticate twice | |
| SEP-12 text fields only | No binary document upload and no customer deletion | Wave issue: SEP-12 binary fields and deletion |
| `EgressClient` has no wrapper for `updateTransaction` | Use the exported function with a context object | |
| `payTransaction` does not cross-check amounts | The `amount` argument is not compared with the anchor's `amount_in` | |
| `payTransaction` with no issuer pays the native asset | `asset.code` is ignored when `asset.issuer` is empty | |
| Horizon only | Account loading and submission use Horizon; Stellar RPC is not used | |
| No fee or sequence handling beyond defaults | Base fee (100 stroops), 300-second time bound, no fee bump, no retry on `tx_bad_seq` | |
| Single-asset payments | One payment operation per transaction; no path payments | |

## MCP server

| Gap | Detail | Task |
|---|---|---|
| stdio transport only | No Streamable HTTP transport, no remote authentication | Wave issue: HTTP transport |
| Approval is file based | A CLI writes a file; there is no webhook flow, timeout or approver identity | Wave issue: webhook approval |
| Audit log is not tamper-evident | Append-only by convention; no hash chain or signature | Wave issue: hash-chained log |
| No per-receiver caps, no rolling window | Caps are per asset code over UTC day and month | Wave issue: per-receiver caps |
| Refunds do not return budget | A refunded payout still counts against the daily and monthly totals | Wave issue: return refunds to the caps |
| No way to answer an anchor's information request | `customer_info_needed` and `pending_customer_info_update` require a human to edit the policy and restart; there is no CLI to update a customer record, and `transaction_info_needed` is reported but cannot be answered through the server | Wave issue: update a receiver's SEP-12 record |
| Signer from the environment only | `EGRESS_SENDER_SECRET`. A `Signer` can be injected only when embedding the service as a library | Wave issue: load a signer from a module |
| Policy typos are silent | Unknown keys are ignored without a warning, so a misspelled optional key disables that control. Duplicate receiver ids are accepted and the first wins | Wave issue: table-driven tests for invalid policies |
| Policy loaded once | Changes need a restart | |
| One process per state directory | Calls are serialised inside a process, not across processes | |
| `payout_prepared` logs the policy verdict only | Anchor-limit denials are not visible as denials in the log | |
| Customer ids are not surfaced | Ids returned by `PUT /customer` are not logged or shown, so they cannot be copied into `customerId` from the server's own output | |
| `egress_list_corridors` shows `enabled: true` when the anchor does not list the asset | In that case `anchorInfo` is absent; `egress_prepare_payout` still denies | |
| Server version string is a constant | `createServer(service, version = "0.1.0")` | |
| Plan lifetime fixed at 30 minutes in the CLI | `planTtlMinutes` is settable only when embedding the service | |
| Failed payment consumes the plan and the budget | After `payout_submitted` a failure leaves an open anchor transaction that needs manual follow-up | |
| Plans and approvals are not pruned | The state directory grows | |

## Out of scope by design

- Identity verification, KYB/KYC, sanctions screening and any compliance decision. Egress does not automate these and does
  not invent customer data.
- Custody, hosted services, anchor selection and routing between anchors.
- Mainnet operation in this release.

## How to read this list

If a gap blocks you, the Wave issues describe the intended work and its acceptance criteria. If you find a gap that is not
listed, open an issue with the commands you ran and the output (testnet only, secrets removed).
