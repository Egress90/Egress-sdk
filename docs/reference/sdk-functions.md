# SDK reference: functions

Every function and constant exported by `@egress90/sdk`, grouped by source file. `EgressClient` is in
[its own page](sdk-client.md), types are in [Types](sdk-types.md), errors in [Errors and statuses](errors.md).

Functions that talk to an anchor take a small context object (`server`, `kycServer` or `quoteServer`, plus `jwt` and an
optional `fetch`) instead of an `EgressClient`, so you can use them with your own token handling.

## Discovery: `toml.ts`

### `discover(domain, opts?)`

```ts
discover(domain: string, opts?: { fetch?: FetchLike; scheme?: "https" | "http" }): Promise<AnchorInfo>
```

Fetches `<scheme>://<domain>/.well-known/stellar.toml` (default scheme `https`) and returns `toAnchorInfo(domain, parseStellarToml(text))`.
Throws `DiscoveryError` if the body is not text, `AnchorHttpError` for non-2xx.

### `parseStellarToml(text)`

```ts
parseStellarToml(text: string): Record<string, unknown>
```

A deliberately small TOML reader. What it handles, shown on a real input:

```toml
NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
WEB_AUTH_ENDPOINT="https://anchor.example/auth"   # trailing comment
TRANSFER_SERVER='https://anchor.example/sep6'
ACCOUNTS=["GAAA","GBBB"]
[DOCUMENTATION]
ORG_NAME="Example"
[[CURRENCIES]]
code="USDC"
issuer="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
[[CURRENCIES]]
code="XLM"
```

gives `NETWORK_PASSPHRASE`, `WEB_AUTH_ENDPOINT` and `TRANSFER_SERVER` as strings, `ACCOUNTS` as `["GAAA","GBBB"]`,
`DOCUMENTATION` as `{ ORG_NAME: "Example" }` and `CURRENCIES` as an array of two objects.

Rules, taken from the code:

- Comments start at a `#` at the start of a line or after whitespace. A `#` inside a value without preceding whitespace,
  for example `URL="https://x.example/a#frag"`, is kept.
- Values may be double-quoted, single-quoted or bare. `true` and `false` become booleans. Every other bare value,
  including numbers, stays a **string** (`NUM=42` gives `"42"`).
- Single-line arrays of quoted strings become `string[]`.
- `[[NAME]]` appends a new object to the array `NAME`; `[NAME]` creates (or replaces) an object. Dotted names are kept
  flat as the key, not nested.
- Not supported: multi-line arrays (`ACCOUNTS=[` followed by lines parses as an empty array), inline tables
  (`INLINE = { a = 1 }` is kept as the raw string), triple-quoted strings, escape sequences, quoted keys, dates.

### `toAnchorInfo(domain, raw)`

Maps the parsed object to `AnchorInfo`. `kycServer` is `KYC_SERVER`, or `TRANSFER_SERVER` when `KYC_SERVER` is absent.
Empty or non-string values become `undefined`. `currencies` keeps entries that have a `code`, with `issuer` and `contract`
when present. The full parsed object stays in `raw`.

### `requireField(info, key)`

```ts
requireField<K extends keyof AnchorInfo>(info: AnchorInfo, key: K): NonNullable<AnchorInfo[K]>
```

Returns `info[key]` or throws `DiscoveryError("stellar.toml of <domain> has no <key>")`. Note the key in the message is the
`AnchorInfo` property name (for example `signingKey`), not the TOML key.

## Authentication: `auth.ts`

### `authenticate(opts)`

```ts
authenticate(opts: AuthOptions): Promise<string>   // the JWT
```

| Option | Type | Meaning |
|---|---|---|
| `webAuthEndpoint` | `string` | `WEB_AUTH_ENDPOINT` |
| `serverSigningKey` | `string` | The anchor's `SIGNING_KEY`; the challenge must be signed by it |
| `homeDomain` | `string` | Sent as `home_domain` and checked inside the challenge |
| `networkPassphrase` | `string` | Network of the challenge |
| `signer` | `Signer` | Signs the challenge for the account being authenticated |
| `fetch` | `FetchLike` | optional |

