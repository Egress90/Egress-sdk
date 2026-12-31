# Glossary

Terms are listed alphabetically. "SDK" means `@egress90/sdk`, "MCP server" means `@egress90/mcp`.

**Agent.** An AI model, run by an MCP client, that calls the MCP server's tools. The agent never receives keys, receiver
bank details or the policy file.

**Allowlist.** The set of anchors, assets and receivers named in the policy file. A request outside it is denied.

**Anchor.** A Stellar-based service that converts between Stellar assets and off-chain money (bank accounts, mobile
money). A *receiving anchor* takes a Stellar payment and delivers fiat to the recipient.

**Anchor home domain.** The domain that hosts the anchor's `stellar.toml`, for example `testanchor.stellar.org`. It is the
one value used to configure an anchor. With a local test anchor it is `host:port`.

**Approval.** A human decision on a payout above `limits.approvalAbove`. It is a JSON file in
`<stateDir>/approvals/<planId>.json`, created by the server and decided with `egress-mcp approve|reject <planId>`.

**Approval threshold.** `limits.approvalAbove.<CODE>`. A payout strictly greater than it needs approval.

**Asset code / issuer.** A Stellar classic asset is a code (for example `USDC`) plus the issuing account (`G...`). The
policy names the asset sent to each anchor; the issuer may be configured or read from the anchor's `stellar.toml`.

**Audit log.** `<stateDir>/audit.jsonl`, a JSON Lines file the MCP server appends to for every step. Secrets are redacted
before writing. It is also the source of truth for the daily and monthly caps.

**Base fee.** The Stellar network's minimum fee per operation, 100 stroops. The SDK's payment builder uses it.

**Bearer token / JWT.** The token the anchor returns from SEP-10. The SDK sends it as `Authorization: Bearer <jwt>` and
refuses to do so over plain HTTP to a non-loopback host.

**Cap.** A numeric limit in the policy: `perPayout`, `daily` or `monthly`, per asset code.

**Challenge transaction.** The Stellar transaction an anchor sends during SEP-10. It is signed by the anchor's signing key
and never submitted to the network. The client verifies and signs it to prove it controls an account.

**Corridor.** In the MCP tools, an allowlisted anchor with its asset, receivers and caps. `egress_list_corridors` lists
them.

**CAP-0084 / `W...` address.** Muxed contract addresses introduced in Stellar Protocol 30. The SDK recognises the `W`
prefix and refuses to pay such a destination, because it cannot carry the mux id.

**Destination asset.** The currency the receiver is paid in, written in SEP-38 asset identification format, for example
`iso4217:NGN`. Configured per receiver as `destinationAsset`.

**Dry run.** `payTransaction(..., { dryRun: true })` (or `pay`/`buildPayment`) builds and signs the Stellar payment and
returns its hash without submitting it. The anchor transaction has already been created at that point.

**Funding method.** How the sender funds a SEP-31 transaction or how the receiver is paid, as named by the anchor in
`/info` (for example `SEPA`). Configured per receiver as `fundingMethod`.

**Horizon.** Stellar's REST API for classic accounts and transactions. The SDK loads the sender's account and submits the
payment through it. It is configured with `horizonUrl`.

**KYB.** Know your business: the anchor's identity check on the sending business. It is done by the business with the
anchor, outside Egress.

**MCP (Model Context Protocol).** The protocol an AI host uses to call tools on a server. The MCP server speaks it over
standard input and output (stdio).

**Memo.** A field on a Stellar transaction. The anchor returns the memo that identifies this transfer; the payment must
carry it exactly. Types: `text`, `id`, `hash`.

**Muxed account (`M...`).** A Stellar address that embeds an id inside an account address. The SDK can pay it.

**Plan.** The result of `egress_prepare_payout`: a JSON file `<stateDir>/plans/<planId>.json` that fixes anchor, receiver,
asset, issuer, amount, destination asset, funding method and anchor limits. It expires after 30 minutes by default and can
be executed once.

**Policy.** The YAML file humans write. It lists allowed anchors, receivers, caps and the approval threshold. The agent
cannot read or change it.

**Receiver.** A payout recipient registered in the policy by a human, with an id the agent uses, the anchor it belongs to
and either a SEP-12 customer id or SEP-9 fields.

**Redaction.** Replacing JWT-shaped and secret-key-shaped substrings with `[redacted-jwt]` and `[redacted-secret]` before
text is logged or returned in a tool error (`redact`).

**SEP (Stellar Ecosystem Proposal).** A specification. Used here: SEP-1 (`stellar.toml`), SEP-9 (standard KYC fields),
SEP-10 (web authentication), SEP-12 (customer information), SEP-31 (cross-border payments), SEP-38 (quotes), SEP-23
(address encoding).

**Sender.** The business that pays. In the policy, the sender's own SEP-12 record at an anchor is `senderCustomerId` or
`senderFields`.

**Signer.** The SDK interface `{ publicKey(), signTransaction(xdr, passphrase) }` that signs Stellar transactions. Local
keys use `keypairSigner` or `signerFromSecret`; KMS or wallet backends implement the interface.

**Stellar Asset Contract (SAC).** A Stellar asset exposed as a smart contract. A `C...` destination would need a SAC
transfer; the SDK does not implement one yet.

**State directory.** `EGRESS_STATE_DIR`, default `./.egress`. Holds `audit.jsonl`, `plans/` and `approvals/`.

**Status.** The SEP-31 transaction state, for example `pending_receiver` or `completed`. See
[How it works](how-it-works.md).

**Stellar passphrase.** The string that identifies a network (testnet: `Test SDF Network ; September 2015`). It is part of
every signature. The MCP server refuses the public network's passphrase.

**Strkey.** Stellar's text encoding of keys and addresses (`G...`, `M...`, `C...`, `W...`, `S...` for secret seeds).

**Stroop.** The smallest Stellar amount unit: 0.0000001 of an asset. The MCP server does all money arithmetic in
stroops as integers.

**stellar.toml.** The file at `https://<domain>/.well-known/stellar.toml` through which an anchor publishes its endpoints
and signing key (SEP-1).

**Testnet.** The Stellar test network, whose coins have no value and which is reset periodically. Egress supports only
the testnet and local networks in this release.

**Time bounds.** The validity window of a Stellar transaction. The SDK's payment builder uses 300 seconds.

**Transaction (SEP-31).** An anchor-side record of one payout, created with `POST /transactions` and tracked by id. Not to
be confused with a Stellar transaction, which is the on-chain payment.
