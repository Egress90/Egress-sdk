# State files: audit log, plans and approvals

The MCP server keeps all of its state as plain files under one directory, `EGRESS_STATE_DIR` (default `.egress` relative to
the working directory of the process). The directory is created on start. Nothing is stored in a database or sent anywhere.

```
<stateDir>/
  audit.jsonl                 append-only event log (JSON Lines)
  plans/<planId>.json         one file per prepared plan
  approvals/<planId>.json     one file per approval request
```

Treat the directory like the signing key: anyone who can write to it can approve payouts (see
[Threat model](../security/threat-model.md)).

## `audit.jsonl`

One JSON object per line, appended with `appendFileSync` flag `a`. Each line has `ts` (ISO 8601 UTC time from the system
clock) and `type`, plus the fields below. Before writing, the whole serialised line is passed through `redact`, so
JWT-shaped (`eyJ...`) and secret-seed-shaped (`S` + 55 base32 characters) substrings never reach the file. The log is
append-only by convention: nothing in the code edits or truncates it, but the file itself is not signed or hash-chained and
can be edited by anyone with write access (hash chaining is a [Wave issue](../wave-issues.md)).

### Audit events

| `type` | Written when | Fields besides `ts` and `type` |
|---|---|---|
| `payout_prepared` | `egress_prepare_payout` evaluated the policy | `anchor`, `receiverId`, `assetCode`, `amount`, `allowed`, `reasons`. `allowed` is the **policy** verdict; a request the anchor limits later deny is still logged with `allowed: true` |
| `payout_denied` | The policy denied a plan at execution time | `planId`, `reasons` |
| `approval_requested` | An above-threshold plan was executed and the approval is still pending | `planId`, `summary` (written on every such attempt) |
| `payout_rejected` | A rejected plan was executed | `planId` |
| `approval_granted` | An approved plan is being executed | `planId` |
| `payout_created` | The SEP-31 transaction exists at the anchor | `planId`, `anchor`, `transactionId` |
| `payout_submitted` | Immediately after `payout_created`, before the Stellar payment | `planId`, `anchor`, `receiverId`, `assetCode`, `amount`, `transactionId` |
| `payout_paid` | The Stellar payment was accepted by Horizon | `planId`, `transactionId`, `stellarTransactionHash` |
| `payout_pay_failed` | The Stellar payment threw | `planId`, `transactionId`, `error` |
| `payout_customer_info_needed` | The anchor answered `customer_info_needed` | `planId`, `customerType` |
| `payout_transaction_info_needed` | The anchor answered `transaction_info_needed` | `planId` |
| `payout_status_checked` | `egress_payout_status` read a status | `transactionId`, `status` |

Real excerpt (a 100 USDC payout, redacted ids shortened):

```
{"ts":"2026-12-31T00:53:49.346Z","type":"payout_prepared","anchor":"127.0.0.1:52191","receiverId":"acme","assetCode":"USDC","amount":"100","allowed":true,"reasons":[]}
{"ts":"2026-12-31T00:53:49.551Z","type":"payout_created","planId":"<uuid>","anchor":"127.0.0.1:52191","transactionId":"tx-1"}
{"ts":"2026-12-31T00:53:49.563Z","type":"payout_submitted","planId":"<uuid>","anchor":"127.0.0.1:52191","receiverId":"acme","assetCode":"USDC","amount":"100","transactionId":"tx-1"}
{"ts":"2026-12-31T00:53:49.720Z","type":"payout_paid","planId":"<uuid>","transactionId":"tx-1","stellarTransactionHash":"<64 hex>"}
```

### How the log is used by the server

- **Caps.** `AuditLog.spent(assetCode, now)` sums `amount` over entries with `type === "payout_submitted"` and the same
  `assetCode`, counting an entry toward `monthly` if its `ts` is at or after 00:00 UTC on the first day of the current UTC
  month, and toward `daily` if at or after 00:00 UTC today. The sum spans all anchors and receivers that use that asset code.
  The check compares the sum plus the new amount with the cap.
- **Single execution.** A plan is "already executed" when a `payout_submitted` entry carries its `planId`.
- **Status lookups.** `egress_payout_status` only answers for ids that appear in a `payout_created` entry.

Consequences worth knowing:

1. Deleting or editing `audit.jsonl` resets the caps and the single-execution guard. Back it up and restrict write access.
2. A payout counts toward the caps from `payout_submitted`, even if the Stellar payment then fails (`payout_pay_failed`) and
   even if the anchor later refunds.
3. The log's timestamps come from the system clock at write time.
4. Reading is done by loading the whole file for every cap check and status lookup, which is fine for thousands of lines and
   is not designed for very large logs.

### Reading the log

```sh
# every event of one plan
grep '"planId":"<planId>"' "$EGRESS_STATE_DIR/audit.jsonl"
# total submitted today (UTC) with jq
jq -r 'select(.type=="payout_submitted" and (.ts|startswith("2026-12-31"))) | .amount' "$EGRESS_STATE_DIR/audit.jsonl"
```

(`jq` is a separate tool and is not required by Egress.)

## `plans/<planId>.json`

Written by `egress_prepare_payout` for allowed requests, pretty-printed JSON with two-space indentation. Fields: `id`,
`createdAt`, `expiresAt`, `anchor`, `receiverId`, `assetCode`, `assetIssuer?`, `amount`, `destinationAsset?`,
`fundingMethod?`, `indicativePrice?`, `anchorLimits?`. The file name equals `id` (a UUID); only `A-Za-z0-9-` is accepted as an
id, which prevents path traversal such as `../x`.

Plans are never deleted by the server. Executing a plan does not modify its file; "executed" is derived from the audit log.
Execution uses the plan's content, so a plan file edited between prepare and execute changes what is paid, subject to the
policy re-check at execution time (caps, allowlists and the approval threshold still apply to the edited values).

## `approvals/<planId>.json`

Created the first time an above-threshold plan is executed:

```json
{
  "id": "<planId>",
  "status": "pending",
  "planHash": "<sha256 hex of JSON.stringify(plan)>",
  "summary": "Pay 300 USDC to receiver acme via <anchor>",
  "createdAt": "2026-12-31T00:53:49.747Z"
}
```

`egress-mcp approve|reject` changes `status` to `approved` or `rejected` and adds `decidedAt`. Rules enforced by the code:

- Only `pending` records can be decided; a second decision fails with `approval <id> is already <status>`.
- `request` is idempotent: asking again returns the existing record unchanged.
- At execution, the server recomputes the SHA-256 of the plan and compares it with `planHash`; a mismatch raises
  `approval record does not match this plan`. Editing the plan file **after** the approval request was created therefore
  invalidates the approval. The hash covers the plan as the server read it, in its stored key order.
- A rejected plan returns `denied` with `a human rejected this payout` and writes `payout_rejected`.
- Approvals do not expire on their own, but the plan does (30 minutes by default). An approved plan whose plan has expired
  fails with `plan <id> expired; prepare a new one`, and a new plan needs a new approval.

Approval ids are restricted to `A-Za-z0-9-`.

## Backup and retention

The server never prunes anything. Keep `audit.jsonl` as long as your record-keeping requires, and note that deleting it
resets the caps. Plans and approvals can be archived after their plans expire, but keep them if you want to review what was
approved.
