# Guide for SDK integrators

For developers who call `@egress90/sdk` from their own service (accounts payable, payroll, a marketplace payout job). It
walks through a complete payout, then the cases that need handling in production code. Reference material is in
[EgressClient](../reference/sdk-client.md), [Functions](../reference/sdk-functions.md) and [Types](../reference/sdk-types.md).

Status: 0.1.0, not on npm yet, testnet and local networks only.

## 1. Install

```sh
git clone https://github.com/Egress90/Egress-sdk
cd Egress-sdk && npm ci && npm run build
```

Use it from another project with a file dependency, for example `"@egress90/sdk": "file:../Egress-sdk"` in your
`package.json` (this is how the MCP server consumes it). The package is ESM-only and needs Node.js 20 or later (see
[Compatibility](../project/compatibility.md) for the engine ranges of the dependencies).

## 2. What you need first

1. A receiving anchor that enables a SEP-31 asset and has accepted your business as a sending customer (KYB is done with
   the anchor, outside Egress). Note its home domain.
2. A funded Stellar account (testnet for now) holding the asset the anchor accepts, and its secret key in your secret store.
3. A Horizon URL for the network (`https://horizon-testnet.stellar.org` for the testnet).
4. Receiver data from your own records, in the SEP-9 fields the anchor asks for.

You can discover step 4's field names from the anchor: `client.info()` shows `sep12.receiver.types` and the required
transaction `fields`, and `client.customer({ type })` returns the fields for a SEP-12 type.

## 3. A complete payout

```ts
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { EgressClient, keypairSigner } from "@egress90/sdk";

const egress = new EgressClient({
  domain: "anchor.example.com",
  signer: keypairSigner(Keypair.fromSecret(process.env.EGRESS_SENDER_SECRET!)),
  networkPassphrase: Networks.TESTNET,
  horizonUrl: "https://horizon-testnet.stellar.org",
});

// 1. What does the anchor accept?
const info = await egress.info();
const asset = info.receive["USDC"];
if (!asset?.enabled) throw new Error("anchor does not accept USDC");
if (Number(amount) < (asset.min_amount ?? 0) || Number(amount) > (asset.max_amount ?? Infinity)) {
  throw new Error("amount outside the anchor's limits");
}

// 2. Register the receiver (values from YOUR records)
const receiver = await egress.putCustomer({ first_name: "Ada", last_name: "Lovelace", email_address: "ada@example.com" });

// 3. Create the anchor transaction
const created = await egress.createTransaction({ amount, asset_code: "USDC", receiver_id: receiver.id });
await saveToDatabase({ anchorTx: created.id, memo: created.stellar_memo });   // keep the id before paying

// 4. Pay on Stellar, exact amount, anchor's memo
const paid = await egress.payTransaction(created, { code: "USDC", issuer: ASSET_ISSUER }, amount);
await saveToDatabase({ anchorTx: created.id, stellarHash: paid.hash });

// 5. Track
const final = await egress.waitForStatus(created.id, { onUpdate: (t) => console.log(t.status) });
```

The same sequence against a local anchor produces (verbatim from a run):

```
SEP-31 info: {"receive":{"USDC":{"enabled":true,"min_amount":1,"max_amount":1000,"fee_fixed":1}}}
receiver: { id: 'cust-1' }
created: tx-1 memo: memo-tx-1
dry run payment hash: <64 hex characters>
status: pending_stellar
status: pending_receiver
status: completed
final: completed
```

Points that are easy to get wrong:

- **Pass `issuer`.** `payTransaction` sends the *native* asset when the `asset` argument has no `issuer`, whatever `code` is.
  Take the issuer from `egress.anchorInfo()` (`currencies`) or from your own configuration.
- **Pass a string amount** and the same value to `createTransaction` and `payTransaction`. The SDK does not compare them
  with the anchor's `amount_in`.
- **Persist the anchor transaction id before paying.** If your process dies between steps 3 and 4 the anchor has an open
  transaction; the id lets you resume with `payTransaction({ id }, asset, amount)` (the client fetches the memo and account
  from `GET /transactions/:id`). The SDK keeps no state.
- **Creating a transaction twice creates two anchor transactions.** Make your own job idempotent.
- **`payTransaction` is not retried for you.** A Horizon error is thrown as is. Before retrying, check whether the first
  attempt landed (for example by looking up the hash or the anchor status), or you may pay twice.

## 4. Handling "the anchor needs more"

### At creation: `CustomerInfoNeededError`

```ts
import { CustomerInfoNeededError, TransactionInfoNeededError } from "@egress90/sdk";

try {
  created = await egress.createTransaction(req);
} catch (err) {
  if (err instanceof CustomerInfoNeededError) {
    const needed = await egress.customer({ id: receiver.id, type: err.customerType });
    // needed.status is "NEEDS_INFO"; needed.fields lists each missing field with type and description
    throw new Error(`Receiver needs: ${Object.keys(needed.fields ?? {}).join(", ")}`);
  }
  if (err instanceof TransactionInfoNeededError) {
    // err.fields: what to send under fields.transaction on the next createTransaction call
  }
  throw err;
}
```

