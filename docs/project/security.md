# Security policy

## Reporting a vulnerability

Report vulnerabilities privately through GitHub's "Report a vulnerability" button on the Security tab of the affected
repository ([Egress-sdk](https://github.com/Egress90/Egress-sdk/security) or
[Egress-mcp](https://github.com/Egress90/Egress-mcp/security)). Do not open a public issue. Include the version, the
steps to reproduce, the impact and, if you have one, a proposed fix. Remove keys, tokens and customer data from anything you
attach.

The maintainer is [Egress90](https://github.com/Egress90) on GitHub; no other contact channel is published.

## Supported versions

Only the latest 0.1.x release line, which is pre-release. The project is not audited and supports the Stellar testnet and local
networks only. Do not use it with real funds.

## Scope of the security properties

What the code is designed to guarantee, and what it is not, is set out in the [Threat model](../security/threat-model.md).
In short:

- **SDK.** Signs with the `Signer` you provide. Pays the destination and memo the receiving anchor returns. Checks that SEP-10
  challenges are signed by the anchor's `SIGNING_KEY` and issued for your account, refuses to send a token over plain HTTP to
  a non-loopback host, validates destinations with the strkey parser, refuses `W...` and `C...` destinations, and redacts
  JWT-shaped and secret-key-shaped text with `redact()`.
- **MCP server.** Policy checks (allowlists, caps, approval) run in the server before signing; tool arguments cannot change
  them. The policy file and the state directory must be writable only by the operator: approvals are files, so anyone who can
  write there can approve a payout; protect the directory like the key.
- **Secrets.** The development signer reads `EGRESS_SENDER_SECRET`. Use a dedicated testnet key. Keys and JWTs are redacted from
  tool errors and from the audit log. The audit log is not tamper-evident yet.
- **Network.** Mainnet passphrases are refused by the MCP server.

## For operators

- Never commit secrets, `.env`, `policy.yaml` or `.egress/`.
- Run the server as a dedicated user and restrict the state directory (see the hardening checklist in the threat model).
- Back up the audit log: it is the source of the daily and monthly caps.

## What to expect after a report

The maintainer reads reports on a best-effort basis. There is no service-level agreement, bug bounty or guaranteed response
time at this stage of the project.
