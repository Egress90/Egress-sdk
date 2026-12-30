# MCP tools

| Tool | Input | Result |
|---|---|---|
| `egress_list_corridors` | none | Per allowlisted anchor: SEP-31 `/info` for the asset, receivers, caps in force |
| `egress_get_quote` | `anchor`, `receiverId`, `amount`, `firm?` | SEP-38 indicative price, or a firm quote when `firm` is true. The receiver needs a `destinationAsset` |
| `egress_prepare_payout` | `anchor`, `receiverId`, `amount` | `{ allowed, requiresApproval, reasons, planId, plan }`. Never pays |
| `egress_execute_payout` | `planId` | `submitted`, `approval_required`, `denied`, `customer_info_needed` or `transaction_info_needed` |
| `egress_payout_status` | `transactionId` | Anchor status and, when needed, what a human must supply |

Plans expire after 30 minutes and can be executed once. Errors are returned as tool errors with secrets redacted.
