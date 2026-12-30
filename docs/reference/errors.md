# Errors and statuses

| Error | When |
|---|---|
| `EgressError` (`code`) | Base class |
| `AnchorHttpError` | The anchor answered non-2xx |
| `CustomerInfoNeededError` | 400 `customer_info_needed`; `customerType` is the SEP-12 type to use |
| `TransactionInfoNeededError` | 400 `transaction_info_needed`; `fields` lists what is missing |
| `AuthError` | SEP-10 challenge failed validation |
| `AddressError` | Bad destination, missing memo, or a destination that cannot be paid safely |
| `DiscoveryError` | `stellar.toml` lacks a field the flow needs |

SEP-31 statuses: `pending_sender`, `pending_stellar`, `pending_customer_info_update`,
`pending_transaction_info_update`, `pending_receiver`, `pending_external`, `completed`, `refunded`, `expired`, `error`.
`waitForStatus` returns on `completed`, `refunded`, `expired`, `error` and on the two `*_info_update` statuses.
