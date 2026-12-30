# Finance and compliance reviewers

What to check before enabling payouts:

- **Policy file**: every receiver was added by a person; caps are per asset code; `approvalAbove` is set for amounts that need a second pair of eyes.
- **Audit log** (`.egress/audit.jsonl`): one JSON line per action (prepared, denied, approval requested or granted, created, submitted, paid, failed). Keys and tokens are redacted before writing.
- **Approvals**: stored as files in `.egress/approvals`; each is bound to a hash of the plan that was reviewed.
- **What the software does not do**: it does not verify identities, screen receivers or decide whether a payment is permitted. Those remain the business's and the anchor's responsibility.
- **Release status**: testnet and local networks only; the project is not audited.
