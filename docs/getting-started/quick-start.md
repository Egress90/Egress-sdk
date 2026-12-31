# Quick start

This page takes you from a clean checkout to a working payout flow in about ten minutes, in three steps of increasing
realism:

1. Run the test suite (proves your toolchain works).
2. Run the whole SEP-1, SEP-10, SEP-12, SEP-31 flow against a **local** anchor that ships in the repository.
3. Talk to SDF's public **testnet reference anchor** (`testanchor.stellar.org`) without moving funds.

Everything below uses the Stellar testnet or local servers. Never use a mainnet key.

## Prerequisites

- Node.js 20 or later and npm. The outputs on this page were captured with Node.js 24.15.0 and npm 11.12.1 on Windows
  11. The dependencies declare newer engine ranges than the package itself; see [Compatibility](../project/compatibility.md).
- Git.

## 1. Install and verify

```sh
git clone https://github.com/Egress90/Egress-sdk
cd Egress-sdk
npm ci
npm run build
npm test
```

`npm test` runs `vitest run`. Expected result (timings vary):

```
 Test Files  3 passed | 1 skipped (4)
      Tests  20 passed | 2 skipped (22)
```

The two skipped tests are the opt-in testnet checks in `test/testnet.test.ts`. `npm run typecheck` also passes with no
output other than the command echo.

## 2. Run the full flow against a local anchor

The repository contains a mock anchor (`test/anchor.ts`) that serves `stellar.toml`, SEP-10 challenges (real challenge
transactions signed with a fresh key), SEP-12, SEP-31 and a status sequence. The script below uses it together with a
tiny Horizon stand-in, so no network is needed. Save it as `quickstart-local.ts` in the repository root:

```ts
import http from "node:http";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { EgressClient, keypairSigner } from "./src/index.js";
import { startMockAnchor } from "./test/anchor.js";

// A local anchor (stellar.toml, SEP-10, SEP-12, SEP-31) and a Horizon stand-in that serves one account.
const anchor = await startMockAnchor({ statuses: ["pending_stellar", "pending_receiver", "completed"] });
const business = Keypair.random();
const horizon = http.createServer((_req, res) => {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ id: business.publicKey(), account_id: business.publicKey(), sequence: "7", balances: [] }));
});
await new Promise<void>((resolve) => horizon.listen(0, "127.0.0.1", resolve));
const horizonUrl = `http://127.0.0.1:${(horizon.address() as { port: number }).port}`;

const egress = new EgressClient({
  domain: anchor.host,          // host:port of the local anchor
  scheme: "http",               // local anchors only; real anchors use the https default
  signer: keypairSigner(business),
  networkPassphrase: Networks.TESTNET,
  horizonUrl,
});

console.log("SEP-31 info:", JSON.stringify(await egress.info()));
const receiver = await egress.putCustomer({ first_name: "Ada", email_address: "ada@example.com" });
console.log("receiver:", receiver);
const created = await egress.createTransaction({ amount: "10", asset_code: "USDC", receiver_id: receiver.id });
console.log("created:", created.id, "memo:", created.stellar_memo);
const issuer = Keypair.random().publicKey(); // stand-in issuer; the dry run submits nothing
const paid = await egress.payTransaction(created, { code: "USDC", issuer }, "10", { dryRun: true });
console.log("dry run payment hash:", paid.hash);
const final = await egress.waitForStatus(created.id, {
  intervalMs: 50,
  onUpdate: (tx) => console.log("status:", tx.status),
});
console.log("final:", final.status);

