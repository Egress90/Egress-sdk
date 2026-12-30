# Setup and environment

```sh
git clone https://github.com/Egress90/Egress-sdk && cd Egress-sdk
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

| Variable | Used by | Purpose |
|---|---|---|
| `EGRESS_SENDER_SECRET` | example, MCP server | Testnet secret key |
| `EGRESS_ANCHOR_DOMAIN`, `HORIZON_URL` | example | Anchor and Horizon |
| `EGRESS_TESTNET=1` | `npm run test:testnet` | Enables the read-only testnet check |
| `EGRESS_POLICY`, `EGRESS_STATE_DIR` | MCP server | Policy file and state directory |

The MCP server depends on the SDK through `file:../Egress-sdk` until the SDK is on npm: clone both side by side
and build the SDK first.
