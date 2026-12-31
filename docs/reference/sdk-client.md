# SDK reference: EgressClient

`EgressClient` is the high-level entry point of `@egress90/sdk`. It performs discovery and SEP-10 authentication lazily and
reuses the results. Lower-level functions are in [Functions](sdk-functions.md); every type is in [Types](sdk-types.md);
errors are in [Errors and statuses](errors.md).

```ts
import { EgressClient, keypairSigner } from "@egress90/sdk";
```

All exports come from the package root. The package is ESM only (`"type": "module"`, a single `exports["."]` entry with
`import` and `types`), so it must be imported with `import`, not `require`.

## Constructor

```ts
new EgressClient(options: EgressClientOptions)
```

| Option | Type | Required | Default | Constraints and meaning |
|---|---|---|---|---|
| `domain` | `string` | yes | | The receiving anchor's home domain, for example `testanchor.stellar.org`. Used to build `https://<domain>/.well-known/stellar.toml` and sent as `home_domain` in SEP-10. With a local anchor it is `host:port` and the `Host` the challenge is checked against includes the port |
| `signer` | `Signer` | yes | | Signs the SEP-10 challenge and the Stellar payment. Its `publicKey()` is the account that authenticates and pays, and must be a `G...` account |
| `networkPassphrase` | `string` | yes | | Passphrase of the network, for example `Networks.TESTNET` from `@stellar/stellar-sdk`. Checked against the SEP-10 challenge and used to sign the payment |
| `horizonUrl` | `string` | yes | | Horizon endpoint used to load the sender account and submit the payment. A URL starting with `http:` is allowed (for local networks) |
| `fetch` | `typeof fetch` | no | global `fetch` | Inject your own `fetch` for tests, proxies or instrumentation. Used for every anchor call (not for Horizon) |
| `scheme` | `"https" \| "http"` | no | `"https"` | Scheme used **for the `stellar.toml` request only**. Use `"http"` only for local test anchors. Endpoints found in `stellar.toml` are used as written |

The constructor does no I/O and validates nothing. The `options` object is exposed as the read-only property
`client.options`.

Example:

```ts
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { EgressClient, keypairSigner } from "@egress90/sdk";

const egress = new EgressClient({
  domain: "testanchor.stellar.org",
  signer: keypairSigner(Keypair.fromSecret(process.env.EGRESS_SENDER_SECRET!)),
  networkPassphrase: Networks.TESTNET,
  horizonUrl: "https://horizon-testnet.stellar.org",
});
```

## Caching and lifetime

- `anchorInfo()` fetches `stellar.toml` once and caches it for the life of the object.
- `jwt()` authenticates once and caches the token. The SDK does not decode the token, does not know when it expires and
  does not refresh it. If the anchor answers `401`, you get an `AnchorHttpError`; create a new client to authenticate
  again.
- Calls are not de-duplicated: two concurrent first calls may authenticate twice.
- Requests have no timeout and no retry (`fetch` defaults apply).

## Methods

### `anchorInfo(): Promise<AnchorInfo>`

