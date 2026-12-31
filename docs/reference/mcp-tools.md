# MCP tools reference

The Egress MCP server (`egress-mcp`, package `@egress90/mcp`) registers five tools. Server name `egress-mcp`, version
`0.1.0`, declared capability `tools` with `listChanged`. Transport: stdio only. Names, titles, descriptions and input
schemas below were captured from a running server with an MCP client's `tools/list` call.

Every tool returns a single text content item. On success the text is the JSON result pretty-printed with two-space
indentation; there is no structured output schema. On failure the result has `isError: true` and the text is the error
message with JWT-shaped and secret-key-shaped substrings redacted. Tool arguments are validated first against the schema
(JSON Schema draft-07, generated from zod).

The `amount` argument everywhere is a **string** matching `^\d+(\.\d{1,7})?$`: digits with an optional fractional part of
one to seven digits. No sign, exponent, thousands separator or leading dot.

Typical order of calls: `egress_list_corridors`, optionally `egress_get_quote`, `egress_prepare_payout`,
`egress_execute_payout` (twice if approval is needed), `egress_payout_status`.

## egress_list_corridors

Title: *List payout corridors*. Description: "Allowlisted anchors with what each accepts (limits, fees, funding methods),
the receivers a human registered, and the spending caps in force."

Input: none (`{}`).

Result: an array with one element per anchor in the policy.

| Field | Type | Meaning |
|---|---|---|
| `anchor` | string | Anchor home domain |
| `assetCode` | string | The asset configured for this anchor |
| `enabled` | boolean | `info.receive[assetCode].enabled`, or `true` when the anchor's `/info` does not list the asset at all (in that case `anchorInfo` is absent) |
| `anchorInfo` | object | The anchor's SEP-31 `/info` entry for the asset: `enabled`, `min_amount`, `max_amount`, `fee_fixed`, `fee_percent`, `funding_methods`, `quotes_supported` and so on |
| `receivers` | array | `{ id, label?, destinationAsset?, fundingMethod? }` for each receiver registered with this anchor. Customer ids and fields are not shown |
| `caps` | object | `{ perPayout, daily, monthly, approvalAbove }` for the asset; unset caps are omitted |
| `error` | string | Present instead of `enabled`/`anchorInfo` if the anchor could not be reached or authenticated (redacted message) |

Example element from the mock anchor:

```json
{
  "anchor": "127.0.0.1:52191",
  "assetCode": "USDC",
  "enabled": true,
  "anchorInfo": { "enabled": true, "quotes_supported": true, "min_amount": 1, "max_amount": 1000, "fee_fixed": 1, "funding_methods": ["SEPA"] },
  "receivers": [ { "id": "acme", "label": "Acme Supplies Ltd", "destinationAsset": "iso4217:NGN", "fundingMethod": "SEPA" } ],
  "caps": { "perPayout": "500", "daily": "1000", "monthly": "5000", "approvalAbove": "200" }
}
```

Note: against SDF's reference anchor on 2026-12-31 (which listed no SEP-31 asset) the element had `enabled: true` and no
`anchorInfo`. Treat a missing `anchorInfo` as "the anchor does not list this asset"; `egress_prepare_payout` will deny with
`<anchor> does not accept <code> in SEP-31 /info`.

Side effects: calls the anchor's `stellar.toml`, SEP-10 (first use per anchor), and `/info`. No audit entry is written.

## egress_get_quote

Title: *Get a quote*. Description: "SEP-38 price for paying a registered receiver in their destination currency.
Indicative by default; firm creates a quote that expires."

| Argument | Type | Required | Meaning |
|---|---|---|---|
| `anchor` | string | yes | Anchor home domain from `egress_list_corridors` |
| `receiverId` | string | yes | A receiver registered with that anchor; it must have `destinationAsset` |
| `amount` | string | yes | Amount of the **sent** Stellar asset (the `sell_amount`) |
| `firm` | boolean | no | `true` requests a firm quote (`POST /quote`); default is an indicative price (`GET /price`) |