horizon.close();
await anchor.close();
```

Run it with the repository's own `tsx` (a dev dependency):

```sh
npx tsx quickstart-local.ts
```

Captured output (the payment hash differs on every run because the keys are random):

```
SEP-31 info: {"receive":{"USDC":{"enabled":true,"min_amount":1,"max_amount":1000,"fee_fixed":1}}}
receiver: { id: 'cust-1' }
created: tx-1 memo: memo-tx-1
dry run payment hash: b4268c9676623d5fd3c6db67269ef1d269a79256404c272b7d1b582e87b792ed
status: pending_stellar
status: pending_receiver
status: completed
final: completed
```

What happened, in order: the client fetched `/.well-known/stellar.toml` from the anchor (SEP-1), asked for a SEP-10
challenge, verified it was signed by the anchor's `SIGNING_KEY`, signed it and exchanged it for a JWT, then used that JWT
for `GET /info`, `PUT /customer`, `POST /transactions` and `GET /transactions/:id`. The anchor recorded these requests
in this order: `GET /.well-known/stellar.toml`, `GET /auth`, `POST /auth`, `GET /sep31/info`, `PUT /sep12/customer`,
`POST /sep31/transactions`, then one `GET /sep31/transactions/tx-1` per poll (the first `GET /sep12/customer` was not
part of this script). `payTransaction` with `dryRun: true` built and signed the Stellar payment (exact amount, the
anchor's memo, destination from the anchor) and returned its hash without submitting it. `onUpdate` fired once per
status change.

Delete `quickstart-local.ts` when you are done; it is not part of the repository.

## 3. Talk to the testnet reference anchor (read-only)

SDF runs a public reference anchor at `testanchor.stellar.org`. The opt-in test discovers its endpoints, authenticates
with SEP-10 using a throwaway key generated inside the test, and reads SEP-31 `/info`. It moves no funds.

```sh
# bash / Git Bash
EGRESS_TESTNET=1 npm run test:testnet
```

```powershell
# PowerShell
$env:EGRESS_TESTNET = "1"; npm run test:testnet
```

Captured output on 2026-12-31:

```
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

On that date the reference anchor answered `GET /info` with `{ "receive": {} }`: no asset was enabled for SEP-31, so a
complete payout cannot be run against it. The same fact surfaces in the example script. With any funded or unfunded
testnet key:

```sh
export EGRESS_SENDER_SECRET=S...      # a TESTNET secret key; never a mainnet key
npm run example
```

Captured output with a throwaway key:

```
Error: testanchor.stellar.org has no SEP-31 asset enabled in /info; use an anchor that enables one
    at <anonymous> (.../examples/pay-invoice.ts:42:9)
```

That error is the example doing its job: it authenticated (SEP-10 worked), read `/info` and stopped because there is
nothing to pay into.

## 4. Running a real payout

A real payout needs things only you can supply:

1. An anchor that enables a SEP-31 receive asset and accepts your business as a sending customer. KYB happens with the
   anchor, outside Egress. Set `EGRESS_ANCHOR_DOMAIN` to that anchor's home domain.
2. A funded Stellar account whose secret key is `EGRESS_SENDER_SECRET`, holding the asset the anchor accepts (Friendbot
   funds XLM on testnet; the asset itself comes from the anchor or its issuer).
3. Receiver data from your own records. The example script contains placeholder SEP-9 fields (`first_name`, `last_name`,
   `email_address`) that you must replace; real anchors define which fields they require in `GET /customer`.

Then:

```sh
export EGRESS_SENDER_SECRET=S...
export EGRESS_ANCHOR_DOMAIN=anchor.example.com
DRY_RUN=1 npm run example   # creates the anchor transaction, prints the memo, stops before paying
npm run example             # also pays and polls until the status is terminal or needs information
```

`DRY_RUN=1` still creates the transaction at the anchor (`POST /transactions`) and registers the receiver
(`PUT /customer`); it only skips the Stellar payment.

## 5. Try the MCP server against the local anchor

