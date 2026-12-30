# Egress

Egress lets a business pay out fiat through Stellar anchors, from code or from an AI agent, using SEP-31.

It has two parts:

| Repository | What it is |
|---|---|
| [Egress-sdk](https://github.com/Egress90/Egress-sdk) | TypeScript client for the SEP-31 sending flow: discovery, SEP-10 authentication, SEP-12 customers, SEP-38 quotes, SEP-31 transactions, the Stellar payment with memo, and status tracking |
| [Egress-mcp](https://github.com/Egress90/Egress-mcp) | MCP server that exposes the flow to agents as five tools, behind spending caps, allowlists, human approval and an audit log |

## The problem

Stellar agent tooling such as x402 and MPP moves USDC between on-chain parties. Businesses also need to pay
suppliers, contractors and invoices in local currency. Stellar's anchor network already does this with SEP-31:
the business pays a receiving anchor on Stellar and the anchor delivers fiat to a bank or mobile money account.
The flow involves SEP-1, SEP-10, SEP-12, SEP-38 and SEP-31, which is hard to get right, especially for an agent.

## The framing

The business is the sending customer. It completes KYB with the anchor through the anchor's normal process, once.
Egress never automates identity verification, never invents customer data and never bypasses anchor compliance.
Receiver data comes from the business's own records, maintained by humans.

## Status

Version 0.1.0, testnet and local networks only, not audited. See each repository's README for the current
limitations.
