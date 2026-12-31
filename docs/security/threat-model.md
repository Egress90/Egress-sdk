# Security and threat model

Scope: `@egress90/sdk` 0.1.0 and `@egress90/mcp` 0.1.0 on the Stellar testnet and local networks. Neither package has been
audited, and the MCP server refuses the public network. This page states what the code protects, what it assumes and what
it does not do, so a reviewer can decide whether it fits a deployment. It describes behaviour verified from the source
and tests; where something is not verified it says so. Vulnerability reports go through the private channel in
[Security policy](../project/security.md).

## Assets

| Asset | Where it lives |
|---|---|
| The sender's secret key | `EGRESS_SENDER_SECRET` (development signer) or your own `Signer` backend |
| The ability to move funds | Whoever can make the MCP server execute a plan |
| Spending limits and allowlists | The policy file |
| Receiver identity data | The policy file (`fields`), the anchor |
| Approval decisions | `<stateDir>/approvals/*.json` |
| Evidence of what happened | `<stateDir>/audit.jsonl` |
| The anchor JWT | In memory inside `EgressClient` |

## Actors and trust

| Actor | Trust | Why |
|---|---|---|
| Operator (writes policy, runs `approve`) | Fully trusted | Controls the key and the limits |
| AI agent (calls MCP tools) | Not trusted with money decisions | May be mistaken or manipulated (for example by prompt injection in documents it reads). It controls only three tool inputs: anchor domain, receiver id, amount (plus a plan id and a transaction id) |
| Receiving anchor | Trusted for the destination of the payment | The SDK pays the `stellar_account_id` and memo the anchor returns. It authenticates the anchor's SEP-10 challenge against `SIGNING_KEY` from the anchor's own `stellar.toml`, so trust bottoms out in HTTPS to the anchor's domain |
| Network attacker | Not trusted | Mitigated by HTTPS and the checks below; the SDK does not pin certificates |
| Local users and processes on the host | Trusted as much as the operator | A process that can write the state directory can approve payouts |
| Other tools in the agent's host | Must not be able to write the state directory or read the key | Outside Egress's control |

## What is protected, and how

| Threat | Protection | Evidence |
|---|---|---|
| The agent pays an arbitrary account | The agent cannot name an account. Destinations come from the anchor, the receiver record from the policy | Tool schemas accept `anchor`, `receiverId`, `amount` only |
| The agent pays an unlisted anchor, receiver or asset | Allowlist check in `evaluate` at prepare and at execute | `test/policy.test.ts`: unknown receivers, anchors and assets are denied |
| The agent exceeds limits in one payout or over time | `perPayout`, `daily`, `monthly` caps in exact integer arithmetic; checked again at execution with current spend | `test/service.test.ts` daily cap test; worked cases in [Worked numbers](../concepts/worked-numbers.md) |
| The agent skips a human on a large payout | Approval gate inside `executePayout`; no tool argument can disable it | `holds payouts above the threshold until a human approves` |
| The agent edits or removes its own limits | The policy is not exposed through any tool and is read once at startup | Source: `bin.ts`, `server.ts` |
| Replaying a plan to pay twice | A plan with a `payout_submitted` audit entry is refused | `refuses to execute the same plan twice` |
| Paying on a stale plan | Plans expire after 30 minutes (configurable only in code) | Captured: `plan <id> expired; prepare a new one` |
| Tampering with a plan after approval | The approval stores a SHA-256 of the plan; a different plan fails with `approval record does not match this plan` | `approval.ts`, `service.ts` |
| Starting without a cap | A policy lacking `limits.perPayout.<asset>` for any anchor asset does not load | `test/policy.test.ts` |
| Running on mainnet | The public network passphrase is refused at load time | `test/policy.test.ts` |
| A fake SEP-10 challenge | The challenge must be signed by the anchor's `SIGNING_KEY`, match the home domain and web auth domain, and name the signer's account | `flow.test.ts`: `rejects a challenge signed by the wrong anchor key` |
| Token sent in clear | Requests with a bearer token to non-HTTPS, non-loopback URLs are refused | `flow.test.ts`: `never sends a token over plain HTTP to a remote host` |
| Paying without the memo | `memoFor` throws when memo or memo type is missing | `pay.test.ts` |
| Paying a destination the SDK cannot carry correctly | `W...` and `C...` destinations are refused; invalid strkeys are rejected | `pay.test.ts`, `flow.test.ts` |
| Secret leakage into logs or tool errors | `redact` applied to every audit line and every tool error | `never writes secrets or tokens to the audit log` |
| Amount rounding mistakes | Amounts are integer stroops, at most 7 decimals | `test/policy.test.ts` money test |

