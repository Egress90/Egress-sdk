# Policy file

YAML, loaded from `EGRESS_POLICY`. See `policy.example.yaml` in Egress-mcp.

| Field | Required | Meaning |
|---|---|---|
| `network.passphrase`, `network.horizonUrl` | no | Default: Stellar testnet. The public network passphrase is refused |
| `anchors[].domain` | yes | Receiving anchor home domain |
| `anchors[].asset.code`, `.issuer` | yes / no | The Stellar asset sent. Without `issuer`, it is read from the anchor's `stellar.toml` |
| `anchors[].senderCustomerId` / `senderFields` | no | The business's own SEP-12 record with the anchor |
| `limits.perPayout.<CODE>` | yes, per anchor asset | Largest single payout. Missing means the policy fails to load |
| `limits.daily.<CODE>`, `limits.monthly.<CODE>` | no | UTC day and month caps, counted from the audit log |
| `limits.approvalAbove.<CODE>` | no | Payouts above this wait for a human |
| `receivers[].id` | yes | Name the agent uses |
| `receivers[].anchor` | yes | Must match an `anchors[].domain` |
| `receivers[].customerId` or `fields` | one of them | Existing SEP-12 id, or SEP-9 fields registered on first payout |
| `receivers[].destinationAsset`, `fundingMethod` | no | Currency to pay out in (SEP-38 format) and delivery method |

Order of checks: amount format, anchor, asset, receiver, per-payout cap, daily cap, monthly cap, then the approval
threshold. Prepare also checks the anchor's `min_amount`, `max_amount` and funding methods.
