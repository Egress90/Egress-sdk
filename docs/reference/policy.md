# Policy file reference

The policy is a YAML file that humans write and the MCP server loads **once, at startup**, from the path in `EGRESS_POLICY`.
Changing the file has no effect until the server restarts. The agent can neither read nor modify it; it only sees its
effects through the tools. The file is validated with a zod schema (`PolicySchema`); a file that fails validation stops the
server from starting.

Copy `policy.example.yaml` from the Egress-mcp repository to `policy.yaml` (which `.gitignore` excludes) and edit it.

## Complete example

```yaml
network:
  passphrase: "Test SDF Network ; September 2015"
  horizonUrl: "https://horizon-testnet.stellar.org"

anchors:
  - domain: testanchor.stellar.org
    asset:
      code: USDC
      issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
    # senderCustomerId: "<id from the anchor>"
    # senderFields:
    #   organization.name: "Example Ltd"

limits:
  perPayout:     { USDC: "500" }
  daily:         { USDC: "1000" }
  monthly:       { USDC: "5000" }
  approvalAbove: { USDC: "200" }

receivers:
  - id: acme-supplier
    label: Acme Supplies Ltd
    anchor: testanchor.stellar.org
    fields:
      first_name: "Replace"
      last_name: "Me"
      email_address: "accounts@example.com"
    # customerId: "<id from the anchor>"
    # destinationAsset: "iso4217:NGN"
    # fundingMethod: "SEPA"
```

## Top-level fields

| Field | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `network` | object | no | testnet | Network settings |
| `anchors` | list, at least 1 | yes | | Allowlisted receiving anchors and the asset sent to each |
| `limits` | object | no, but see below | none | Caps and the approval threshold |
| `receivers` | list, at least 1 | yes | | Allowlisted payout recipients |

