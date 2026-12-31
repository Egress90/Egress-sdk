# Configuration and environment variables

## The SDK reads no environment variables

`@egress90/sdk` takes all configuration as function arguments and `EgressClient` options (see
[EgressClient](sdk-client.md#constructor)). Nothing in `src/` reads `process.env`. The variables below are used only by the
example script, the opt-in test and the MCP server.

## Variables

| Variable | Read by | Required | Default | Meaning |
|---|---|---|---|---|
| `EGRESS_SENDER_SECRET` | `examples/pay-invoice.ts`; MCP server (`bin.ts`, through `signerFromEnv`) | yes, for those | none | Stellar **testnet** secret seed (`S` followed by 55 characters) of the business account that authenticates and pays. Never commit it; never use a mainnet key |
| `EGRESS_ANCHOR_DOMAIN` | `examples/pay-invoice.ts` | no | `testanchor.stellar.org` | Receiving anchor home domain |
| `HORIZON_URL` | `examples/pay-invoice.ts` | no | `https://horizon-testnet.stellar.org` | Horizon endpoint |
| `DRY_RUN` | `examples/pay-invoice.ts` | no | unset | Any non-empty value stops the example after creating the anchor transaction and printing its memo, before the Stellar payment |
| `EGRESS_TESTNET` | `test/testnet.test.ts` | no | unset | `1` (any non-empty value) enables the read-only testnet reference anchor tests; without it they are skipped |
| `EGRESS_POLICY` | MCP server | yes, to serve | none | Path to the policy YAML. A relative path is resolved against the working directory of the server process |
| `EGRESS_STATE_DIR` | MCP server and its approval CLI | no | `.egress` (relative to the working directory) | Directory for the audit log, plans and approvals |

`.env.example` in the SDK repository lists `EGRESS_SENDER_SECRET`, `EGRESS_ANCHOR_DOMAIN` and `HORIZON_URL` with empty or
default values; the MCP repository's `.env.example` lists `EGRESS_POLICY=./policy.yaml`, `EGRESS_SENDER_SECRET` and
`EGRESS_STATE_DIR=./.egress`. Neither file is loaded automatically: the code does not read `.env` files, so export the
variables in your shell or process manager.

Setting a variable:

```sh
# bash / Git Bash / zsh
export EGRESS_SENDER_SECRET=S...
```

```powershell
# PowerShell
$env:EGRESS_SENDER_SECRET = "S..."
```

## Network settings

| Setting | Where | Testnet value |
|---|---|---|
| Network passphrase | `EgressClient` option `networkPassphrase`; MCP policy `network.passphrase` | `Test SDF Network ; September 2015` (`Networks.TESTNET`) |
| Horizon | `EgressClient` option `horizonUrl`; MCP policy `network.horizonUrl` | `https://horizon-testnet.stellar.org` |
| Anchor | `EgressClient` option `domain`; MCP policy `anchors[].domain` | an anchor's home domain, for example `testanchor.stellar.org` |

The MCP server defaults to the testnet passphrase and `https://horizon-testnet.stellar.org` when the policy omits
`network`, and refuses `Public Global Stellar Network ; September 2015`.

## Local test servers

For local anchors and Horizon stand-ins, use `scheme: "http"` on `EgressClient` and a loopback host. The MCP server picks
`http` automatically when an anchor domain starts with `localhost` or `127.0.0.1` before the optional `:port`. Plain HTTP to
any other host is refused whenever a token would be sent.

## Files and ports

The SDK opens no listening ports and writes no files. The MCP server writes under its state directory (see
[State files](state-files.md)) and listens on standard input and output only.