Result: `{ "firm": false, "price": { total_price, price, sell_amount, buy_amount } }` or
`{ "firm": true, "quote": { id, expires_at, total_price, price, sell_asset, sell_amount, buy_asset, buy_amount } }`. The
numbers are the anchor's, passed through.

Request sent to the anchor: `sell_asset` is `stellar:<CODE>:<ISSUER>` (or `native` when no issuer is known), `buy_asset` is
the receiver's `destinationAsset`, `sell_amount` is `amount`, `context` is `sep31`, `buy_delivery_method` is the receiver's
`fundingMethod`.

Errors: `receiver <id> is not allowlisted for <anchor>`; `receiver <id> has no destinationAsset configured`;
`anchor <domain> is not allowlisted`.

Notes: this tool does not check caps and writes no audit entry. A firm quote is created at the anchor and expires; it is not
reused by `egress_execute_payout`, which requests its own firm quote.

## egress_prepare_payout

Title: *Prepare a payout*. Description: "Validates the receiver, anchor limits and spending policy and returns a plan. Does not
pay. Pass the returned planId to egress_execute_payout."

| Argument | Type | Required | Meaning |
|---|---|---|---|
| `anchor` | string | yes | Anchor home domain |
| `receiverId` | string | yes | Receiver id from the policy |
| `amount` | string | yes | Amount of the asset configured for the anchor |

Result:

| Field | Type | Meaning |
|---|---|---|
| `allowed` | boolean | `true` only if every check passed |
| `requiresApproval` | boolean | `true` if `amount` is above `limits.approvalAbove` for the asset. Always `false` when `allowed` is `false` |
| `reasons` | string[] | Why the request was denied; empty when allowed. See [Errors: results that are not errors](errors.md#results-that-are-not-errors) |
| `planId` | string | Present when allowed. A UUID |
| `plan` | object | Present when allowed. See below |

Plan fields: `id`, `createdAt`, `expiresAt` (30 minutes later by default), `anchor`, `receiverId`, `assetCode`,
`assetIssuer?`, `amount`, `destinationAsset?`, `fundingMethod?`, `indicativePrice?` (only when the receiver has a
`destinationAsset` and the anchor supports quotes) and `anchorLimits` (`min`, `max`, `fee_fixed`, `fee_percent`).

Checks, in order: (1) the policy (`evaluate`); (2) the anchor's `/info`: the asset is enabled, `min_amount`/`max_amount`,
and the receiver's `fundingMethod` is offered; (3) an issuer is known (policy, else `stellar.toml`; `XLM` and `native` need
none). A policy denial is returned without calling the anchor. The plan is written to `<stateDir>/plans/<planId>.json`.

Example (allowed, mock anchor, 100 USDC):

```json
{
  "planId": "9eacf08c-99ff-42fa-9172-61f9ee9ec73f",
  "allowed": true,
  "requiresApproval": false,
  "reasons": [],
  "plan": {
    "id": "9eacf08c-99ff-42fa-9172-61f9ee9ec73f",
    "createdAt": "2026-12-30T10:00:01.000Z",
    "expiresAt": "2026-12-30T10:30:01.000Z",
    "anchor": "127.0.0.1:52191",
    "receiverId": "acme",
    "assetCode": "USDC",
    "assetIssuer": "GC5U6PQYV2DTTQI2PMFOVZROB2F4753GHYPV4DCV3CDMPM5YA3IUMPYD",
    "amount": "100",
    "destinationAsset": "iso4217:NGN",
    "fundingMethod": "SEPA",
    "indicativePrice": { "total_price": "1500", "price": "1500", "sell_amount": "100", "buy_amount": "15000" },
    "anchorLimits": { "min": 1, "max": 1000, "fee_fixed": 1 }
  }
}
```

