# Client setup

> This page covers the [Egress-mcp](https://github.com/Egress90/Egress-mcp) repository. File paths and commands on it refer to that repository.

How to connect an MCP host (the application that runs your agent) to the Egress MCP server. The server speaks the MCP **stdio**
transport only: the host starts it as a child process and exchanges JSON-RPC messages over standard input and output.

## Checklist before connecting

1. Both repositories built (`npm run build` in `Egress-sdk`, then in `Egress-mcp`); `dist/bin.js` exists.
2. A policy file, validated by starting the server once by hand (see below).
3. A dedicated **testnet** key funded for your tests.
4. Absolute paths for the policy file and the state directory.

## Validate the policy by hand

```sh
EGRESS_POLICY=/absolute/path/policy.yaml \
EGRESS_SENDER_SECRET=S... \
EGRESS_STATE_DIR=/absolute/path/egress-state \
node /absolute/path/Egress-mcp/dist/bin.js
```

If the policy is invalid the process exits with a stack trace that names the field, for example
`limits.perPayout.USDC: Invalid input: expected string, received number`; see [Policy file](../reference/policy.md#validation-messages-you-can-get).
If it is valid you see `egress-mcp ready on stdio` on stderr and the process waits for input. Stop it with Ctrl+C.

## Host configuration

Most hosts accept a JSON object that names the command, its arguments and its environment:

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

The file location and the exact key names depend on the host; use the host's documentation for where to put it. On Windows, use
forward slashes or doubled backslashes in JSON (`"D:/tools/Egress-mcp/dist/bin.js"`).

Notes:

- Use absolute paths. Hosts start servers from a working directory you do not control, and a relative `EGRESS_POLICY` or
  `EGRESS_STATE_DIR` is the most common cause of "file not found" and of approvals that "do not show up".
- The key sits in the host configuration. Keep that file out of version control and readable only by you. The development signer
  is not meant for production; an embedder can supply a KMS-backed `Signer` (see [Guide for embedders](../guides/embedding.md)).
- After you edit the policy, restart the server (reload or restart the host connection); the policy is read once at startup.
- If the host cannot start the server, run the same command by hand with the same environment and read stderr.

## Confirm the connection

Ask the agent to call `egress_list_corridors`. You should see your anchors, receiver ids and labels, and the `caps`. Compare
the caps with your policy file line by line: a misspelled optional key is ignored silently, and this is the quickest way to see
what was actually loaded. For each anchor, `anchorInfo` shows what the anchor's SEP-31 `/info` says about your asset; if it is
absent the anchor does not list the asset and payouts will be denied.

## The approval side

Give the person who approves payouts the same `EGRESS_STATE_DIR`:

```sh
export EGRESS_STATE_DIR=/absolute/path/to/egress-state
node /absolute/path/Egress-mcp/dist/bin.js approvals
node /absolute/path/Egress-mcp/dist/bin.js approve <planId>
```

Only the state directory is needed for these commands; they do not read the policy or the key. If you installed the package so that
`egress-mcp` is on the `PATH`, use that name instead of `node .../dist/bin.js`.

## Giving the agent instructions

Add the rules from the [Guide for agent builders](../guides/agent-builders.md#3-writing-the-agents-instructions) to the agent's
instructions: use only listed receivers, always prepare before executing, stop at `approval_required`, never retry an execute
error automatically.

## Security notes for the host

- The agent host must not give the agent any tool that can write the state directory or read the policy and key; anything that
  can write the state directory can approve a payout.
- Run the server under a dedicated account if you can.
- One server per state directory. Do not configure two hosts to start two servers on the same directory.

The full list is in the [Threat model](../security/threat-model.md#hardening-checklist-for-a-deployment).
