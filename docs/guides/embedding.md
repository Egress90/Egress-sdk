# Guide for embedders

> This page covers the [Egress-mcp](https://github.com/Egress90/Egress-mcp) repository. File paths and commands on it refer to that repository.

For developers who want the policy engine, approvals and audit log inside their own TypeScript process: a custom signer (KMS or
wallet), a different MCP transport, or direct calls without MCP at all. The packaged `egress-mcp` executable is only a thin
wrapper around the exports described here (`src/bin.ts`).

Everything is exported from the package root:

```ts
import {
  EgressService, createServer, loadPolicy, parsePolicy, evaluate, PolicySchema, DEFAULT_HORIZON,
  AuditLog, ApprovalStore, hashPlan, toStroops, fromStroops, signerFromEnv,
  type ServiceOptions, type AnchorClient, type Plan, type PrepareResult, type ExecuteResult,
  type Policy, type PayoutRequest, type SpendTotals, type Verdict, type AuditEntry, type ApprovalRecord,
} from "@egress90/mcp";
```

The package is ESM only and, until it is published, is consumed by path (`"@egress90/mcp": "file:../Egress-mcp"`) after
`npm run build`.

## Build the service

```ts
const service = new EgressService({
  policy: loadPolicy("/etc/egress/policy.yaml"),   // or parsePolicy(yamlText)
  signer: mySigner,                                // an object implementing the SDK's Signer interface
  stateDir: "/var/lib/egress",
  planTtlMinutes: 15,                              // optional, default 30
});
```

`ServiceOptions`:

| Option | Type | Default | Meaning |
|---|---|---|---|
| `policy` | `Policy` | required | A parsed policy. Validate with `parsePolicy`/`loadPolicy`; the service does not re-validate |
| `signer` | `Signer` | required | Signs the SEP-10 challenges and the payments. `signerFromEnv()` returns the development signer from `EGRESS_SENDER_SECRET` |
| `stateDir` | `string` | required | Directory for `audit.jsonl`, `plans/`, `approvals/`; created if missing |
| `clientFor` | `(domain: string) => AnchorClient` | builds an `EgressClient` per anchor | Supply your own anchor client, for example a stub in tests. `AnchorClient` is the subset of `EgressClient` the service uses: `anchorInfo`, `info`, `price`, `quote`, `putCustomer`, `createTransaction`, `payTransaction`, `transaction` |
| `planTtlMinutes` | `number` | `30` | How long a prepared plan stays executable |
| `now` | `() => Date` | `new Date()` | Clock used for plan creation, expiry and the spend windows. The audit log's own timestamps always come from the system clock |

When `clientFor` is not given, the service creates one `EgressClient` per allowlisted anchor, with the signer, the policy's
network passphrase (default testnet) and Horizon URL (default `https://horizon-testnet.stellar.org`), and the `http` scheme only
when the domain's host part is `localhost` or `127.0.0.1`.

## A custom signer

The `Signer` interface comes from the SDK: `publicKey(): string` and `signTransaction(xdr, networkPassphrase): Promise<string>`.
A KMS-backed implementation signs the transaction hash and attaches the signature; the pattern is shown in the
[SDK integrator guide](sdk-integrators.md#6-writing-your-own-signer)
(it was run and verified with a local key standing in for the KMS call). The account must be a `G...` account that has been
onboarded with the anchor.

## Use it over MCP with another transport

```ts
const server = createServer(service);        // McpServer with the five tools registered
await server.connect(transport);             // any transport from @modelcontextprotocol/sdk
```

`createServer(service, version = "0.1.0")` sets the server version reported to clients. The repository's tests connect it with
the SDK's in-memory transport; the packaged binary uses stdio. Other transports (for example HTTP) come from the MCP SDK and have
not been tested with this server, and the server has no authentication of its own, so put any network transport behind your own
authentication. Streamable HTTP with bearer authentication is a planned [Wave issue](https://github.com/Egress90/Egress-mcp/blob/main/docs/wave-issues.md).

## Use it without MCP

All behaviour lives in `EgressService`, so a non-MCP caller (a queue worker, a CLI) can call it directly:

```ts
const prep = await service.preparePayout({ anchor: "anchor.example.com", receiverId: "acme", amount: "50" });
if (!prep.allowed) throw new Error(prep.reasons.join("; "));
const result = await service.executePayout(prep.planId!);     // ExecuteResult union, see below
if (result.status === "approval_required") {
  // a human decides: service.approvals.decide(result.approvalId, "approved") or the CLI
}
const status = await service.payoutStatus(transactionId);
const corridors = await service.listCorridors();
const quote = await service.getQuote({ anchor, receiverId, amount: "100", firm: false });
```

| Method | Returns |
|---|---|
| `listCorridors()` | One entry per allowlisted anchor (see [MCP tools](../reference/mcp-tools.md#egress_list_corridors)) |
| `getQuote({ anchor, receiverId, amount, firm? })` | `{ firm: false, price }` or `{ firm: true, quote }` |
| `preparePayout({ anchor, receiverId, amount })` | `PrepareResult`: `{ planId?, allowed, requiresApproval, reasons, plan? }` |
| `executePayout(planId)` | `ExecuteResult`: `submitted`, `approval_required`, `denied`, `customer_info_needed` or `transaction_info_needed`. Throws for unknown, executed or expired plans and for anchor or network errors |
| `payoutStatus(transactionId)` | `{ transaction, needs? }`; throws `unknown transaction <id>` |
| `audit` (property) | An `AuditLog`: `append(type, data?, now?)`, `entries()`, `spent(assetCode, now?)` |
| `approvals` (property) | An `ApprovalStore`: `get`, `request`, `decide`, `list` |

`executePayout` calls are serialised per service instance. Do not create two services over the same state directory in
different processes (see [Limitations](../project/limitations.md)).

## Policy evaluation on its own

`evaluate(policy, request, spent)` is pure and synchronous. It is how you can unit test a policy without any network:

```ts
const policy = parsePolicy(yamlText);
const verdict = evaluate(
  policy,
  { anchor: "a.example", receiverId: "r1", assetCode: "USDC", amount: "300" },
  { daily: toStroops("800"), monthly: toStroops("800") },       // SpendTotals in stroops (bigint)
);
// verdict: { allowed: false, requiresApproval: true, reasons: ["daily cap of 1000 USDC would be exceeded (already 800)"] }
```

`toStroops` throws on anything but a positive decimal with at most seven decimal places; `fromStroops` formats a bigint back to
a string without trailing zeros.

## Testing your embedding

Use the repository's test helpers as a model: `test/anchor.ts` (mock anchor with stellar.toml, SEP-10, SEP-12, SEP-31, SEP-38)
and `test/horizon.ts` (Horizon stand-in). Pass `policy.network.horizonUrl` pointing at the stand-in and an anchor domain of
`127.0.0.1:<port>`. For logic-only tests, pass `clientFor` returning a stub that implements the eight `AnchorClient` methods,
and a fake `now` to move through time. The repository's own tests (`service.test.ts`) are the reference.

## Responsibilities that move to you

When you embed, you own the properties the packaged binary leaves to the operator: file permissions on the state directory, who
may call `approvals.decide`, process isolation, key handling and not exposing the service interface to the agent beyond the five
tools. The [threat model](../security/threat-model.md) lists what the service does and does not protect.
