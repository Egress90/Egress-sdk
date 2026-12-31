# Egress SDK

[![CI](https://github.com/Egress90/Egress-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/Egress90/Egress-sdk/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

TypeScript client for the SEP-31 sending flow on Stellar: pay out fiat through a receiving anchor.

## Why it matters for Stellar

Agent payment tooling on Stellar (x402, MPP) moves USDC between on-chain parties. Businesses also
need to pay suppliers, contractors and invoices in local currency. Stellar's anchor network does this
with [SEP-31](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0031.md): a sending
business pays a receiving anchor on Stellar, and the anchor delivers fiat to a bank or mobile money account.
The flow spans SEP-1, SEP-10, SEP-12, SEP-38 and SEP-31, and each step has details that are easy to get
wrong. Egress packages the flow as one typed client.

The business is the sending customer. It completes KYB with the anchor through the anchor's normal process.
Egress never creates identity data and never bypasses anchor compliance: receiver data comes from the
business's own records.

The companion [Egress MCP server](https://github.com/Egress90/Egress-mcp) exposes this SDK to AI agents
behind spending policies and human approval.

## Install

The package is not on npm yet. Clone and build it:

```sh
git clone https://github.com/Egress90/Egress-sdk
cd Egress-sdk
npm ci
npm run build
```

Requires Node.js 20 or later as declared in `package.json`; the dependencies (`@stellar/stellar-sdk` 17.5, `vitest` 5.1) declare Node.js 22.12 or later, which is the version the documentation was verified on (see [compatibility](docs/project/compatibility.md)).

## Quick start

```ts
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { EgressClient, keypairSigner } from "@egress90/sdk";

const signer = keypairSigner(Keypair.fromSecret(process.env.EGRESS_SENDER_SECRET!));
const egress = new EgressClient({
  domain: "testanchor.stellar.org",
  signer,
  networkPassphrase: Networks.TESTNET,
  horizonUrl: "https://horizon-testnet.stellar.org",
});

const info = await egress.info();                       // SEP-31 /info (assets, fees, limits)
const receiver = await egress.putCustomer({ /* SEP-9 fields from your records */ });
const created = await egress.createTransaction({
  amount: "10", asset_code: "USDC", receiver_id: receiver.id,
});
await egress.payTransaction(created, { code: "USDC", issuer: "G..." }, "10");  // exact amount + memo
const done = await egress.waitForStatus(created.id);   // stops on terminal or "needs info" statuses
```

`examples/pay-invoice.ts` is the same flow as a script: `npm run example` (see the file for the env vars).

## What is implemented

| Step | SEP | Function |
|---|---|---|
| Discovery | SEP-1 | `discover`, `parseStellarToml`, `requireField` |
| Authentication for `G` accounts | SEP-10 | `authenticate` (verifies the challenge against the anchor's signing key) |
| Info, create, get, update | SEP-31 | `getInfo`, `createTransaction`, `getTransaction`, `updateTransaction` |
| Customers | SEP-12 | `getCustomer`, `putCustomer` |
| Quotes | SEP-38 | `createQuote` (firm), `getPrice` (indicative) |
| Payment with memo | Stellar | `buildPayment`, `pay` (classic payment to `G...` and `M...`) |
| Status | SEP-31 | `waitForStatus` (polling) |
| Safety | | strkey validation, `W...` refusal, HTTPS-only tokens, secret and JWT redaction |
| High-level client | | `EgressClient` ties the steps together |

Typed errors: `AnchorHttpError`, `CustomerInfoNeededError`, `TransactionInfoNeededError`, `AuthError`,
`AddressError`, `DiscoveryError`. All extend `EgressError`.

## Configuration

| Name | Where | Purpose |
|---|---|---|
| `EGRESS_SENDER_SECRET` | env (example only) | Testnet secret key of the sending business account |
| `EGRESS_ANCHOR_DOMAIN` | env (example only) | Receiving anchor home domain |
| `HORIZON_URL` | env (example only) | Horizon endpoint |
| `EGRESS_TESTNET=1` | env | Enables `npm run test:testnet` |

The library itself reads no environment variables: pass options to `EgressClient`.
See `.env.example` (names only).

## Compatibility

Node.js 20 and 22 in the CI matrix; verified locally on Node.js 24.15 (see [compatibility](docs/project/compatibility.md)). `@stellar/stellar-sdk` 17.5. Testnet and local networks.

## Testing

```sh
npm run typecheck && npm run lint && npm test && npm run build
```

The suite runs the full flow (discovery, SEP-10 with real challenge transactions, SEP-12, SEP-31, payment
build/sign/submit, status polling) against local mock anchor and Horizon servers. `npm run test:testnet`
(with `EGRESS_TESTNET=1`) runs a read-only check against SDF's reference anchor `testanchor.stellar.org`.

## Current limitations

- SEP-45 (contract account authentication) is not implemented: only `G` accounts can authenticate.
- Payments are classic payments. `C...` destinations (SAC transfer) and `W...` muxed contract addresses
  (CAP-0084) are refused with a clear error rather than paid without the mux id.
- Status tracking polls; SEP-31 callbacks are not implemented.
- The `stellar.toml` reader handles the keys discovery needs, not all of TOML.
- Not on npm yet. Not audited. Testnet and local networks only.
- A complete testnet payout has not been verified. On 2026-12-22 SDF's reference anchor (`testanchor.stellar.org`)
  answered SEP-31 `/info` with no enabled assets, so the opt-in test covers discovery, SEP-10 (with a throwaway key)
  and `/info` only. The example works with any anchor that enables a SEP-31 asset.

## Documentation

[docs/README.md](docs/README.md) (also published as a GitBook, see `.gitbook.yaml`): [quick start](docs/getting-started/quick-start.md), [how it works](docs/concepts/how-it-works.md), guides for [business owners](docs/guides/business-owners.md), [SDK integrators](docs/guides/sdk-integrators.md), [agent builders](docs/guides/agent-builders.md) and [reviewers](docs/guides/reviewers.md), the [reference](docs/reference/sdk-client.md), [threat model](docs/security/threat-model.md), [limitations](docs/project/limitations.md), [FAQ](docs/project/faq.md), [troubleshooting](docs/project/troubleshooting.md) and the [developer guide](docs/developer/setup.md).
Open tasks for contributors: [docs/wave-issues.md](docs/wave-issues.md).

## Related projects

- [x402 on Stellar](https://stellar.org/blog/foundation-news/x402-on-stellar) and MPP: agent payments in USDC between on-chain parties.
- [Stellar Anchor Platform](https://developers.stellar.org/docs/platforms/anchor-platform): software for running the receiving side of SEP-31.
- [stellar-anchor-skill](https://github.com/CheesecakeLabs/stellar-anchor-skill): an agent skill for building anchors.

Egress is the sending side, packaged for businesses and their agents.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## Maintainer

[Egress90](https://github.com/Egress90)

[![Contributors](https://contrib.rocks/image?repo=Egress90/Egress-sdk)](https://github.com/Egress90/Egress-sdk/graphs/contributors)

## License

Apache-2.0