The MCP server lives in [Egress-mcp](https://github.com/Egress90/Egress-mcp) and depends on this SDK through
`file:../Egress-sdk`, so clone both repositories side by side and build the SDK first:

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp && npm ci && npm run build && npm test
```

`npm test` in Egress-mcp reported `Test Files 2 passed (2)` and `Tests 19 passed (19)`. The tests drive the real server
through an in-memory MCP client against the same kind of local mock anchor. To watch an agent-style session, save this as
`quickstart-local.ts` in the `Egress-mcp` root and run it with the SDK repository's `tsx` (the MCP repository does not
install one):

```ts
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner } from "@egress90/sdk";
import { EgressService, createServer, parsePolicy } from "./src/index.js";
import { startMockAnchor } from "./test/anchor.js";
import { startHorizonStub } from "./test/horizon.js";

// Local stand-ins for the anchor (stellar.toml, SEP-10, SEP-12, SEP-31) and for Horizon.
const anchor = await startMockAnchor();
const horizon = await startHorizonStub();
const policy = parsePolicy(`
network: { passphrase: "${Networks.TESTNET}", horizonUrl: "${horizon.url}" }
anchors:
  - domain: "${anchor.host}"
    asset: { code: USDC }
limits:
  perPayout: { USDC: "500" }
  daily: { USDC: "1000" }
  approvalAbove: { USDC: "200" }
receivers:
  - id: acme
    label: Acme Supplies Ltd
    anchor: "${anchor.host}"
    fields: { first_name: Acme, email_address: ap@example.com }
`);

const stateDir = mkdtempSync(join(tmpdir(), "egress-quickstart-"));
const service = new EgressService({ policy, signer: keypairSigner(Keypair.random()), stateDir });

// Connect an in-memory MCP client to the real server, the way an agent host would over stdio.
const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
await createServer(service).connect(serverSide);
const agent = new Client({ name: "quickstart", version: "0" });
await agent.connect(clientSide);

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = (await agent.callTool({ name, arguments: args })) as { content: { text: string }[] };
  const text = result.content[0]?.text ?? "";
  console.log(`\n${name} ${JSON.stringify(args)}\n${text}`);
  return JSON.parse(text);
}

const prepared = await call("egress_prepare_payout", { anchor: anchor.host, receiverId: "acme", amount: "50" });
const paid = await call("egress_execute_payout", { planId: prepared.planId });
await call("egress_payout_status", { transactionId: paid.transactionId });
console.log("\naudit events:", service.audit.entries().map((e) => e.type).join(", "));

await agent.close();
await anchor.close();
await horizon.close();
```

```sh
../Egress-sdk/node_modules/.bin/tsx quickstart-local.ts
```

Captured output (ids, ports and the issuer address are random per run):

```
egress_prepare_payout {"anchor":"127.0.0.1:57163","receiverId":"acme","amount":"50"}
{
  "planId": "ff891970-933b-4251-b4f4-e3e47055a5c0",
  "allowed": true,
  "requiresApproval": false,
  "reasons": [],
  "plan": { "...": "plan fields: id, createdAt, expiresAt, anchor, receiverId, assetCode, assetIssuer, amount, anchorLimits" }
}

egress_execute_payout {"planId":"ff891970-933b-4251-b4f4-e3e47055a5c0"}
{
  "status": "submitted",
  "transactionId": "tx-1",
  "stellarTransactionHash": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
  "amount": "50",
  "assetCode": "USDC"
}

egress_payout_status {"transactionId":"tx-1"}
{
  "transaction": {
    "id": "tx-1",
    "status": "pending_receiver"
  }
}

audit events: payout_prepared, payout_created, payout_submitted, payout_paid, payout_status_checked
```

(The plan object is abbreviated above; the real output prints all fields.) The hash is the Horizon stand-in's fixed
answer. The full MCP documentation, including running the server over stdio for a real agent host, is in the
[Egress-mcp docs](https://github.com/Egress90/Egress-mcp/tree/main/docs).

## Where next

- Use the SDK in your service: [Guide for SDK integrators](../guides/sdk-integrators.md).
- Put an agent behind policy limits: [Guide for agent builders](../guides/agent-builders.md).
- Understand every term: [Glossary](../concepts/glossary.md) and [How it works](../concepts/how-it-works.md).
