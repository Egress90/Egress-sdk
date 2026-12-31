# How it works

This page explains the SEP-31 sending flow, the roles in it, and which function of the SDK or step of the MCP server
implements each part. Terms are defined in the [Glossary](glossary.md); numbers are worked through in
[Worked numbers](worked-numbers.md).

## The roles

| SEP-31 role | Who it is in Egress | Notes |
|---|---|---|
| Sending client | The business that owns the money | Completes KYB with the receiving anchor through the anchor's own process. Authenticates with its Stellar account (SEP-10) |
| Sending anchor | Not used | In SEP-31 a sending anchor sits between the sender and the receiving anchor. Egress has the business pay from its own Stellar account |
| Receiving anchor | The anchor that delivers fiat | Publishes `stellar.toml`, runs SEP-10, SEP-12, SEP-38 and SEP-31 servers, receives the Stellar payment and pays out to the recipient |
| Receiving client | The supplier, contractor or employee | Registered with the receiving anchor through SEP-12 `PUT /customer`, using data from the business's records |

## The eight steps and the code behind them

| # | Step | Protocol call | SDK | MCP server |
|---|---|---|---|---|
| 1 | Discover the anchor | `GET https://<domain>/.well-known/stellar.toml` (SEP-1) | `discover`, `parseStellarToml`, `toAnchorInfo`, `requireField`; `EgressClient.anchorInfo()` | Done lazily by the per-anchor `EgressClient` |
| 2 | Authenticate | `GET` then `POST` the `WEB_AUTH_ENDPOINT` (SEP-10) | `authenticate`; `EgressClient.jwt()` | Same, once per anchor per server process |
| 3 | Read what the anchor accepts | `GET <DIRECT_PAYMENT_SERVER>/info` (SEP-31) | `getInfo`; `EgressClient.info()` | `egress_list_corridors`, and the first step of `egress_prepare_payout` |
| 4 | Register customers | `PUT <KYC_SERVER>/customer` (SEP-12) | `putCustomer`, `getCustomer` | `egress_execute_payout` registers the receiver (and sender) when no customer id is configured |
| 5 | Quote (optional) | `GET /price`, `POST /quote` (SEP-38) | `getPrice`, `createQuote` | `egress_get_quote`; `egress_execute_payout` requests a firm quote when the receiver has a `destinationAsset` and the anchor supports quotes |
| 6 | Create the transaction | `POST <DIRECT_PAYMENT_SERVER>/transactions` (SEP-31) | `createTransaction` | `egress_execute_payout` |
| 7 | Pay on Stellar | A payment operation to `stellar_account_id` with `stellar_memo` | `buildPayment`, `pay`; `EgressClient.payTransaction()` | `egress_execute_payout` |
| 8 | Track | `GET <DIRECT_PAYMENT_SERVER>/transactions/:id` | `getTransaction`, `waitForStatus` | `egress_payout_status` |

Two further SEP-31 calls exist in the SDK for completeness: `updateTransaction` (`PATCH /transactions/:id`, used to
answer `pending_transaction_info_update`) and `EgressClient.customer()` (`GET /customer`).

## Step by step

### 1. Discovery (SEP-1)

The anchor's home domain is the only thing you configure. The SDK fetches `https://<domain>/.well-known/stellar.toml`
and reads these keys: `DIRECT_PAYMENT_SERVER`, `ANCHOR_QUOTE_SERVER`, `KYC_SERVER` (falling back to
`TRANSFER_SERVER` when absent), `WEB_AUTH_ENDPOINT`, `WEB_AUTH_FOR_CONTRACTS_ENDPOINT`, `WEB_AUTH_CONTRACT_ID`,
`SIGNING_KEY`, `NETWORK_PASSPHRASE` and the `[[CURRENCIES]]` entries (`code`, `issuer`, `contract`). Everything else is
kept in `AnchorInfo.raw`. A missing key does not fail discovery; it fails the first step that needs it, with a
`DiscoveryError` naming the key (`requireField`).

### 2. Authentication (SEP-10)

The SDK asks the anchor for a challenge (`GET WEB_AUTH_ENDPOINT?account=<G...>&home_domain=<domain>`). The challenge is a
Stellar transaction that is never submitted. Before signing it, the SDK:

1. compares `network_passphrase` in the response, if present, with the one you configured;
2. calls the Stellar SDK's `WebAuth.readChallengeTx` with the anchor's `SIGNING_KEY`, your passphrase, the home domain
   and the host of the web auth endpoint. That function rejects challenges whose sequence number is not zero, whose
   source is not the anchor's signing key, whose first operation is not `manageData`, that have no finite time bounds
   or have expired, that lack the anchor's signature, or whose domain values do not match;
3. checks that the challenge was issued for *your* account.

Only then does the `Signer` sign it and the SDK `POST` it back to receive a JWT. `EgressClient` caches that JWT for the
lifetime of the client object. It does not read the token's expiry and does not refresh it.

### 3. Info (SEP-31 `/info`)

