# Architecture

SDK (`src/`): `toml.ts` (SEP-1), `auth.ts` (SEP-10), `kyc.ts` (SEP-12), `quote.ts` (SEP-38), `sep31.ts`, `pay.ts`,
`status.ts`, `address.ts`, `signer.ts`, `http.ts` (requests, redaction, HTTPS-only tokens), `client.ts` (`EgressClient`).

MCP server (`Egress-mcp/src/`): `policy.ts` (schema and the pure `evaluate`), `service.ts` (prepare and execute, plans,
caps, approvals), `server.ts` (tool registration), `audit.ts`, `approval.ts`, `signer.ts`, `bin.ts` (stdio server and
approval CLI).

Design rules: policy runs before anything is signed; the signer is an interface; nothing is read from the environment
inside the SDK; tests use local mock servers.
