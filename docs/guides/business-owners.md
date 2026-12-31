# Guide for business and finance owners

This guide is for the person who is accountable for the money: the owner, finance lead or accounts-payable manager of a
business that wants an AI agent (or its own software) to pay suppliers, contractors or invoices in local currency through a
Stellar anchor. You do not need to write code to follow it; you will edit one YAML file, run two commands and read one log.

Status reminder: version 0.1.0, testnet and local networks only, not audited. Use it to evaluate and test the workflow. Do
not point it at real funds.

## What you are responsible for, and what the software does

| You (and the anchor) | Egress |
|---|---|
| Opening the business account with the receiving anchor and completing its KYB | Nothing: Egress never does identity checks or invents customer data |
| Deciding who may be paid, and in which currency | Enforces your list: only receivers you register can be paid |
| Deciding limits | Enforces per-payout, daily and monthly caps and an approval threshold before anything is signed |
| Approving large payouts | Holds them until you approve with a command |
| Compliance decisions (sanctions, purpose of payment, tax) | Nothing |
| Reconciling payments with your books | Writes an audit log with one line per step |

## Before you start: the checklist

1. **An anchor relationship.** Choose a receiving anchor that supports SEP-31 for the corridor you need and complete its
   onboarding as a business. The anchor tells you which asset to send (for example USDC), which fields it needs about the
   sending business and about each receiver, and what its minimum, maximum and fees are.
2. **A Stellar account for the business** that holds the asset the anchor accepts. For testing use a testnet account only.
   Ask your engineer to keep the secret key out of documents and chat; it is supplied to the server as the environment
   variable `EGRESS_SENDER_SECRET`.
3. **Receiver records from your own books.** For each supplier: the legal name and contact fields the anchor requires, and
   the bank or mobile money details if the anchor asks for them. These come from your vendor master, never from the agent.
4. **A decision on limits** (next section).
5. **A named approver** who will run the approval command and who can reach the state directory of the server.

## Deciding limits

The policy has four limits per asset. Fill this worksheet before editing the file.

| Limit | Question to answer | Example |
|---|---|---|
| `perPayout` (required) | What is the largest single invoice this agent may pay without anyone changing the policy? | `500` |
| `daily` | The most that may leave in one UTC day | `1000` |
| `monthly` | The most that may leave in one UTC month | `5000` |
| `approvalAbove` | Payouts strictly above this wait for a human | `200` |

Rules to remember (all from the code, with examples in [Worked numbers](../concepts/worked-numbers.md)):

- A payout exactly equal to a cap is allowed; one stroop (0.0000001) over is denied.
- `approvalAbove` is "strictly above": with `200`, a 200 payout goes through unattended and 200.0000001 waits for you.
- Days and months are UTC, not your local time zone.
- Every payout counts as soon as it is submitted, even if the anchor refunds it later. A refund does not give budget back.
- If you want to see every payout before it happens, set `approvalAbove` to `"0"`.
- Caps are per asset code across all anchors, so two anchors both sending USDC share one daily total.

A sequence with `perPayout 500`, `daily 1000`, `approvalAbove 200` (real output): 150 allowed; 300 allowed, needs approval;
500 allowed, needs approval; then 100 is denied because 950 was already spent today; 50 is allowed (total exactly 1000); 1 is
denied.

## Writing the policy

Your engineer can do the mechanics; you decide the content. Each receiver has an id the agent will use, a label for people,
the anchor it belongs to and the data the anchor needs:

```yaml
receivers:
  - id: acme-supplier
    label: Acme Supplies Ltd
    anchor: testanchor.stellar.org
    fields:
      first_name: "..."
      last_name: "..."
      email_address: "..."
```

When you pay a receiver, the server registers these fields with the anchor (SEP-12 `PUT /customer`) and the anchor returns a
customer id. The server does not show or log that id and sends the fields again on every payout. If the anchor gives you the
customer id through its own channel, you can set it as `customerId` in the receiver record and the fields are no longer sent.
The full field list is in the
[policy reference](../reference/policy.md). Two cautions:

- Quote amounts in YAML (`"500"`, not `500`); unquoted numbers are rejected.
- A misspelled key is ignored without an error. After every change restart the server and ask the agent (or your engineer) to
  run `egress_list_corridors` and confirm that the caps shown are the ones you intended.

## The daily routine

### Approving a payout

When a payout is above `approvalAbove`, the agent receives `approval_required`. You then:

```sh
export EGRESS_STATE_DIR=/absolute/path/to/egress-state      # the same directory the server uses
egress-mcp approvals                                        # lists pending requests
```

Each line is `<id>`, a tab, `pending` or the decision, a tab, and a summary such as
`Pay 300 USDC to receiver acme via testanchor.stellar.org`. Before deciding, open the plan file named after the id
(`<stateDir>/plans/<id>.json`) and check the amount, receiver, anchor, asset and issuer against the invoice. Then:

```sh
egress-mcp approve <id>      # or: egress-mcp reject <id>
```

A decision cannot be changed. After approval the agent asks the server to execute the plan again and the payout proceeds.
Plans expire 30 minutes after they were prepared; if you are too late the agent must prepare a new plan, and you approve
again.

### Reading the audit log

`<stateDir>/audit.jsonl` has one line per event: preparations (including denied ones with the reasons), approvals,
anchor-transaction creation, the moment a payout is submitted, the Stellar payment hash, failures and status checks. For a
month-end review, filter the `payout_submitted` lines (amount, receiver, anchor, anchor transaction id) and match them to
your invoices; `payout_paid` carries the Stellar transaction hash you can look up on a Stellar explorer. The
[state files reference](../reference/state-files.md#audit-events) lists every event.

Keep copies of the log. The server uses it to count your daily and monthly totals; losing or editing it changes the caps.

### Checking status

The agent can call `egress_payout_status`. If the anchor needs more information, the answer says
`pending_customer_info_update` or `pending_transaction_info_update` and includes the anchor's message. A human then deals with
the anchor (for example supplying a missing field on the receiver) and updates the policy.

## When something does not go to plan

| Situation | What it means | What to do |
|---|---|---|
| The agent says a payout is `denied` | The policy refused it; the `reasons` explain | Read the reason. If the request is legitimate, change the policy deliberately (and restart), not the agent's instructions |
| `customer_info_needed` | The anchor wants more data about the receiver or sender | Obtain it from your records, add it to the receiver `fields`, restart the server |
| A payment fails after the anchor transaction was created (audit shows `payout_pay_failed`) | The anchor has an open transaction waiting for funds; the plan cannot be retried and its amount still counts against your caps | Check the account balance and the error in the log, contact the anchor about the open transaction, then prepare a new plan |
| The plan expired | More than 30 minutes passed | Ask the agent to prepare again |
| The approver cannot see the request | The CLI and the server use different state directories | Set `EGRESS_STATE_DIR` to the same absolute path for both |

More cases are in [Troubleshooting](../project/troubleshooting.md).

## What to ask your engineer to confirm

- The policy file and the state directory are writable only by the operators and the server's own account.
- The agent host has no shell or file tools that can reach them.
- The server runs on the testnet passphrase (it refuses the public one) with a dedicated key.
- A backup of `audit.jsonl` exists.

For the detailed reviewer view see the [Guide for reviewers](reviewers.md) and the [Threat model](../security/threat-model.md).
