# SDK reference

All exports come from `@egress90/sdk`.

## EgressClient

`new EgressClient({ domain, signer, networkPassphrase, horizonUrl, fetch?, scheme? })`

| Method | Does |
|---|---|
| `anchorInfo()` | SEP-1 discovery (cached) |
| `jwt()` | SEP-10 authentication (cached) |
| `info()` | SEP-31 `GET /info` |
| `price(req)` / `quote(req)` | SEP-38 indicative price / firm quote |
| `customer(q)` / `putCustomer(fields)` | SEP-12 |
| `createTransaction(req)` | SEP-31 `POST /transactions` |
| `transaction(id)` | SEP-31 `GET /transactions/:id` |
| `payTransaction(created, asset, amount, opts?)` | Pay with the anchor's memo; waits for payment instructions if the anchor has not sent them |
| `waitForStatus(id, opts?)` | Poll until terminal or the anchor needs information |

## Functions

`discover`, `parseStellarToml`, `toAnchorInfo`, `requireField`, `authenticate`, `getInfo`, `createTransaction`,
`getTransaction`, `updateTransaction`, `getCustomer`, `putCustomer`, `createQuote`, `getPrice`, `buildPayment`, `pay`,
`memoFor`, `parseDestination`, `waitForStatus`, `isTerminal`, `keypairSigner`, `signerFromSecret`, `redact`, `isLoopback`.

## Signer

```ts
interface Signer {
  publicKey(): string;
  signTransaction(xdr: string, networkPassphrase: string): Promise<string>;
}
```

Implement it for a KMS or wallet. `keypairSigner(keypair)` and `signerFromSecret(secret)` cover local keys.
