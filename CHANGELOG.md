# Changelog

## 0.1.0 (unreleased)

- SEP-1 discovery, SEP-10 authentication (challenge verified against the anchor's signing key).
- SEP-31 info, create, get, update; `pending_customer_info_update` and `pending_transaction_info_update` statuses.
- SEP-12 `getCustomer` / `putCustomer`; SEP-38 firm quotes and indicative prices.
- Classic payment with the anchor's memo; strkey validation; `W...` destinations refused.
- `EgressClient` high-level client, typed errors (`CustomerInfoNeededError`, `TransactionInfoNeededError`).
- Tests against local mock anchor and Horizon servers; opt-in read-only testnet check.
- Documentation: GitBook-compatible `docs/` with quick start, concepts and worked numbers, guides per reader, SDK and MCP references, threat model, compatibility, limitations, FAQ, troubleshooting and developer guide.
