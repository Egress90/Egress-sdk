# Concepts and worked numbers

## The roles

| Role | In Egress |
|---|---|
| Sending client | The business that owns the money |
| Sending anchor | Not needed: the business sends from its own Stellar account |
| Receiving anchor | The anchor that receives the Stellar asset and delivers fiat (`testanchor.stellar.org` for testing) |
| Receiving client | The supplier or contractor, registered with the anchor through SEP-12 |

## The eight steps

1. **Discover** (SEP-1): read `https://<anchor>/.well-known/stellar.toml` for `DIRECT_PAYMENT_SERVER`, `KYC_SERVER`, `ANCHOR_QUOTE_SERVER`, `WEB_AUTH_ENDPOINT` and `SIGNING_KEY`.
2. **Authenticate** (SEP-10): request a challenge, check it is signed by the anchor's `SIGNING_KEY`, sign it, receive a JWT.
3. **Info** (SEP-31 `GET /info`): supported assets, minimum and maximum, fees, funding methods.
4. **Customers** (SEP-12 `PUT /customer`): register sender and receiver records and keep the returned ids.
5. **Quote** (SEP-38 `POST /quote`): lock a rate when paying in another currency.
6. **Create** (SEP-31 `POST /transactions`): returns the transaction id, the anchor's `stellar_account_id` and a memo.
7. **Pay**: a Stellar payment of the exact amount to that account with that memo.
8. **Track** (`GET /transactions/:id`): until `completed`, `refunded`, `expired` or `error`.

## Worked numbers: fees

The anchor's `/info` says USDC has `fee_fixed: 1`, `fee_percent: 0.5`, `min_amount: 1`, `max_amount: 1000`.
You send `amount = 100`.

- Percentage fee: 100 × 0.5% = 0.5
- Total fee: 1 + 0.5 = 1.5
- Delivered at 1-for-1: 100 − 1.5 = **98.5** (in the receiver's currency units when the anchor converts 1:1)

An amount of 0.5 is below `min_amount`, and 1001 is above `max_amount`: the MCP server's `egress_prepare_payout`
refuses both before anything is created.

## Worked numbers: a firm quote

The anchor supports SEP-38 and the receiver is paid in NGN. The numbers are illustrative.

- You want the receiver to get `buy_amount = 150000` NGN.
- The anchor's `POST /quote` answers `total_price = 0.00065` (USDC per NGN, fees included).
- `sell_amount = 150000 × 0.00065 = 97.5` USDC.

`total_price` is units of the sell asset per one unit of the buy asset, so `sell_amount = buy_amount × total_price`.
You then create the transaction with `quote_id` and pay exactly 97.5 USDC. The quote has an `expires_at`; if it passes,
request a new one.

## Worked numbers: policy caps (MCP server)

Policy: `perPayout 500`, `daily 1000`, `monthly 5000`, `approvalAbove 200`, all in USDC.

| Payout | Already sent today | Result |
|---|---|---|
| 150 | 0 | allowed |
| 300 | 0 | allowed, waits for human approval (300 > 200) |
| 600 | 0 | denied: above the 500 per-payout cap |
| 300 | 800 | denied: 800 + 300 = 1100 exceeds the 1000 daily cap |

Amounts are counted in exact 7-decimal arithmetic, not floating point. A payout counts against the caps as soon as
it is submitted, even if the anchor refunds it later.

## Why the memo matters

The anchor identifies your payment by the memo. A payment without the memo, or with a different amount, cannot be
matched. The SDK refuses to pay when the anchor returned no memo, and pays the exact `amount` you created the
transaction with.

## Addresses

`stellar_account_id` can be `G...` (account), `M...` (muxed account), `C...` (contract) or, from Protocol 30,
`W...` (muxed contract, CAP-0084). The SDK validates it with the strkey parser. Today it pays `G...` and `M...`,
and fails clearly on `C...` and `W...` instead of sending without the mux id.
