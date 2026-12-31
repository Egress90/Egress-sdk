# Egress

Egress lets a business pay out fiat currency through Stellar anchors, from its own code or from an AI agent, using the
[SEP-31](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0031.md) cross-border payment protocol.

This site documents both repositories of the project:

| Repository | Package | What it is |
|---|---|---|
| [Egress-sdk](https://github.com/Egress90/Egress-sdk) | `@egress90/sdk` | A typed TypeScript client for the SEP-31 *sending* flow: anchor discovery (SEP-1), authentication (SEP-10), customer records (SEP-12), quotes (SEP-38), transaction creation (SEP-31), the Stellar payment with its memo, and status tracking |
| [Egress-mcp](https://github.com/Egress90/Egress-mcp) | `@egress90/mcp` | An MCP (Model Context Protocol) server that exposes the SDK to AI agents as five tools and enforces spending caps, allowlists, human approval and an audit log before anything is signed |

## The problem

Agent payment tooling on Stellar (x402, MPP and similar) moves a Stellar asset such as USDC between on-chain parties.
A business also has to pay suppliers, contractors and invoices in local currency, into bank accounts and mobile money
wallets. Stellar's anchor network already supports that: the business sends a Stellar asset to a *receiving anchor*, and
the anchor delivers fiat to the recipient. The protocol for it is SEP-31.

Doing this correctly touches five specifications in a fixed order (SEP-1 discovery, SEP-10 authentication, SEP-12
customer records, SEP-38 quotes, SEP-31 transactions) plus a Stellar payment whose memo and amount must match what the
anchor returned. Each step has details that are easy to get wrong, and a mistake in the last step moves real value to
the wrong place or leaves a payment the anchor cannot match. The problem is sharper when the caller is an AI agent,
because the agent should not hold keys, invent recipient data or decide its own spending limits.

## What Egress does

- **SDK:** implements the sending side of the flow as small functions plus one high-level class, `EgressClient`, with
  typed errors for the cases where an anchor asks for more information.
- **SDK safety checks:** verifies that a SEP-10 challenge is signed by the anchor's `SIGNING_KEY` and was issued for the
  right account; refuses to send a bearer token over plain HTTP to a non-loopback host; validates the payment
  destination with the Stellar strkey parser; refuses to pay without the anchor's memo; refuses `W...` muxed contract
  destinations instead of paying without the mux id; redacts JWT-shaped and secret-key-shaped strings.
- **MCP server:** gives an agent five tools (`egress_list_corridors`, `egress_get_quote`, `egress_prepare_payout`,
  `egress_execute_payout`, `egress_payout_status`). A human writes a policy file that allowlists anchors, assets and
  receivers and sets per-payout, daily and monthly caps per asset and an approval threshold. The server checks the
  policy twice (when a plan is prepared and again when it is executed), writes a JSON Lines audit log and requires a human
  to approve large payouts with a CLI command.

## What Egress does not do

- It does **not** verify identities, screen receivers or decide whether a payment is permitted. The business is the
  sending customer and completes KYB with the anchor through the anchor's own process. Receiver data comes from the
  business's records, entered by humans in the policy file.
- It does **not** hold or custody funds and it does not run a hosted service. You bring your own Stellar account,
  anchor relationship, Horizon endpoint and signing key.
- It does **not** pick anchors or route between them. Each receiver is registered with exactly one anchor.
- It does **not** run on mainnet in this release. The MCP server refuses the public network passphrase.
- It does **not** implement SEP-45 (contract-account authentication), SAC transfers to `C...` destinations, `W...`
  muxed contract destinations, SEP-31 callbacks, request timeouts or retries. See [Limitations](project/limitations.md).

## Status

Version 0.1.0, pre-1.0, not published to npm, not audited, for the Stellar testnet and local networks only. The full
flow is verified against local mock anchor and Horizon servers (20 SDK tests and 19 MCP tests). A read-only check against
SDF's public reference anchor `testanchor.stellar.org` verifies discovery, SEP-10 authentication with a throwaway key and
SEP-31 `/info`. On 2026-12-31 that anchor's `/info` returned no enabled SEP-31 asset, so a complete payout against it has
not been run. Details are in [Limitations](project/limitations.md) and [Compatibility](project/compatibility.md).

## How the pieces fit

```
  Humans                       Agent host (MCP client)
  ------                       -----------------------
  policy.yaml  ---+            AI agent
  (anchors, receivers,  |         |  MCP tool calls over stdio
   caps, approval)      |         v
  egress-mcp approve ---+--->  Egress MCP server  (@egress90/mcp)
  (CLI, file based)             |  policy check -> plan -> approval -> audit log
                                |  signs through a Signer
                                v
                             Egress SDK  (@egress90/sdk)
                                |
        SEP-1 stellar.toml  ----+---- SEP-10 auth, SEP-12 customers,
        SEP-38 quotes            |    SEP-31 transactions   (HTTPS, JWT)
                                v
                         Receiving anchor  ----> bank or mobile money
                                ^
                                |  Stellar payment with the anchor's memo (Horizon)
                         Business's Stellar account
```

The SDK can be used on its own, with no MCP server and no agent. The MCP server always uses the SDK.

## Who should read what

| You are | Start here |
|---|---|
| Evaluating the project | This page, then [How it works](concepts/how-it-works.md) and [Limitations](project/limitations.md) |
| A business or finance owner | [Guide for business and finance owners](guides/business-owners.md) |
| A developer calling the SDK | [Quick start](getting-started/quick-start.md), then [Guide for SDK integrators](guides/sdk-integrators.md) |
| Building or operating an agent | [Guide for agent builders](guides/agent-builders.md) |
| A security, compliance or finance reviewer | [Guide for reviewers](guides/reviewers.md) and [Threat model](security/threat-model.md) |
| A contributor or maintainer | [Developer setup](developer/setup.md), [Contributing](project/contributing.md) and [Wave issues](wave-issues.md) |
| Looking something up | [Glossary](concepts/glossary.md), the [reference](reference/sdk-client.md) section, [FAQ](project/faq.md), [Troubleshooting](project/troubleshooting.md) |

## Links

- Source and issues: [Egress-sdk](https://github.com/Egress90/Egress-sdk) and [Egress-mcp](https://github.com/Egress90/Egress-mcp).
- The MCP repository also has a standalone documentation site source under `docs/` in [Egress-mcp](https://github.com/Egress90/Egress-mcp/tree/main/docs).
- Maintainer: [Egress90](https://github.com/Egress90) on GitHub.
- License: Apache-2.0.