Example (denied): `{ "allowed": false, "requiresApproval": false, "reasons": ["amount is below the anchor minimum of 1"] }`.

Side effects: writes a `payout_prepared` audit entry (with the policy verdict, even if the anchor check later denies it), the
plan file, and may authenticate with the anchor. It never signs and never pays.

## egress_execute_payout

Title: *Execute a prepared payout*. Description: "Pays a prepared plan. The policy is checked again first; above the approval
threshold a human must approve it with the egress-mcp CLI."

| Argument | Type | Required | Meaning |
|---|---|---|---|
| `planId` | string | yes | The `planId` from `egress_prepare_payout` |

Calls are serialised inside one server process (one at a time, in arrival order).

Sequence: load the plan; fail if it was already executed or expired; re-run the policy with the current spend; if denied,
audit `payout_denied` and return `denied`; if approval is required, create or read the approval record and return
`approval_required` (pending), `denied` (rejected) or continue (approved); register the receiver and, if configured, the
sender with SEP-12; request a firm quote when the receiver has a `destinationAsset` and the anchor supports quotes; create the
SEP-31 transaction; audit `payout_created`; audit `payout_submitted` (this is the moment the amount counts toward caps); pay
on Stellar; audit `payout_paid`.

Result variants:

```json
{ "status": "submitted", "transactionId": "tx-1", "stellarTransactionHash": "<64 hex>", "amount": "100", "assetCode": "USDC" }
{ "status": "approval_required", "approvalId": "<planId>", "how": "Run: egress-mcp approve <planId>" }
{ "status": "denied", "reasons": ["a human rejected this payout"] }
{ "status": "customer_info_needed", "customerType": "sep31-receiver", "message": "The anchor needs more SEP-12 customer data. A human must add it to the receiver record in the policy file." }
{ "status": "transaction_info_needed", "fields": { } }
```

Errors (as tool errors): `invalid plan id`, `unknown plan <id>`, `plan <id> was already executed`,
`plan <id> expired; prepare a new one`, and anything the anchor or Horizon raises. If the Stellar payment fails after the
anchor transaction was created, an audit entry `payout_pay_failed` is written, the error is returned, the plan counts as
executed and its amount stays counted against the caps. See [Troubleshooting](../project/troubleshooting.md).

Receiver and sender customer records are sent to the anchor (`PUT /customer`) on **every** execution unless a
`customerId` / `senderCustomerId` is configured; set the ids once the anchor has returned them.

## egress_payout_status

Title: *Payout status*. Description: "Current anchor status of a payout created by this server, including any information the
anchor still needs from a human."

| Argument | Type | Required | Meaning |
|---|---|---|---|
| `transactionId` | string | yes | `transactionId` from a `submitted` result |

Result: `{ "transaction": <SEP-31 transaction object>, "needs"?: { action, message, fields } }`. `needs` is present when the
status is `pending_customer_info_update` (action: a human must update the receiver's SEP-12 record with the anchor) or
`pending_transaction_info_update` (action: a human must supply the requested transaction fields); `message` is the anchor's
`required_info_message` and `fields` its `required_info_updates`.

Example (mock anchor): `{ "transaction": { "id": "tx-1", "status": "pending_receiver" } }`.

Error: `unknown transaction <id>` unless this server's audit log has a `payout_created` entry for it. Writes a
`payout_status_checked` audit entry.

## Calling the tools from code

Using the MCP TypeScript client:

```ts
const result = await client.callTool({
  name: "egress_prepare_payout",
  arguments: { anchor: "testanchor.stellar.org", receiverId: "acme-supplier", amount: "50" },
});
const text = (result.content as { text: string }[])[0].text;   // JSON string, or an error message when result.isError
```

A complete runnable example against the local mock anchor is in the [quick start](../getting-started/quick-start.md).

Related: [Policy file](policy.md), [CLI and environment](mcp-cli.md), [State files](state-files.md).