`GET /info` lists, per asset the anchor can receive, whether it is enabled, minimum and maximum amounts, fixed and
percentage fees, whether SEP-38 quotes are supported or required, funding methods, and which SEP-12 customer types and
transaction fields are needed. The MCP server compares your requested amount with the minimum and maximum and checks the
receiver's `fundingMethod` before it makes a plan.

### 4. Customers (SEP-12)

The receiver must exist at the anchor as a SEP-12 customer. `putCustomer` sends the fields you give it as
`multipart/form-data` (as SEP-12 requires) and returns the anchor's customer `id`. The SDK sends only the keys you pass
in, and never generates values. If the anchor needs more, it answers `customer_info_needed` and the SDK throws
`CustomerInfoNeededError` carrying the SEP-12 `type` the anchor named.

### 5. Quote (SEP-38)

When the receiver is paid in a currency other than the Stellar asset you send, the anchor may offer a quote. `getPrice`
returns an indicative price; `createQuote` returns a firm quote with an `id` and `expires_at`. You pass the id as
`quote_id` when creating the transaction. Egress forwards quote fields as the anchor returns them and does not yet
validate them (see [Limitations](../project/limitations.md)).

### 6. Create the transaction (SEP-31)

`POST /transactions` with the amount, asset, `receiver_id`, optionally `sender_id`, `quote_id`, `funding_method` and
`destination_asset`. The response contains the transaction `id`, the `stellar_account_id` to pay and a memo
(`stellar_memo` and `stellar_memo_type`). The anchor may answer `400` with `customer_info_needed` or
`transaction_info_needed`; these become `CustomerInfoNeededError` and `TransactionInfoNeededError`.

### 7. Pay on Stellar

The SDK validates `stellar_account_id` (`parseDestination`), builds one `payment` operation for the exact amount you pass
with the memo the anchor returned, uses the base fee of 100 stroops and a 300-second time bound, signs it through your
`Signer` and submits it to Horizon. It refuses to pay when the anchor returned no memo, when the destination is a
`W...` muxed contract address, and (today) when it is a `C...` contract address. Because a mistake here sends value to
the wrong place, the amount is a parameter of `payTransaction` rather than being re-derived from the anchor response,
and callers should pass the same amount they created the transaction with.

### 8. Track

`waitForStatus` polls `GET /transactions/:id`, calls your callback each time the status changes, and returns when the
status is terminal (`completed`, `refunded`, `expired`, `error`), when the anchor needs information from the sender
(`pending_customer_info_update`, `pending_transaction_info_update`), or when the timeout (default ten minutes) passes.
A timeout returns the last transaction object rather than throwing.

## How the MCP server wraps the flow

The server splits the flow into a safe half and a spending half.

```
 agent                    egress-mcp                              human
 -----                    ----------                              -----
 list_corridors  ------>  read policy + SEP-31 /info
 get_quote       ------>  SEP-38 price or quote (read-only)
 prepare_payout  ------>  policy check -> anchor limit check
                          -> writes plan file (30 min TTL)
                 <------  planId, reasons, requiresApproval
 execute_payout  ------>  re-check policy -> approval needed?
                          yes: writes approval request  --------> egress-mcp approve <planId>
                 <------  approval_required
 execute_payout  ------>  approved: PUT /customer, quote,
                          POST /transactions, audit "submitted",
                          Stellar payment, audit "paid"
                 <------  submitted + hashes
 payout_status   ------>  GET /transactions/:id
```

Nothing in the agent's tool arguments can change a cap, add a receiver or skip approval: the agent supplies an anchor
domain, a receiver id and an amount, and every other value comes from the policy file.

## SEP-31 statuses

| Status | Meaning (SEP-31) | What Egress does |
|---|---|---|
| `pending_sender` | Anchor waits for the sender's Stellar payment | `payTransaction` waits for payment instructions in this state if they were missing |
| `pending_stellar` | Anchor has seen the payment and is waiting for it to settle | `waitForStatus` keeps polling |
| `pending_customer_info_update` | Anchor needs more SEP-12 data | `waitForStatus` returns; a human supplies the fields |
| `pending_transaction_info_update` | Anchor needs more transaction fields | `waitForStatus` returns; send them with `updateTransaction` |
| `pending_receiver` | Anchor is delivering to the receiver | Keeps polling |
| `pending_external` | Waiting on an external system | Keeps polling |
| `completed` | Delivered | Terminal |
| `refunded` | Returned to the sender | Terminal |
| `expired` | The transaction timed out | Terminal |
| `error` | The anchor failed the transaction | Terminal |

## Addresses and memos

| Prefix | Type | `parseDestination` kind | Paid by `buildPayment` |
|---|---|---|---|
| `G...` | Ed25519 account | `account` | Yes |
| `M...` | Muxed account | `muxed-account` | Yes (the payment goes to the muxed address) |
| `C...` | Contract | `contract` | No: `AddressError`, a SAC transfer is not implemented |
| `W...` | Muxed contract (CAP-0084, Protocol 30) | rejected before parsing | No: `AddressError`, refusing to pay without the mux id |
| anything else | | | `AddressError` |

Memo types map as follows: `text` and `id` are passed through; `hash` is read as base64 and converted to the 32-byte hex
form Stellar expects.
