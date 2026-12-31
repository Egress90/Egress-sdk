# Worked numbers

Every figure on this page was produced by running the code in this project (the `evaluate` function, the `EgressService`
against the repository's mock anchor, the SDK's memo and payment builders) on 2026-12-31. Nothing here is an estimate of
what a real anchor charges: the mock anchor's `/info` is `min_amount: 1`, `max_amount: 1000`, `fee_fixed: 1`, and the
mock's SEP-38 answers are fixed strings. Egress itself never computes fees or exchange rates; it forwards what the anchor
says.

## 1. Amounts are exact: 7 decimal places, stored as stroops

Stellar amounts have at most 7 decimal places. The MCP server converts every amount to an integer number of *stroops*
(1 unit = 10,000,000 stroops) with `toStroops` and never uses floating point for money.

| Amount string | Stroops | Back to a string |
|---|---|---|
| `0.1234567` | 1234567 | `0.1234567` |
| `12.5` | 125000000 | `12.5` |
| `500` | 5000000000 | `500` |
| smallest unit | 1 | `0.0000001` |

Inputs the parser rejects, with the exact message:

| Input | Result |
|---|---|
| `1.12345678` (8 places) | `Invalid amount "1.12345678": use a positive decimal with at most 7 decimal places` |
| `-1`, `1e3`, `.5`, `abc`, empty string | same message with the input echoed |
| `0` | parses, but the policy then denies it: `amount must be greater than zero` |

Why it matters: in JavaScript `0.1 + 0.2` is `0.30000000000000004`. In stroops it is `1000000 + 2000000 = 3000000`,
which prints as `0.3`. Caps compare stroop integers, so a payout that lands exactly on a cap is allowed and one stroop
over is denied.

One transaction fee in the SDK's payment builder is the Stellar base fee of 100 stroops, which is `0.00001` in the
native asset (XLM). The built transaction's time bound is 300 seconds.

## 2. One payout against a policy

Policy used for the tables below (all amounts are USDC strings):

```yaml
limits:
  perPayout:     { USDC: "500" }
  daily:         { USDC: "1000" }
  monthly:       { USDC: "5000" }
  approvalAbove: { USDC: "200" }
```

Each row is the exact verdict `evaluate` returned (`requiresApproval` is only meaningful when `allowed` is true).

| Request | Already spent | Verdict |
|---|---|---|
| 150 | 0 today | allowed, no approval |
| 200 | 0 today | allowed, no approval (the threshold is "above", so 200 is not above 200) |
| 200.0000001 | 0 today | allowed, approval required (one stroop above the threshold) |
| 300 | 0 today | allowed, approval required |
| 500 | 0 today | allowed, approval required (equals the per-payout cap, which is allowed) |
| 600 | 0 today | denied: `amount exceeds the per-payout cap of 500 USDC` |
| 300 | 800 today | denied: `daily cap of 1000 USDC would be exceeded (already 800)` |
| 200 | 800 today | allowed (800 + 200 = 1000 equals the cap) |
| 100 | 4950 this month | denied: `monthly cap of 5000 USDC would be exceeded (already 4950)` |
| 50 | 4950 this month | allowed (4950 + 50 = 5000 equals the cap) |

Rejections for things other than money:

| Request | Reasons returned |
|---|---|
| unknown receiver `x` | `receiver x is not allowlisted` |
| anchor `evil.example` | `anchor evil.example is not allowlisted`, `receiver acme is not registered with anchor evil.example` |
| asset `EURC` for an anchor configured for USDC | `asset EURC is not allowlisted for a.example`, `no per-payout cap configured for EURC` |
| everything unknown (`z`, `z`, `ZZZ`) | `anchor z is not allowlisted`, `receiver z is not allowlisted`, `no per-payout cap configured for ZZZ` |
| amount `0` | `amount must be greater than zero` |

`evaluate` collects every reason it finds, except that an unparseable amount returns immediately with the parser's
message.

## 3. A day of payouts

The same policy, payouts submitted in order on one UTC day. The "spent before" column is what the audit log would
contain from earlier payouts that day.

| # | Payout | Spent before | Result |
|---|---|---|---|
| 1 | 150 | 0 | allowed |
| 2 | 300 | 150 | allowed, needs approval |
| 3 | 500 | 450 | allowed, needs approval |
| 4 | 100 | 950 | denied: `daily cap of 1000 USDC would be exceeded (already 950)` |
| 5 | 50 | 950 | allowed (total 1000) |
| 6 | 1 | 1000 | denied: `daily cap of 1000 USDC would be exceeded (already 1000)` |

The day total ends at exactly 1000. The window is the UTC calendar day (and UTC calendar month) containing "now"; at
00:00 UTC the daily total starts again from zero. A payout counts as soon as the server writes the
`payout_submitted` audit entry, which happens after the anchor transaction exists and before the Stellar payment is sent.
A refund later does not give the amount back.

