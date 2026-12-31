# MCP server: command line and environment

The package `@egress90/mcp` installs one executable, `egress-mcp` (`dist/bin.js`). Until the package is published you run
it as `node /path/to/Egress-mcp/dist/bin.js` (or `npm start`, which is `node dist/bin.js`). The same executable is the MCP
server and the approval CLI.

## Commands

```
egress-mcp [serve]
egress-mcp approvals
egress-mcp approve <id>
egress-mcp reject <id>
```

| Command | What it does | Exit code |
|---|---|---|
| (none) or `serve` | Loads the policy, creates the signer, starts the MCP server on stdio and prints `egress-mcp ready on stdio` to **stderr**. Runs until the client closes the pipe | 0 normally; 2 if `EGRESS_POLICY` is unset; 1 on an uncaught error (invalid policy, missing or invalid secret key) |
| `approvals` | Prints every approval request, one per line, tab-separated: `<id>`, `<status>`, `<summary>`. No header. Prints nothing if there are none | 0 |
| `approve <id>` | Marks a `pending` request `approved` and prints `<id>: approved (<summary>)` | 0; 2 without an id; 1 if unknown or already decided |
| `reject <id>` | Marks a `pending` request `rejected` and prints `<id>: rejected (<summary>)` | same |
| anything else | Prints the usage text to stderr | 2 |

Usage text (captured):

```
Usage: egress-mcp [serve] | approvals | approve <id> | reject <id>
Env: EGRESS_POLICY (path to policy yaml), EGRESS_SENDER_SECRET, EGRESS_STATE_DIR
```

The approval commands read only `EGRESS_STATE_DIR` (they do not need the policy or the secret key). They must use **the same
state directory as the server**: the server writes requests to `<stateDir>/approvals`, and the CLI reads the same place.
Because the default is the relative path `.egress`, a server started by an MCP client from one working directory and a CLI
run from another look at different directories. Set `EGRESS_STATE_DIR` to an absolute path in both places.

Failures print an uncaught-exception stack trace rather than a tidy message. Example for an unknown id:

```
Error: no approval request nope
    at ApprovalStore.decide (file:///.../Egress-mcp/dist/approval.js:34:19)
```

Typical approval session:

```sh
$ egress-mcp approvals
5b1c0f1e-....   pending   Pay 300 USDC to receiver acme via testanchor.stellar.org
$ cat "$EGRESS_STATE_DIR/plans/5b1c0f1e-....json"     # read the full plan before deciding
$ egress-mcp approve 5b1c0f1e-....
5b1c0f1e-....: approved (Pay 300 USDC to receiver acme via testanchor.stellar.org)
```

The summary shows amount, asset, receiver id and anchor. The plan file shows everything else (issuer, destination asset,
funding method, anchor limits, expiry).

## Environment variables

| Variable | Used by | Required | Default | Meaning |
|---|---|---|---|---|
| `EGRESS_POLICY` | `serve` | yes | none | Path to the policy YAML ([reference](policy.md)). Relative paths are resolved from the working directory |
| `EGRESS_SENDER_SECRET` | `serve` | yes | none | Testnet secret seed (`S...`) of the business account. Read once at startup by `signerFromEnv`. An invalid value stops the server with the Stellar SDK's error (for example `invalid encoded string length: expected 56, got 7`) |
| `EGRESS_STATE_DIR` | `serve`, `approvals`, `approve`, `reject` | no | `.egress` | Directory for `audit.jsonl`, `plans/` and `approvals/`. Created if missing |

The server reads no other environment variables and does not load `.env` files. `.env.example` in the repository lists the
three names for convenience; export them yourself or set them in your MCP client's configuration.

## Connecting an MCP client

The server speaks the MCP stdio transport. Any MCP host that can launch a local command can use it. The configuration
shape used by common hosts (a `mcpServers` object with `command`, `args` and `env`) is:

```json
{
  "mcpServers": {
    "egress": {
      "command": "node",
      "args": ["/absolute/path/to/Egress-mcp/dist/bin.js"],
      "env": {
        "EGRESS_POLICY": "/absolute/path/to/policy.yaml",
        "EGRESS_SENDER_SECRET": "S...",
        "EGRESS_STATE_DIR": "/absolute/path/to/egress-state"
      }
    }
  }
}
```

Where that JSON goes depends on the host; consult your host's documentation. Use absolute paths for all three values. Hosts
often start servers from a working directory you do not control, which is the usual reason `EGRESS_POLICY` or the state
directory is "not found". Keep the secret key out of version-controlled configuration files.

stdout is reserved for the MCP protocol. All diagnostics go to stderr; the only line the server prints by itself is
`egress-mcp ready on stdio`.

## What a client sees on connect

Captured from a real stdio session:

```
serverInfo: {"name":"egress-mcp","version":"0.1.0"}
capabilities: {"tools":{"listChanged":true}}
tools: egress_list_corridors, egress_get_quote, egress_prepare_payout, egress_execute_payout, egress_payout_status
```

The server version string comes from a default argument of `createServer` (`"0.1.0"`) and is not read from `package.json`.

## Using the server as a library

`@egress90/mcp` exports everything needed to embed the service without the CLI: `EgressService` (and its options),
`createServer(service, version?)`, `parsePolicy`, `loadPolicy`, `evaluate`, `AuditLog`, `ApprovalStore`, `hashPlan`,
`toStroops`, `fromStroops`, `signerFromEnv` and the types `Plan`, `PrepareResult`, `ExecuteResult`, `AnchorClient`,
`ServiceOptions`, `Policy`, `Verdict`. `createServer` returns an `McpServer` you can connect to any transport the MCP
TypeScript SDK supports; the packaged binary uses only stdio.

```ts
const service = new EgressService({
  policy: loadPolicy("/etc/egress/policy.yaml"),
  signer: myKmsSigner,                 // any object implementing the SDK's Signer interface
  stateDir: "/var/lib/egress",
  planTtlMinutes: 15,                  // optional, default 30
});
const server = createServer(service);
await server.connect(myTransport);
```

`ServiceOptions` has `policy`, `signer`, `stateDir`, and the optional `clientFor(anchorDomain)` (supply your own
`AnchorClient`, used by tests), `planTtlMinutes` and `now`. `planTtlMinutes` is available only through this API; the CLI
has no flag or variable for it.
