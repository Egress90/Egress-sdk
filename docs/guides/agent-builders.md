# Agent builders: pay through the MCP server

The MCP server gives an agent five tools and keeps the limits outside the agent's control.

1. A human writes the policy file: allowlisted anchors, receivers, caps and the approval threshold.
2. The agent calls `egress_list_corridors` to see what is allowed, then `egress_prepare_payout` with a receiver id and amount.
3. `egress_prepare_payout` returns a plan without paying. If `requiresApproval` is true, a human runs `egress-mcp approve <planId>`.
4. The agent calls `egress_execute_payout` with the plan id. The policy is checked again, then the payout is created, paid and logged.
5. The agent polls `egress_payout_status`. If the anchor needs more information, the result says so and a human acts.

The agent never provides bank details or receiver data, never sees keys, and cannot raise a cap or skip approval.

Setup and the client configuration are in the Egress-mcp README.