Sequence: `GET endpoint?account=<publicKey>&home_domain=<homeDomain>`; reject a differing `network_passphrase` if the
response has one (`AuthError: Anchor challenge uses a different network passphrase`); verify with
`WebAuth.readChallengeTx(challenge, serverSigningKey, networkPassphrase, homeDomain, <endpoint host>)`
(`AuthError: Invalid SEP-10 challenge: <reason>`); reject a challenge for a different account
(`AuthError: SEP-10 challenge was issued for a different account`); sign; `POST {transaction}`; return `token`
(`AuthError: Anchor returned no token` if absent). Real reason strings include `The transaction source account is not
equal to the server's account` for a challenge signed by a different key.

## Customers: `kyc.ts`

### `getCustomer(ctx, q?)`

```ts
getCustomer(ctx: { kycServer: string; jwt: string; fetch?: FetchLike },
            q?: { id?: string; account?: string; memo?: string; type?: string }): Promise<CustomerStatus>
```

`GET <kycServer>/customer` with the query parameters you pass.

### `putCustomer(ctx, fields)`

```ts
putCustomer(ctx: { kycServer: string; jwt: string; fetch?: FetchLike },
            fields: Record<string, string | number>): Promise<{ id: string }>
```

`PUT <kycServer>/customer` as `multipart/form-data`; every value is converted with `String`. Binary fields (documents)
are not supported.

## Quotes: `quote.ts`

### `createQuote(ctx, req)` and `getPrice(ctx, q)`

```ts
createQuote(ctx: { quoteServer: string; jwt: string; fetch?: FetchLike }, req: QuoteRequest): Promise<Quote>
getPrice(ctx: { quoteServer: string; jwt?: string; fetch?: FetchLike }, q: QuoteRequest):
  Promise<{ total_price: string; price: string; sell_amount: string; buy_amount: string }>
```

`createQuote` is `POST <quoteServer>/quote` with a JSON body. `getPrice` is `GET <quoteServer>/price` with the fields as
query parameters (undefined fields are skipped). Exactly one of `sell_amount` and `buy_amount` should be set; the SDK does
not enforce it.

## SEP-31: `sep31.ts`

All take `ctx: { server: string; jwt: string; fetch?: FetchLike }` where `server` is `DIRECT_PAYMENT_SERVER`.

| Function | Request | Returns |
|---|---|---|
| `getInfo(ctx)` (`jwt` optional) | `GET /info` | `Sep31Info` |
| `createTransaction(ctx, body)` | `POST /transactions` (JSON) | `CreateTransactionResponse` |
| `getTransaction(ctx, id)` | `GET /transactions/<id>` | the `transaction` object inside the response |
| `updateTransaction(ctx, id, { transaction })` | `PATCH /transactions/<id>` with body `{ "fields": { "transaction": { ... } } }` | `void` |

Example captured from the mock anchor, `updateTransaction(ctx, "tx-1", { transaction: { receiver_routing_number: "123" } })`
sent the body `{"fields":{"transaction":{"receiver_routing_number":"123"}}}`.

## Payment: `pay.ts`

### `memoFor(tx)`

Builds a Stellar `Memo` from `{ stellar_memo, stellar_memo_type }`. Throws `AddressError("Anchor did not return a memo;
refusing to pay")` if either is missing. `text` and `id` are passed as given (an `id` memo must be a decimal integer
string); `hash` is read as base64 and converted to hex.

### `buildPayment(opts)`

```ts
buildPayment(opts: PayOptions): Promise<string>   // signed envelope XDR (base64)
```

`PayOptions`: `horizonUrl`, `networkPassphrase`, `signer`, `asset: { code; issuer? }`, `amount`, `tx: { stellar_account_id,
stellar_memo?, stellar_memo_type? }`, `dryRun?`.

