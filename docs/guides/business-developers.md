# Business developers: pay from your own code

Use the SDK when your own service pays invoices or payroll.

## Before you start

1. Complete KYB with the receiving anchor through its normal process. Egress does not do this for you.
2. Create a Stellar account for the business and fund it with the asset the anchor accepts (testnet: Friendbot for XLM, the anchor's test asset for the rest).
3. Keep the secret key in your secret store, not in the repository.

## Steps

```ts
const egress = new EgressClient({ domain, signer, networkPassphrase, horizonUrl });

const info = await egress.info();                          // check min, max, fees
const receiver = await egress.putCustomer(supplierFields); // values from your own records
const created = await egress.createTransaction({ amount: "100", asset_code: "USDC", receiver_id: receiver.id });
const paid = await egress.payTransaction(created, { code: "USDC", issuer }, "100");
const final = await egress.waitForStatus(created.id, { onUpdate: (t) => console.log(t.status) });
```

## When the anchor asks for more

- `createTransaction` throws `CustomerInfoNeededError` (HTTP 400 `customer_info_needed`): fetch the missing fields with `egress.customer({ type: err.customerType })`, add them with `putCustomer`, and retry.
- `waitForStatus` returns early with `pending_customer_info_update`: read `required_info_updates`, update the SEP-12 record, then poll again.
- `pending_transaction_info_update`: send the requested fields with `updateTransaction`.

## Dry runs

`payTransaction(..., { dryRun: true })` builds and signs the payment and returns its hash without submitting it.
