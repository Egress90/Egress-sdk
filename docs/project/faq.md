# Frequently asked questions

## Product

**What is Egress in one sentence?**
A TypeScript SDK for the SEP-31 sending flow on Stellar and an MCP server that lets an AI agent use it inside spending limits
that humans set.

**What is SEP-31?**
The Stellar Ecosystem Proposal for cross-border payments between anchors: a sender pays a receiving anchor in a Stellar asset
and the anchor delivers fiat to the recipient. Egress implements the sending side only.

**Who is the "sender" and who does KYB?**
The business is the sending customer. It completes KYB with the receiving anchor through the anchor's own process. Egress
never automates identity verification, never creates customer data and never bypasses anchor compliance.

**Does Egress hold my funds or run a service?**
No. It is a library and a local server. You bring your Stellar account, key, Horizon endpoint and anchor relationship.

**Can I use it on mainnet?**
Not in this release. The MCP server refuses the public network passphrase. The SDK itself only uses the passphrase you give it,
but the project is unaudited and tested on the testnet and local networks only.

**Is it on npm?**
Not yet. Clone both repositories and build them; the MCP package uses `file:../Egress-sdk`.

**How is it different from x402 or MPP?**
Those move a Stellar asset between on-chain parties. Egress delivers local currency to a bank or mobile money account through
an anchor.

**Can it pay in a different currency than the one I send?**
That is the anchor's conversion, expressed through SEP-38 quotes. Set `destinationAsset` on a receiver (for example
`iso4217:NGN`) and the MCP server requests an indicative price at prepare time and a firm quote at execution. What the
receiver actually gets depends on the anchor.

**Which anchors work?**
Any anchor that implements SEP-1, SEP-10, SEP-12 and SEP-31 as specified and accepts your business as a sender. The SDK has
been exercised against local mock servers and, read-only, against SDF's reference anchor; behaviour of specific production
anchors is not verified.

**Why does the reference anchor not let me complete a payout?**
On 2026-12-31 `testanchor.stellar.org` answered SEP-31 `/info` with `{ "receive": {} }`, so no asset was enabled for SEP-31
there. Use an anchor that enables one, or the local mock anchor.

## SDK

**Do I need `EgressClient`?**
No. The functions (`discover`, `authenticate`, `createTransaction`, ...) can be used alone with your own token handling.
`EgressClient` adds lazy discovery, one authentication and the payment/polling helpers.

**Why does `payTransaction` pay XLM?**
Because the `asset` argument had no `issuer`. Without an issuer the native asset is used regardless of `code`.

**Does the SDK retry or time out?**
No. Requests use `fetch` defaults. Add your own timeout with an `AbortSignal` in an injected `fetch` if you need one.

**How do I handle an expired token?**
Create a new `EgressClient`. The token is cached for the life of the object and not refreshed.

**Why was my `W...` destination refused?**
Muxed contract addresses (CAP-0084, Protocol 30) cannot be paid with a classic payment without losing the mux id, so the SDK
refuses them rather than send incorrectly.

**Can I use a hardware wallet or KMS?**
Yes, by implementing the two-method `Signer` interface; see the [integrator guide](../guides/sdk-integrators.md#6-writing-your-own-signer).

**Which Node.js version do I need?**
The packages declare `>=20`, but their main dependency declares `>=22.12`. Use 22.12 or later; see
[Compatibility](compatibility.md).

## MCP server

**Can the agent change the limits?**
No. The policy is a file the server reads at startup; no tool exposes it.

**What does the agent see about receivers?**
Their id, label, `destinationAsset` and `fundingMethod`. Not their customer ids or personal data.

**Why do I get "approval_required" and what do I do?**
The amount is above `limits.approvalAbove`. A human runs `egress-mcp approvals`, reviews the plan file and runs
`egress-mcp approve <planId>`; then the agent executes again.

**Why does `egress-mcp approve` say "no approval request"?**
The CLI and the server use different state directories (the default `.egress` is relative to the working directory), or the
plan has not yet been executed once (the request is created on the first `egress_execute_payout`). Set `EGRESS_STATE_DIR` to
the same absolute path.

**A payout failed after "payout_created". What now?**
The anchor has an open transaction waiting for the Stellar payment, and the plan is consumed. Check the error in
`audit.jsonl` (`payout_pay_failed`), the account balance and the anchor; resolve with the anchor; then prepare a new plan.
Do not assume the money did not move without checking the Stellar hash or the anchor status.

**Do daily caps reset at midnight in my time zone?**
No, at 00:00 UTC. Monthly caps reset at 00:00 UTC on the first of the month.

**Why is a refunded payout still counted?**
The caps count what was submitted, and refunds do not give budget back in this release.

**Can I run two server instances against one policy?**
Use one server per state directory. Two processes sharing a directory can both pass a cap check.

**Can I run it over HTTP for a remote agent?**
Not in 0.1.0. The server speaks stdio only; Streamable HTTP is a Wave issue.

**My policy loads but a limit has no effect.**
Unknown keys are ignored silently. Check spelling and compare `caps` in `egress_list_corridors` with your file.

**Where are customer ids stored?**
The server does not store or display them. Receiver `fields` are sent to the anchor on each payout unless you set
`customerId`.

## Project

**Who maintains it and how do I contact them?**
The maintainer is [Egress90](https://github.com/Egress90) on GitHub. Use issues for questions and the private vulnerability
reporting button for security reports.

**How do I contribute?**
See [Contributing](contributing.md) and the scoped tasks in [Wave issues](../wave-issues.md).

**What license?**
Apache-2.0.