Steps: `parseDestination(tx.stellar_account_id)`; reject `contract` kind (`AddressError: Contract (C...) destinations need a
SAC transfer, not supported yet`); load the signer's account from Horizon (allowing plain HTTP when the Horizon URL starts
with `http:`); native asset when `asset.issuer` is empty, otherwise `Asset(code, issuer)`; one `payment` operation; the
memo from `memoFor`; base fee 100 stroops; time bound 300 seconds; sign through `signer.signTransaction`. Verified with a
muxed (`M...`) destination: the operation's destination is the `M...` address and the amount is normalised to seven
places (`10.5` becomes `10.5000000`).

### `pay(opts)`

```ts
pay(opts: PayOptions): Promise<{ hash: string; xdr: string }>
```

`buildPayment`, then submits to Horizon unless `dryRun` is true. With `dryRun` the hash is computed locally and nothing is
submitted. Errors from Horizon propagate unchanged.

## Addresses: `address.ts`

### `parseDestination(address)`

```ts
parseDestination(address: string): { kind: "account" | "contract" | "muxed-account" | "muxed-contract"; address: string }
```

Checks, in order: a leading `W` throws `AddressError("Muxed contract (W...) destinations are not supported yet; refusing to
pay without the mux id")`; a valid Ed25519 public key gives `account`; a valid muxed account gives `muxed-account`; a valid
contract id gives `contract`; anything else throws `AddressError("Invalid Stellar destination address: <input>")`. The
`muxed-contract` kind is part of the type but is never returned today.

## Signing: `signer.ts`

| Function | Meaning |
|---|---|
| `keypairSigner(keypair)` | A `Signer` backed by a `Keypair` from `@stellar/stellar-sdk` |
| `signerFromSecret(secret)` | `keypairSigner(Keypair.fromSecret(secret))`; throws if the seed is invalid |

See [Types](sdk-types.md#signer) for the interface and the [integrator guide](../guides/sdk-integrators.md#6-writing-your-own-signer)
for a KMS-style implementation outline.

## Status: `status.ts`

| Export | Meaning |
|---|---|
| `TERMINAL` | `["completed", "refunded", "expired", "error"]` |
| `NEEDS_INFO` | `["pending_customer_info_update", "pending_transaction_info_update"]` |
| `isTerminal(status)` | `true` for the four terminal statuses |
| `waitForStatus(opts)` | `opts: { server, jwt, id, fetch?, intervalMs?, timeoutMs?, onUpdate? }`. Same behaviour as `EgressClient.waitForStatus` (defaults 3000 ms and ten minutes) |

## Utilities: `http.ts`

| Export | Meaning |
|---|---|
| `isLoopback(hostname)` | `true` for exactly `localhost`, `127.0.0.1` and `[::1]` |
| `redact(text)` | Replaces JWT-shaped strings (`eyJ...` three dot-separated parts) with `[redacted-jwt]` and secret-seed-shaped strings (`S` plus 55 base32 characters) with `[redacted-secret]` |
| `FetchLike` (type) | `typeof fetch` |

Observed: `redact("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln and S...")` returns
`Bearer [redacted-jwt] and [redacted-secret]`. `isLoopback` is `false` for `127.0.0.2` and every other name.

### Behaviour shared by every anchor call

Internal to the package (the helper is not exported), the same request logic serves all functions above:

- Sends `Accept: application/json`; `Authorization: Bearer <jwt>` when a token is given; `Content-Type: application/json`
  for JSON bodies; `multipart/form-data` for SEP-12 `PUT`.
- Refuses to send a token to a URL that is neither `https:` nor a loopback host (`EgressError`, code `INSECURE_URL`).
  Requests without a token (stellar.toml, SEP-10 challenge) are not subject to this check.
- Parses the response as JSON when possible and otherwise returns the text (this is how `stellar.toml` is returned).
- For a non-2xx answer throws: `CustomerInfoNeededError` (HTTP 400, body `error: "customer_info_needed"`),
  `TransactionInfoNeededError` (HTTP 400, body `error: "transaction_info_needed"`), otherwise `AnchorHttpError`. The error's
  `url` is the origin plus path with the query string removed; its `body` is the parsed response body.