Unknown keys are **ignored silently** (zod's default). A misspelled key, for example `approvalabove` instead of
`approvalAbove`, produces no error and the setting does not take effect (verified: the file loaded and the limits object
contained only `perPayout`). After editing, compare what the server reports with `egress_list_corridors`, whose `caps` show
the values that were actually loaded.

## `network`

| Field | Type | Default | Constraints |
|---|---|---|---|
| `passphrase` | string | `Test SDF Network ; September 2015` | If it equals the public network passphrase (`Public Global Stellar Network ; September 2015`) loading fails with `Mainnet is not enabled in this release: use the testnet or a local network`. Any other string is accepted, which allows local networks |
| `horizonUrl` | string (URL) | `https://horizon-testnet.stellar.org` | Must parse as a URL (`network.horizonUrl: Invalid URL` otherwise). `http:` is allowed for local networks |

## `anchors[]`

| Field | Type | Required | Meaning |
|---|---|---|---|
| `domain` | string, non-empty | yes | The anchor's home domain, used to fetch `stellar.toml`. Other fields refer to it by this exact string. For a local test anchor use `127.0.0.1:<port>` (plain HTTP is used for `localhost` and `127.0.0.1`) |
| `asset.code` | string, non-empty | yes | The Stellar asset sent to this anchor. Caps are keyed by this code |
| `asset.issuer` | string | no | Issuer account of the asset. If omitted it is read from the anchor's `stellar.toml` `[[CURRENCIES]]` entry with the same code. If neither is found, `egress_prepare_payout` denies with `no issuer known for <code>; set anchors[].asset.issuer`, except for the codes `XLM` and `native`. With no issuer the payment is made in the native asset. The issuer is not checked for format at load time |
| `senderCustomerId` | string | no | The business's own SEP-12 customer id at this anchor. Sent as `sender_id` |
| `senderFields` | map string to string or number | no | SEP-9 fields registered with the anchor (`PUT /customer`) to obtain a sender id when `senderCustomerId` is not set. Sent on every payout |

Each anchor has exactly one asset. To pay two assets through one anchor, you cannot list the domain twice with different
assets in a useful way: the receiver's `anchor` field matches the first list entry with that domain. Use one asset per
anchor domain.

## `limits`

Each of the four sub-objects maps an **asset code** to a **decimal string**. The strings must match
`^\d+(\.\d{1,7})?$` and, because they are strings, must be quoted in YAML: `USDC: 500` (a number) fails with
`limits.perPayout.USDC: Invalid input: expected string, received number`.

| Field | Meaning | Comparison |
|---|---|---|
| `perPayout` | Largest single payout. **Required for the asset of every anchor**, otherwise loading fails with `limits.perPayout.<CODE> is required (the policy fails closed without a cap)` | `amount > cap` is denied; equal is allowed |
| `daily` | Total submitted since 00:00 UTC today, plus this payout | `spent + amount > cap` is denied; equal is allowed |
| `monthly` | Total submitted since 00:00 UTC on the first of this month, plus this payout | same |
| `approvalAbove` | Payouts strictly above this need human approval | `amount > threshold` requires approval; equal does not |

Notes:

- Caps are per **asset code across all anchors**: two anchors that both send `USDC` share one daily total, because spend is
  counted by `assetCode` in the audit log.
- `perPayout` set to `"0"` loads, and then denies every payout (`amount exceeds the per-payout cap of 0 USDC`).
- Codes are case sensitive: `usdc` in `limits` does not satisfy an anchor asset `USDC`.
- Keys in `limits` for codes that no anchor uses are accepted and ignored.
- Without `daily` or `monthly` there is no such cap; only `perPayout` is mandatory. Without `approvalAbove` no payout needs
  approval. If you want human review of everything, set `approvalAbove` to `"0"`, which makes every payout above zero
  require approval.

## `receivers[]`

| Field | Type | Required | Constraints and meaning |
|---|---|---|---|
| `id` | string | yes | Matches `^[A-Za-z0-9_.-]+$` (letters, digits, `_`, `.`, `-`). The name the agent uses. Keep ids unique across the whole file: duplicates are accepted by the schema, but lookups use the first match |
| `label` | string | no | Human-readable name shown to the agent in `egress_list_corridors` |
| `anchor` | string | yes | Must equal one `anchors[].domain`; otherwise loading fails with `receiver <id> references unknown anchor <anchor>` |
| `customerId` | string | one of `customerId` or `fields` | An existing SEP-12 customer id at the anchor. Used as `receiver_id` |
| `fields` | map string to string or number | one of the two | SEP-9 fields (`first_name`, `last_name`, `email_address`, `bank_account_number`, ...) taken from your own records. Registered with `PUT /customer` on every payout of this receiver when no `customerId` is set. If neither is present loading fails with `receiver <id> needs customerId or fields` |
| `destinationAsset` | string | no | SEP-38 asset identification the receiver is paid in, for example `iso4217:NGN`. Enables quotes (`egress_get_quote`, an `indicativePrice` in plans and a firm quote at execution) |
| `fundingMethod` | string | no | Delivery or funding method named by the anchor (for example `SEPA`). Checked against `funding_methods` in `/info` at prepare time; sent as `funding_method` in the SEP-31 transaction and as `buy_delivery_method` in quotes |

If both `customerId` and `fields` are present, `customerId` is used and `fields` are not sent.

The agent never supplies bank details, names or addresses. If an anchor asks for more data (`customer_info_needed`), a human
adds fields here and restarts the server.

## Validation messages you can get

| Message | Cause |
|---|---|
| `anchors: Too small: expected array to have >=1 items` (and the same for `receivers`) | An empty or missing list |
| `receiver <id> references unknown anchor <anchor>` | `receivers[].anchor` matches no `anchors[].domain` |
| `receiver <id> needs customerId or fields` | Neither given |
| `limits.perPayout.<CODE> is required (the policy fails closed without a cap)` | An anchor asset without a `perPayout` cap |
| `limits.perPayout.USDC: positive decimal with at most 7 decimal places` | A cap such as `"5e2"` |
| `receivers.0.id: Invalid string: must match pattern /^[A-Za-z0-9_.-]+$/` | An id with a space or slash |
| `network.horizonUrl: Invalid URL` | Not a URL |
| `Mainnet is not enabled in this release: use the testnet or a local network` | Public network passphrase |
| `Invalid input: expected object, received null` | Empty file |
| a YAML parse error with line and column | Invalid YAML |

## How a request is evaluated

`evaluate(policy, request, spent)` is a pure function. It collects reasons in this order: amount greater than zero; anchor
allowlisted; asset equals the anchor's asset; receiver allowlisted and registered with this anchor; a `perPayout` cap
exists; amount within `perPayout`; within `daily` (with spend so far); within `monthly`. `requiresApproval` is computed
separately from `approvalAbove`. An amount that cannot be parsed returns immediately. Worked examples with real outputs are
in [Worked numbers](../concepts/worked-numbers.md).

The check runs twice: when a plan is prepared and again, with the spend recorded by then, when it is executed. The
executing check uses the **plan's** anchor, receiver, asset and amount against the **loaded** policy.

## Programmatic use

The policy API is exported from `@egress90/mcp`: `PolicySchema`, `parsePolicy(text)`, `loadPolicy(path)`, `evaluate`,
`DEFAULT_HORIZON` and the types `Policy`, `PayoutRequest`, `SpendTotals` and `Verdict`. See the
[MCP tools reference](mcp-tools.md) for how the tools use them and [State files](state-files.md) for how spend is computed.

## Operating advice

- Treat the file like a payment authorisation: store it where only operators can write, review changes, keep it out of
  version control if it holds real receiver data (`policy.yaml` is already in `.gitignore`).
- Set `senderCustomerId` and `customerId` when the anchor has given you the ids, to avoid sending the same fields on every
  payout. The server does not log or display the ids it receives from `PUT /customer`, so obtain them from the anchor.
- Start with small `perPayout` and `daily` caps and a low `approvalAbove`, and raise them as you gain confidence.