## 4. Anchor limits are checked after the policy

Against the mock anchor (`min_amount: 1`, `max_amount: 1000`) with a policy whose caps are `perPayout 5000`,
`daily 1000`, `monthly 5000`, `approvalAbove 200`, `egress_prepare_payout` answered:

| Amount | Answer |
|---|---|
| 0.5 | denied: `amount is below the anchor minimum of 1` |
| 0.9999999 | denied: `amount is below the anchor minimum of 1` |
| 1 | allowed, no approval |
| 1000 | allowed, approval required |
| 1000.0000001 | denied by policy first: `daily cap of 1000 USDC would be exceeded (already 0)` |
| 5001 | denied: per-payout, daily and monthly reasons are all listed |

The policy runs first and costs no network call; only a policy-clean request reaches the anchor's `/info`.

## 5. What a plan looks like and when it expires

Preparing a 100 USDC payout to a receiver with `destinationAsset: iso4217:NGN` and `fundingMethod: SEPA` against the mock
anchor (quotes supported) produced this plan. The two timestamps are exactly 30 minutes apart, the default plan lifetime.

```json
{
  "id": "<uuid>",
  "createdAt": "2026-12-30T10:00:01.000Z",
  "expiresAt": "2026-12-30T10:30:01.000Z",
  "anchor": "<anchor-host>",
  "receiverId": "acme",
  "assetCode": "USDC",
  "assetIssuer": "GC5U6PQYV2DTTQI2PMFOVZROB2F4753GHYPV4DCV3CDMPM5YA3IUMPYD",
  "amount": "100",
  "destinationAsset": "iso4217:NGN",
  "fundingMethod": "SEPA",
  "indicativePrice": { "total_price": "1500", "price": "1500", "sell_amount": "100", "buy_amount": "15000" },
  "anchorLimits": { "min": 1, "max": 1000, "fee_fixed": 1 }
}
```

The `indicativePrice` values are the mock anchor's fixed answers and carry no economic meaning. With a plan lifetime of one
minute and the clock advanced 61 seconds, executing the plan failed with `plan <planId> expired; prepare a new one`.

## 6. Approval records

For a 300 USDC plan (above the 200 threshold), the first `egress_execute_payout` returned:

```json
{ "status": "approval_required", "approvalId": "<planId>", "how": "Run: egress-mcp approve <planId>" }
```

and `egress-mcp approvals` would list one tab-separated line: `<planId>`, `pending`,
`Pay 300 USDC to receiver acme via <anchor-host>`. The approval file stores the SHA-256 of the plan (64 hexadecimal
characters). `hashPlan` is deterministic: hashing the same object twice gives the same digest, and changing any field
(for example `amount`) gives a different one. After `approve`, the second `egress_execute_payout` returned
`status: submitted`. Deciding the same request again failed with `approval <planId> is already approved`.

## 7. The audit trail of two payouts

Preparing and executing a 100 and a 300 USDC payout wrote these entry types, in this order (timestamps and ids omitted):

```
payout_prepared  (allowed: true)        -- 100
payout_created   (transactionId tx-1)
payout_submitted (amount 100)
payout_paid      (Stellar hash)
payout_prepared  (allowed: true)        -- 300
approval_requested
approval_granted
payout_created   (transactionId tx-2)
payout_submitted (amount 300)
payout_paid
payout_status_checked (pending_receiver)
```

`audit.spent("USDC")` then returned `daily: 400`, `monthly: 400`. Asked for the month after, it returned zero for
both. Every `payout_prepared` entry records the policy verdict only: a request denied later by an anchor limit (for
example 0.5 below the minimum) is logged with `allowed: true` because the policy had allowed it.

## 8. Memo conversion

`memoFor` turned anchor memo values into Stellar memos like this:

| Anchor says | Stellar memo |
|---|---|
| type `text`, value `abc` | text memo `abc` |
| type `id`, value `12345` | id memo `12345` |
| type `hash`, value base64 of 32 bytes of `0x01` | hash memo `0101...01` (64 hex characters) |
| no memo | `AddressError`: `Anchor did not return a memo; refusing to pay` |

## 9. Fees, quotes and conversion in your own numbers

Egress does not compute these, but you can sanity-check an anchor's answers yourself. SEP-31 transactions report
`amount_in`, `amount_fee` and `amount_out` (these fields are in the SDK's `Sep31Transaction` type). As an illustration
of the arithmetic only, under the SEP-31 definition where the fee is deducted from the amount sent and no currency
conversion happens: a payout of 100 with a fixed fee of 1 and no percentage fee would show `amount_fee` 1 and
`amount_out` 99. This illustration is not output from the mock anchor, which does not report fees on transactions. Check
`amount_out` against your invoice before you rely on it. For firm quotes, SEP-38 defines `price` and `total_price` and the quote's `expires_at`; read the
anchor's `/info` and the specification before building arithmetic on them.
