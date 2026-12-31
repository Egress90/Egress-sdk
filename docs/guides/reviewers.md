# Guide for security, finance and compliance reviewers

For the person who has to decide whether Egress may be enabled in an environment, or who reviews it after the fact. It lists
what to inspect, which commands give evidence, what the software guarantees and what it leaves to you. Pair it with the
[Threat model](../security/threat-model.md) and [Limitations](../project/limitations.md).

Release status: 0.1.0, testnet and local networks only, not audited. Findings on this page come from reading the source and
running the test suites; nothing has been verified on mainnet.

## 1. What the software guarantees

Each guarantee is tied to code and a test you can run.

| Guarantee | Code | Test or evidence |
|---|---|---|
| Policy checks run before anything is signed, inside the server; tool arguments cannot change them | `service.ts` (`preparePayout`, `executeNow`), `policy.ts` (`evaluate`) | `test/policy.test.ts`, `test/service.test.ts` |
| Only allowlisted anchors, assets and receivers can be paid | `evaluate` | policy test: unknown receivers, anchors and assets |
| Per-payout, daily and monthly caps use exact integer arithmetic; equal-to-cap is allowed, over is denied | `money.ts`, `evaluate` | policy test; [Worked numbers](../concepts/worked-numbers.md) |
| A payout above `approvalAbove` cannot proceed without a recorded human approval bound to the plan's SHA-256 | `approval.ts`, `executeNow` | service tests: hold until approved; rejected plan not paid |
| A plan is single-use and expires | `executeNow` | service test: refuses to execute twice |
| The policy fails closed: no `perPayout` cap, no start; mainnet passphrase refused | `PolicySchema`, `parsePolicy` | policy test |
| Every step is written to an append-only log with secrets redacted | `audit.ts` | service test: no secrets in the audit log |
| The SEP-10 challenge is verified against the anchor's signing key and the account | `auth.ts` | SDK test: wrong signing key rejected |
| Bearer tokens are never sent over plain HTTP to a non-loopback host | `http.ts` | SDK test |
| The payment carries the anchor's memo or is refused; `W...`/`C...` destinations are refused | `pay.ts`, `address.ts` | SDK pay tests |

## 2. What it does not guarantee

- It does not verify who the receiver is, screen them or judge the purpose of a payment.
- It does not authenticate the approver. Approval is a file written by anyone who can write the state directory.
- It does not make the audit log tamper-evident.
- It does not protect against a malicious or compromised anchor returning a different destination account.
- It does not prevent two server processes sharing one state directory from both passing a cap check.
- It has not been audited and has not been used with real funds.

The full list with explanations is in [Threat model: residual risks](../security/threat-model.md#residual-risks-and-gaps).

## 3. Review checklist

### Policy file

- Every `receivers[]` entry was added by a person and traces to your vendor master. Check `anchor`, `label`, and that
  `destinationAsset` and `fundingMethod` match the contract with the supplier.
- `limits.perPayout`, `daily`, `monthly` and `approvalAbove` exist for each anchor asset and are quoted strings.
- No misspelled keys. Unknown keys are ignored without an error, so compare the file with the
  [policy reference](../reference/policy.md) line by line, or call `egress_list_corridors` and compare `caps` with the file.
- `network.passphrase` is the testnet passphrase or absent. The public passphrase makes the server refuse to start.
- Receiver ids are unique.
- The file is writable only by operators; the server loads it once at start.

### Runtime

- One server process per state directory.
- `EGRESS_STATE_DIR` and `EGRESS_POLICY` are absolute paths.
- The state directory is writable only by the server account and the approvers; the agent host has no tool that can write it.
- The signing key is a dedicated testnet key. `EGRESS_SENDER_SECRET` is not in version control.
- The anchor's `stellar.toml` and endpoints are what you expect (the SDK trusts them).

### Evidence after the fact

All from `<stateDir>/audit.jsonl` (one JSON object per line):

```sh
# every payout that was submitted, with amount and receiver
jq -c 'select(.type=="payout_submitted") | {ts, planId, receiverId, amount, assetCode, transactionId}' audit.jsonl

# every denial, with the reasons
jq -c 'select(.type=="payout_prepared" and .allowed==false) | {ts, receiverId, amount, reasons}' audit.jsonl

# payments that failed after the anchor transaction existed
jq -c 'select(.type=="payout_pay_failed")' audit.jsonl

# approvals: requested, granted, rejected
jq -c 'select(.type|test("approval|rejected"))' audit.jsonl
```

(`jq` is not part of Egress.) Cross-check three things for each `payout_submitted`: a `payout_created` with the same
`planId`, a `payout_paid` with the Stellar hash (look the hash up on a Stellar explorer for the testnet), and, for amounts
above `approvalAbove`, an `approval_requested` followed by `approval_granted` earlier in the log. The approval file
`<stateDir>/approvals/<planId>.json` holds the decision time but not the approver's identity.

Remember that `payout_prepared.allowed` is the policy verdict only; a request denied afterwards by an anchor limit also shows
`allowed: true` there.

### Reproducing the claims yourself

```sh
# SDK: 20 tests, 2 opt-in testnet tests skipped
cd Egress-sdk && npm ci && npm run typecheck && npm run lint && npm test
# MCP: 19 tests
cd ../Egress-mcp && npm ci && npm run typecheck && npm run lint && npm test
```

Both suites run against local servers and make no public network calls. `EGRESS_TESTNET=1 npm run test:testnet` in the SDK
repository is the only network-touching check and is read-only.

## 4. Questions a reviewer usually asks

| Question | Answer |
|---|---|
| Can the agent move money to an account of its choosing? | No tool takes an account. The destination comes from the anchor's SEP-31 response for a receiver a human registered |
| Can the agent exceed the caps by splitting payouts? | Each payout is checked against the daily and monthly totals recorded in the audit log, so splitting does not avoid the totals. Splitting below `approvalAbove` avoids approval for each piece; set `approvalAbove` and `daily` with that in mind |
| What if the agent crashes mid-payout? | The sequence is create anchor transaction, log `payout_created`, log `payout_submitted`, pay, log `payout_paid`. A crash after `payout_submitted` leaves the amount counted and the plan consumed; an anchor transaction may be open |
| Can an approval be reused? | It is tied to one plan id and plan hash; a changed plan fails the hash check; a plan can run once |
| Where are keys kept? | In the environment of the server process (development signer). A `Signer` interface allows a KMS backend; none ships |
| Who is the sending customer for KYB? | The business, with the anchor, outside Egress |
| Is there a refund flow? | The anchor handles refunds (`refunded` status). Refunds do not return budget in the caps |
| What data leaves the machine? | Requests to the anchor (SEP-1, 10, 12, 31, 38) and to Horizon. Receiver and sender fields from the policy are sent to the anchor with SEP-12 |
| What is logged? | See [State files](../reference/state-files.md); no keys or tokens by construction of `redact` |

## 5. Suggested go/no-go gates for a pilot

1. Testnet only, with a dedicated key and a throwaway state directory per environment.
2. Approval threshold at zero for the first runs (every payout is reviewed).
3. A named approver and a documented procedure for `payout_pay_failed` (check the anchor, then prepare a new plan).
4. Log backups and a tested restore.
5. A review of the policy diff on every change.