## Residual risks and gaps

These are properties of the current release, stated plainly.

1. **The anchor decides the destination.** If the anchor (or whoever controls its `stellar.toml` or TLS endpoint) returns
   a different `stellar_account_id`, the SDK pays it. The destination and memo are not pinned or confirmed. The caps bound
   the loss per payout and per day. Use only anchors you have a relationship with.
2. **Endpoints in `stellar.toml` are followed as written.** The SDK sends the JWT to whatever `https:` (or loopback) URL the
   file names for `DIRECT_PAYMENT_SERVER`, `KYC_SERVER` and `ANCHOR_QUOTE_SERVER`; it does not check that they share the home
   domain.
3. **Filesystem access equals approval power.** Approvals, plans and the audit log are ordinary files without
   authentication. A process or tool that can write the state directory can create an `approved` record, edit a plan (before an
   approval request exists) or edit the audit log to reset the caps. Run the server as a dedicated user, restrict the
   directory, and do not give the agent a shell or file tool that can reach it.
4. **Approval is a CLI over files, not an authenticated channel.** There is no second factor, no identity of the approver and
   no webhook flow yet. The approval record has no approver name.
5. **The audit log is not tamper-evident.** No hash chain and no signature. It is the source of the caps, so integrity of the
   file is integrity of the limits.
6. **Check-then-act race across processes.** Calls inside one server process are serialised, but two server processes that
   share one state directory can both read the same totals and both submit. Run one server per state directory.
7. **A failed payment still consumes budget and the plan.** The cap counts at `payout_submitted`, before the Stellar
   payment; if the payment fails the anchor transaction exists in `pending_sender`, the plan cannot be re-executed and the
   amount stays counted. This is deliberate (the caps err on the safe side) and requires manual follow-up with the anchor.
8. **No refund accounting.** Refunded payouts do not return budget.
9. **Single key in the environment.** The built-in signer holds the secret in process memory and in the environment of the
   MCP host's configuration. KMS and wallet signers are an interface away (`Signer`) but are not included.
10. **Policy typos fail open for optional controls.** Unknown policy keys are ignored silently, so a misspelled
    `approvalAbove` or `daily` disables that control without an error. Verify loaded caps with `egress_list_corridors`.
11. **Duplicate receiver ids are accepted.** Lookup uses the first match.
12. **No request timeouts, retries or JWT refresh.** A hung anchor blocks a call; an expired token surfaces as an HTTP error.
13. **Prompt-injection and the data the agent can see.** The agent can read receiver ids, labels, destination assets, funding
    methods, caps and anchor `/info`. It cannot read customer ids, customer fields, keys, the audit log or the policy path.
    Quote and status results include anchor-supplied text (`status_message`, `required_info_message`); treat those as
    untrusted input in your agent.
14. **Timing and clocks.** Daily and monthly windows use the server's UTC clock at the time of the check.
15. **Dependencies.** The SDK relies on `@stellar/stellar-sdk` for strkey, transaction and challenge validation; the MCP server
    on `@modelcontextprotocol/sdk`, `zod` and `yaml`. No dependency audit has been run as part of this project.

## What is out of scope

- Identity verification, KYB/KYC decisions, sanctions screening and the legality of a payout. The business is responsible for
  these with its anchor.
- Custody of funds, key management beyond the `Signer` interface, hardware security modules.
- Hosting, authentication of remote MCP clients (the server is stdio only) and network exposure.
- Mainnet operation and any real-value use.
- Anchor-side security and the Stellar network itself.
- Confidentiality of data at rest in the state directory and policy file beyond file permissions.

## Hardening checklist for a deployment

- Run the MCP server under a dedicated OS account; make the policy file read-only for that account and writable only by the
  operator; make the state directory writable only by that account and the operator.
- Give the agent host no file-write or shell tools that can reach the policy, the state directory or the key.
- Set `EGRESS_STATE_DIR`, `EGRESS_POLICY` to absolute paths; back up `audit.jsonl`.
- Start with low `perPayout`, `daily` and `monthly` caps and a low `approvalAbove`; verify them with `egress_list_corridors`.
- Set `customerId` and `senderCustomerId` once the anchor has provided the ids, so customer data is not re-sent per payout.
- Use a dedicated testnet key with only the balance you need.
- Review `plans/<id>.json` before running `egress-mcp approve`.
- Monitor `audit.jsonl` for `payout_pay_failed`, `payout_denied` and repeated `approval_requested` entries.

See also: the [reviewer guide](../guides/reviewers.md), [Limitations](../project/limitations.md) and
[State files](../reference/state-files.md).