SEP-1 discovery. Returns the parsed `stellar.toml` fields (see [Types](sdk-types.md#anchorinfo)). Throws whatever
`fetch` throws on network failure (typically a `TypeError: fetch failed`) or an `AnchorHttpError` for a non-2xx answer, or
a `DiscoveryError` if the response is not text.

### `jwt(): Promise<string>`

Runs SEP-10 if no token is cached. Requires `WEB_AUTH_ENDPOINT` and `SIGNING_KEY` in `stellar.toml` (`DiscoveryError`
otherwise). Throws `AuthError` when the challenge is invalid (see [Errors](errors.md)). Returns the JWT string.

### `info(): Promise<Sep31Info>`

SEP-31 `GET /info`. Requires `DIRECT_PAYMENT_SERVER`. Example result from the repository's mock anchor:

```json
{"receive":{"USDC":{"enabled":true,"min_amount":1,"max_amount":1000,"fee_fixed":1}}}
```

### `quote(req: QuoteRequest): Promise<Quote>`

SEP-38 `POST /quote`, a firm quote. Requires `ANCHOR_QUOTE_SERVER`. Needs the JWT.

### `price(req: QuoteRequest)`

SEP-38 `GET /price`, an indicative price. Returns `{ total_price, price, sell_amount, buy_amount }` as strings. Requires
`ANCHOR_QUOTE_SERVER`.

### `customer(q?: { id?: string; type?: string; transaction_id?: string }): Promise<CustomerStatus>`

SEP-12 `GET /customer`. With no argument it asks about the authenticated account. Pass `id` for a receiver you registered,
`type` to ask which fields a customer type needs (for example the `customerType` from a `CustomerInfoNeededError`).
Requires `KYC_SERVER` (or `TRANSFER_SERVER`).

### `putCustomer(fields: Record<string, string | number>): Promise<{ id: string }>`

SEP-12 `PUT /customer`. Sends each entry as a `multipart/form-data` field (values converted with `String`). Use SEP-9
field names (`first_name`, `email_address`, ...). To update an existing record include its `id` in `fields`. The SDK sends
only what you pass; it never fills in values. Returns the anchor's customer id.

### `createTransaction(req: CreateTransactionRequest): Promise<CreateTransactionResponse>`

SEP-31 `POST /transactions`. Required: `amount` and `asset_code`. Typically also `receiver_id` and, if the anchor requires
it, `sender_id`; add `quote_id`, `funding_method`, `destination_asset`, `refund_memo`, `refund_memo_type`, `fields` and
`lang` as needed. Returns `{ id, stellar_account_id, stellar_memo_type?, stellar_memo? }`. Throws
`CustomerInfoNeededError` or `TransactionInfoNeededError` when the anchor answers HTTP 400 with those error codes, and
`AnchorHttpError` for any other non-2xx.

### `transaction(id: string): Promise<Sep31Transaction>`

SEP-31 `GET /transactions/:id` (the id is URL-encoded). Returns the transaction object.

### `payTransaction(created, asset, amount, opts?): Promise<{ hash: string; xdr: string }>`

Pays a created transaction on Stellar.

| Parameter | Type | Meaning |
|---|---|---|
| `created` | `{ id } & Partial<CreateTransactionResponse>` | What `createTransaction` returned. If `stellar_account_id` or `stellar_memo` is missing, the client polls `GET /transactions/:id` until both are present |
| `asset` | `{ code: string; issuer?: string }` | The Stellar asset to send. With no `issuer` the **native asset (XLM)** is sent, whatever `code` says |
| `amount` | `string` | Exact amount, a decimal string with at most 7 places. It is not compared with the anchor's `amount_in`; pass the amount you created the transaction with |
| `opts.dryRun` | `boolean` | Build and sign but do not submit. `hash` is the hash the transaction would have |
| `opts.instructionTimeoutMs` | `number` | How long to wait for payment instructions. Default `120000` |
| `opts.intervalMs` | `number` | Poll interval while waiting. Default `3000` |

Waiting ends with `EgressError` code `TX_NOT_PAYABLE` if the anchor reports `error` or `expired`, or code `TIMEOUT` when
the deadline passes. The payment itself: base fee (100 stroops), 300-second time bound, one `payment` operation, the
anchor's memo, signed by your `Signer`. Returns the hash and the signed envelope XDR. Horizon submission errors are
thrown as the Stellar SDK raises them (they are not wrapped). Throws `AddressError` for a missing memo, an invalid
destination, a `W...` destination or a `C...` destination.

### `waitForStatus(id, opts?): Promise<Sep31Transaction>`

Polls until the transaction is terminal, needs information, or the timeout passes.

| Option | Type | Default | Meaning |
|---|---|---|---|
| `intervalMs` | `number` | `3000` | Pause between polls |
| `timeoutMs` | `number` | `600000` (ten minutes) | After this the last transaction object is returned; no error is thrown |
| `onUpdate` | `(tx) => void` | none | Called on the first poll and whenever the status changes |

Returns on `completed`, `refunded`, `expired`, `error`, `pending_customer_info_update` and
`pending_transaction_info_update`. Check `tx.status` on the result; a `pending_*` status other than the two above means
the timeout was reached.

## A complete example

```ts
const info = await egress.info();                                   // limits, fees
const receiver = await egress.putCustomer({ first_name: "Ada", last_name: "Lovelace", email_address: "ada@example.com" });
const created = await egress.createTransaction({ amount: "100", asset_code: "USDC", receiver_id: receiver.id });
await egress.payTransaction(created, { code: "USDC", issuer: "G..." }, "100");
const final = await egress.waitForStatus(created.id, { onUpdate: (t) => console.log(t.status) });
```

## Errors thrown by the client

| Situation | Error |
|---|---|
| A key missing from `stellar.toml` that a call needs | `DiscoveryError` |
| Challenge invalid, wrong account, passphrase mismatch, no token | `AuthError` |
| Non-2xx answer | `AnchorHttpError`, `CustomerInfoNeededError`, `TransactionInfoNeededError` |
| Bearer token would go over plain HTTP to a non-loopback host | `EgressError` code `INSECURE_URL` |
| Payment destination or memo problem | `AddressError` |
| Anchor ended the transaction before payment, or instructions never arrived | `EgressError` codes `TX_NOT_PAYABLE`, `TIMEOUT` |
| Network failure | the runtime's `TypeError` from `fetch`, not wrapped |
