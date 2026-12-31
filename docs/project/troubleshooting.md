# Troubleshooting

Find the symptom, read the cause, apply the fix. Exact error texts are collected in [Errors and statuses](../reference/errors.md).

## Installing and building

| Symptom | Cause | Fix |
|---|---|---|
| `npm WARN EBADENGINE` for `@stellar/stellar-sdk` or `vitest` on Node 20 | Those dependencies declare Node 22.12 or later | Use Node 22.12 or later (see [Compatibility](compatibility.md)) |
| In Egress-mcp: an import or TypeScript error saying `@egress90/sdk` cannot be found | The SDK is a sibling checkout (`file:../Egress-sdk`) and its `dist/` is missing | `cd ../Egress-sdk && npm ci && npm run build`, then `npm ci` again in Egress-mcp |
| `npm ci` in Egress-mcp fails to find `../Egress-sdk` | The repositories are not side by side | Clone both into the same parent directory with the folder names `Egress-sdk` and `Egress-mcp` |
| `tsc` errors after pulling changes in the SDK | The MCP repository compiles against the SDK's built declarations | Rebuild the SDK (`npm run build`) |
| The first `npm test` takes minutes on a busy machine | Vitest's first import and transform pass is slow when the machine is loaded (one run took about 100 seconds, almost all of it import time; the tests themselves took about 2 seconds) | Wait; later runs are faster |
| `Top-level await is currently not supported with the "cjs" output format` when running a script with `tsx` | The script sits in a directory without `"type": "module"` | Put the script in the repository root (which has it) or name it `.mts` |

## Running the SDK

| Symptom | Cause | Fix |
|---|---|---|
| `TypeError: fetch failed` | The anchor host is unreachable, DNS fails, or you used `https` for a local HTTP server | Check the domain; for local test anchors use `scheme: "http"` |
| `DiscoveryError: stellar.toml of <domain> has no signingKey` (or `webAuthEndpoint`, `directPaymentServer`, `kycServer`, `anchorQuoteServer`) | The anchor does not publish that key, or the domain is wrong | Open `https://<domain>/.well-known/stellar.toml` and check; the anchor may not support that SEP |
| `AuthError: Invalid SEP-10 challenge: The transaction source account is not equal to the server's account` | The challenge is signed by a key other than `SIGNING_KEY` in `stellar.toml` | Do not bypass. Check that the domain is the real anchor and that its `stellar.toml` is current |
| `AuthError: Anchor challenge uses a different network passphrase` | Wrong `networkPassphrase` | Use `Networks.TESTNET` for the testnet |
| `EgressError ... Refusing to send a token over plain HTTP to <host>` (`INSECURE_URL`) | An endpoint from `stellar.toml` is `http:` on a non-loopback host | Use an anchor with HTTPS endpoints; for local tests use `127.0.0.1` or `localhost` |
| `AnchorHttpError` status 401 | The cached JWT expired | Create a new `EgressClient` |
| `AnchorHttpError` status 400 with a body that names a field | The anchor rejected the request | Read `error.body` |
| `CustomerInfoNeededError` | The anchor wants more receiver or sender data | `client.customer({ id, type: err.customerType })` lists the fields; add them from your records |
| `has no SEP-31 asset enabled in /info; use an anchor that enables one` (example script) | `GET /info` returned no enabled asset | Use another anchor or the local mock anchor |
| `AddressError: Contract (C...) destinations need a SAC transfer, not supported yet` / `Muxed contract (W...) ...` | The anchor returned a destination type the SDK cannot pay | Not supported in this release; contact the anchor, see the Wave issues |
| `EgressError ... TIMEOUT: Timed out waiting for the anchor's payment instructions` | `payTransaction` was called with only an id and the anchor did not provide `stellar_account_id` and memo in time | Check the transaction at the anchor; raise `instructionTimeoutMs` |
| Horizon error on submit (for example `tx_insufficient_balance`, `op_no_trust`, `tx_bad_seq`) | The account lacks the asset or a trustline, or the sequence number moved | Fund the account and add the trustline; for `tx_bad_seq` rebuild (call `payTransaction` again only after confirming the first attempt did not land) |
| `waitForStatus` returned but `status` is `pending_receiver` | The timeout elapsed (default ten minutes) | Call again, or poll on a schedule |
| `Invalid amount` / Horizon rejects the amount | More than 7 decimals, or a number in exponent form | Use a decimal string with at most 7 places |

## Running the MCP server