Never fill the fields with placeholder values to get past the check. Get the data from your records; if you do not have it,
the payout must wait for a human.

### During tracking: `pending_*_info_update`

`waitForStatus` returns instead of polling forever. Branch on the status:

```ts
const tx = await egress.waitForStatus(id);
if (tx.status === "pending_customer_info_update") {
  // tx.required_info_message and tx.required_info_updates describe the fields.
  await egress.putCustomer({ id: receiver.id, /* updated SEP-9 fields */ });
  // then call waitForStatus again
} else if (tx.status === "pending_transaction_info_update") {
  const ctx = { server: (await egress.anchorInfo()).directPaymentServer!, jwt: await egress.jwt() };
  await updateTransaction(ctx, id, { transaction: { /* requested fields */ } });
}
```

(`updateTransaction` is exported from the package; `EgressClient` has no wrapper for it.)

## 5. Polling and long-running payouts

`waitForStatus` defaults to a 3-second interval and a ten-minute timeout. A timeout is not an error: the last transaction
object is returned, so always check `tx.status` rather than assuming completion. For payouts that take hours or days, run
`waitForStatus` from a scheduled job with your own `timeoutMs`, or call `egress.transaction(id)` on a schedule and store the
status. SEP-31 callbacks are not implemented.

The SDK does not decode or refresh the JWT. Create a client per job (or per short batch). A long-lived client holds a stale
token and fails with `AnchorHttpError` status 401.

## 6. Writing your own signer

`Signer` is two methods. The SDK calls `signTransaction` for the SEP-10 challenge and for the payment, passing the envelope
as base64 XDR and the network passphrase, and expects the signed envelope back. A KMS or wallet integration signs the
transaction hash with the account's Ed25519 key. This pattern, with a local `Keypair` standing in for the remote call, was
run and verified to produce a valid signature:

```ts
import { TransactionBuilder } from "@stellar/stellar-sdk";
import type { Signer } from "@egress90/sdk";

const signer: Signer = {
  publicKey: () => ACCOUNT_G_ADDRESS,
  async signTransaction(xdr, passphrase) {
    const tx = TransactionBuilder.fromXDR(xdr, passphrase);
    const signature: Uint8Array = await kms.signEd25519(tx.hash());   // your backend
    tx.addSignature(ACCOUNT_G_ADDRESS, Buffer.from(signature).toString("base64"));
    return tx.toXDR();
  },
};
```

Only the signature step is backend specific. The SDK never sees a secret key when you use your own signer.

## 7. Testing your integration

Run your code against a local anchor so tests need no network. This repository's `test/anchor.ts` (`startMockAnchor`)
serves `stellar.toml`, SEP-10 (real challenge transactions), SEP-12, SEP-31 and a configurable status sequence; use it as a
model for your own fixture. Options of `startMockAnchor`: `destination` (the `stellar_account_id` it returns),
`statuses` (the sequence of statuses `GET /transactions/:id` returns), `customerInfoNeeded` (answer `POST /transactions`
with `customer_info_needed`). Point `EgressClient` at it with `domain: "127.0.0.1:<port>"` and `scheme: "http"`, and pass a
Horizon stand-in URL, or use `payTransaction(..., { dryRun: true })`.

You can also inject `fetch` (`EgressClientOptions.fetch`) to record or stub anchor traffic; it applies to anchor calls, not
to Horizon.

## 8. Operational checklist

- Create one `EgressClient` per job; do not share a token across hours.
- Log with `redact(String(err))`. Errors thrown by the SDK do not contain tokens in their messages; `AnchorHttpError.body`
  holds the anchor's response body, which you should not log blindly.
- Handle `fetch failed` (network) separately from `AnchorHttpError` (the anchor answered).
- Wrap `payTransaction` in your own retry policy only after checking whether the first attempt was submitted.
- Alert on any status that stays `pending_*` beyond what the anchor documents, and on `error`, `expired` and `refunded`.
- Keep amounts as strings end to end.

## Common mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Missing `issuer` in `payTransaction` | The payment is made in XLM, or Horizon rejects it for lack of balance | Pass the asset's issuer |
| `scheme: "http"` with a real anchor | `stellar.toml` is fetched over plain HTTP, so a network attacker can change the endpoints and signing key you trust | Leave `scheme` at its default (`https`) for real anchors |
| Treating the end of `waitForStatus` as success | Payout assumed done while `status` is still `pending_receiver` | Check `tx.status` |
| Reusing a client for hours | 401 from the anchor | Create a new client |
| Passing a `Number` amount that prints in exponent form | Anchor or Horizon rejects the value | Use a string such as `"0.0000001"` |
| Using the example against an anchor without SEP-31 assets | `has no SEP-31 asset enabled in /info` | Use an anchor that enables one |
