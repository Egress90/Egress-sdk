# SDK reference: types and constants

Every exported type of `@egress90/sdk`, copied from the source and annotated. Fields marked `?` are optional. The SDK
types describe what the code reads and sends; anchors may return extra fields, which the SDK passes through untouched
(they are present at runtime but not in the type).

## Signer

```ts
interface Signer {
  publicKey(): string;
  /** Sign a transaction envelope (base64 XDR) and return the signed envelope. */
  signTransaction(xdr: string, networkPassphrase: string): Promise<string>;
}
```

`publicKey()` must return the `G...` address of the account that authenticates with the anchor and pays. The SDK calls
`signTransaction` twice per payout: once for the SEP-10 challenge and once for the payment. See the
[integrator guide](../guides/sdk-integrators.md#6-writing-your-own-signer).

## AnchorInfo

```ts
interface AnchorInfo {
  domain: string;
  directPaymentServer?: string;       // DIRECT_PAYMENT_SERVER (SEP-31)
  anchorQuoteServer?: string;         // ANCHOR_QUOTE_SERVER (SEP-38)
  kycServer?: string;                 // KYC_SERVER, else TRANSFER_SERVER (SEP-12)
  webAuthEndpoint?: string;           // WEB_AUTH_ENDPOINT (SEP-10)
  webAuthContractEndpoint?: string;   // WEB_AUTH_FOR_CONTRACTS_ENDPOINT (SEP-45, read but not used yet)
  webAuthContractId?: string;         // WEB_AUTH_CONTRACT_ID (SEP-45, read but not used yet)
  signingKey?: string;                // SIGNING_KEY
  networkPassphrase?: string;         // NETWORK_PASSPHRASE (read but not used: you configure the passphrase)
  currencies: { code: string; issuer?: string; contract?: string }[];
  raw: Record<string, unknown>;       // the whole parsed stellar.toml
}
```

## Sep31Info and Sep31AssetInfo

```ts
interface Sep31Info { receive: Record<string, Sep31AssetInfo> }   // keyed by asset code

interface Sep31AssetInfo {
  enabled: boolean;
  quotes_supported?: boolean;
  quotes_required?: boolean;
  funding_methods?: string[];
  sep12?: { sender?: { types?: Record<string, { description?: string }> };
            receiver?: { types?: Record<string, { description?: string }> } };
  fee_fixed?: number;
  fee_percent?: number;
  min_amount?: number;
  max_amount?: number;
  sender_sep12_type?: string;
  receiver_sep12_type?: string;
  fields?: { transaction?: Record<string, { description?: string; optional?: boolean; choices?: string[] }> };
}
```

`min_amount`, `max_amount`, `fee_fixed` and `fee_percent` are JSON numbers in this type, as the SEP-31 `/info` response
defines them. The MCP server compares the amount with the minimum and maximum using JavaScript numbers.

## CreateTransactionRequest and CreateTransactionResponse

```ts
interface CreateTransactionRequest {
  amount: string | number;
  asset_code: string;
  asset_issuer?: string;
  destination_asset?: string;           // SEP-38 asset identification, e.g. "iso4217:NGN"
  quote_id?: string;
  funding_method?: string;
  refund_memo?: string;
  refund_memo_type?: "text" | "hash" | "id";
  sender_id?: string;                   // SEP-12 customer id of the sender
  receiver_id?: string;                 // SEP-12 customer id of the receiver
  fields?: { transaction?: Record<string, string> };
  lang?: string;
}

interface CreateTransactionResponse {
  id: string;
  stellar_account_id: string;           // where to pay
  stellar_memo_type?: "text" | "hash" | "id";
  stellar_memo?: string;
}
```

Prefer a string `amount` ("10.5") so no float formatting is involved.

## Sep31Status and Sep31Transaction

```ts
type Sep31Status =
  | "pending_sender" | "pending_stellar" | "pending_customer_info_update" | "pending_transaction_info_update"
  | "pending_receiver" | "pending_external" | "completed" | "refunded" | "expired" | "error";

interface Sep31Transaction {
  id: string;
  status: Sep31Status;
  status_eta?: number;
  status_message?: string;
  amount_in?: string;  amount_out?: string;  amount_fee?: string;
  amount_in_asset?: string;  amount_out_asset?: string;
  quote_id?: string;
  stellar_account_id?: string;
  stellar_memo_type?: "text" | "hash" | "id";
  stellar_memo?: string;
  stellar_transaction_id?: string;
  external_transaction_id?: string;
  required_info_message?: string;
  required_info_updates?: { transaction?: Record<string, { description?: string; optional?: boolean }> };
  refunds?: unknown;
}
```

## Quote and QuoteRequest

```ts
interface QuoteRequest {
  sell_asset: string;                   // SEP-38 format, e.g. "stellar:USDC:G..."
  buy_asset: string;                    // e.g. "iso4217:NGN"
  sell_amount?: string;                 // set exactly one of sell_amount / buy_amount
  buy_amount?: string;
  context: "sep31" | "sep6" | "sep24";  // use "sep31" for Egress
  sell_delivery_method?: string;
  buy_delivery_method?: string;
  country_code?: string;
}

interface Quote {
  id: string; expires_at: string; total_price: string; price: string;
  sell_asset: string; sell_amount: string; buy_asset: string; buy_amount: string;
}
```

## CustomerStatus

```ts
interface CustomerStatus {
  id?: string;
  status: "ACCEPTED" | "PROCESSING" | "NEEDS_INFO" | "REJECTED";
  fields?: Record<string, { type: string; description?: string; optional?: boolean; choices?: string[] }>;
  message?: string;
}
```

When `status` is `NEEDS_INFO`, `fields` lists what the anchor still wants for that customer.

## Payment types

```ts
interface PayOptions {
  horizonUrl: string;
  networkPassphrase: string;
  signer: Signer;
  asset: { code: string; issuer?: string };
  amount: string;                       // exact amount, decimal string
  tx: Pick<CreateTransactionResponse, "stellar_account_id" | "stellar_memo" | "stellar_memo_type">;
  dryRun?: boolean;
}

interface ParsedDestination {
  kind: "account" | "contract" | "muxed-account" | "muxed-contract";
  address: string;
}
```

## Polling types

```ts
interface PollOptions {
  server: string; jwt: string; id: string; fetch?: FetchLike;
  intervalMs?: number;       // default 3000
  timeoutMs?: number;        // default 600000
  onUpdate?: (tx: Sep31Transaction) => void;
}
```

## Client types

```ts
interface EgressClientOptions {
  domain: string; signer: Signer; networkPassphrase: string; horizonUrl: string;
  fetch?: FetchLike; scheme?: "https" | "http";
}
interface AuthOptions {
  webAuthEndpoint: string; serverSigningKey: string; homeDomain: string;
  networkPassphrase: string; signer: Signer; fetch?: FetchLike;
}
type FetchLike = typeof fetch;
```

## Constants

| Name | Value |
|---|---|
| `TERMINAL` | `["completed", "refunded", "expired", "error"]` |
| `NEEDS_INFO` | `["pending_customer_info_update", "pending_transaction_info_update"]` |

## Error classes

The error classes (`EgressError`, `AnchorHttpError`, `DiscoveryError`, `AuthError`, `AddressError`,
`CustomerInfoNeededError`, `TransactionInfoNeededError`) are documented with their properties in
[Errors and statuses](errors.md).