| Symptom | Cause | Fix |
|---|---|---|
| `Set EGRESS_POLICY to the path of your policy file (see policy.example.yaml)` | Variable unset in the host's `env` | Set it to an absolute path |
| `ENOENT: no such file or directory, open '<path>'` | Relative path resolved from the host's working directory | Use an absolute path |
| `Error: Set EGRESS_SENDER_SECRET to a testnet secret key (S...)` | Variable unset | Set it in the host's `env` (testnet key only) |
| `invalid encoded string length: expected 56, got <n>` | The value is not an `S...` seed | Fix the value; check for quotes or trailing whitespace |
| A `ZodError` with a path such as `limits.perPayout.USDC: Invalid input: expected string, received number` | Unquoted numbers in YAML | Quote amounts: `"500"` |
| `limits.perPayout.<CODE> is required (the policy fails closed without a cap)` | An anchor asset has no `perPayout` | Add it; the code is case sensitive |
| `receiver <id> references unknown anchor <domain>` | The receiver's `anchor` string differs from every `anchors[].domain` | Make them identical |
| `Mainnet is not enabled in this release` | The public network passphrase | Use the testnet passphrase or omit `network` |
| A limit or threshold has no effect | A misspelled key; unknown keys are ignored | Compare with the [policy reference](../reference/policy.md); verify with `egress_list_corridors` |
| The MCP host shows the server as failed to start | The server wrote an uncaught error to stderr | Run `node dist/bin.js` in a terminal with the same environment and read the output |
| Tool result `allowed: false` with `<anchor> does not accept <code> in SEP-31 /info` | The anchor does not list or enable the asset | Check `egress_list_corridors` (`anchorInfo`) and the anchor's documentation |
| `allowed: false` with `no issuer known for <code>; set anchors[].asset.issuer` | No issuer in the policy or in the anchor's `[[CURRENCIES]]` | Set `anchors[].asset.issuer` |
| `allowed: false` with `amount is below the anchor minimum of <n>` | Anchor limits | Use an amount in range |
| `egress_execute_payout` returns `approval_required` repeatedly | No approval decision yet | A human runs `egress-mcp approvals`, then `approve <planId>` |
| `egress-mcp approvals` lists nothing | Different state directory, or no above-threshold plan has been executed yet | Same absolute `EGRESS_STATE_DIR` for server and CLI |
| `approval record does not match this plan` | The plan or approval file was modified after the approval request | Treat as suspicious; prepare a new plan and approve it |
| `plan <id> was already executed` | The audit log has a `payout_submitted` entry for it | Single use; if you deleted the log, the guard is gone too |
| `plan <id> expired; prepare a new one` | Over 30 minutes since prepare | Prepare again |
| `unknown transaction <id>` | The id is not in this state directory's `payout_created` entries | Use the `transactionId` the server returned and the same state directory |
| Caps seem wrong after moving or deleting `audit.jsonl` | Caps are computed from that file | Restore the log; do not delete it |
| Daily cap resets at an unexpected time | Windows are UTC | Convert times to UTC |
| `payout_pay_failed` in the audit log | The Stellar payment failed after the anchor transaction was created | See the procedure below |

### Procedure after `payout_pay_failed`

1. Read the `error` field of the audit entry.
2. Check the sender account on Horizon for the balance, trustline and sequence number.
3. Check the anchor transaction (`transactionId` in the entry) with `egress_payout_status` or the anchor's own tooling: it
   will normally still be `pending_sender`.
4. Decide with the anchor whether to cancel or let it expire. The plan cannot be executed again and its amount remains
   counted against the caps until the day or month rolls over.
5. Only then prepare a new plan for the invoice.

## Local test anchor and quick-start scripts

| Symptom | Cause | Fix |
|---|---|---|
| The script does not exit after printing its output | A local server was not closed | Close the mock anchor and Horizon servers at the end of the script (the quick-start scripts do) |
| Different random hashes and ports on every run | Keys and ports are random | Expected |
| On Windows, `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)` after calling `process.exit()` while servers are closing | A libuv assertion at exit | Close servers and let the process end naturally instead of calling `process.exit()` |

## Getting help

Open an issue on [Egress-sdk](https://github.com/Egress90/Egress-sdk/issues) or
[Egress-mcp](https://github.com/Egress90/Egress-mcp/issues) with the command, the full error text, your Node.js version and
operating system. Remove secrets first. Security problems go to the private channel in [Security policy](security.md).
