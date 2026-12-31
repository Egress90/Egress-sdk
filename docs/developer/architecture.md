# Architecture and repository layout

## Egress-sdk

```
Egress-sdk/
  src/
    index.ts      re-exports everything public (and only these: http.ts exports just isLoopback, redact, FetchLike)
    errors.ts     EgressError and subclasses
    http.ts       internal request helper: headers, JSON/multipart bodies, error mapping, HTTPS-only tokens, redact
    toml.ts       SEP-1: parseStellarToml, toAnchorInfo, discover, requireField
    auth.ts       SEP-10: authenticate
    kyc.ts        SEP-12: getCustomer, putCustomer
    quote.ts      SEP-38: createQuote, getPrice
    sep31.ts      SEP-31: getInfo, createTransaction, getTransaction, updateTransaction and the types
    address.ts    parseDestination (strkey validation, W refusal)
    pay.ts        memoFor, buildPayment, pay
    signer.ts     Signer, keypairSigner, signerFromSecret
    status.ts     TERMINAL, NEEDS_INFO, isTerminal, waitForStatus
    client.ts     EgressClient: lazy discovery and authentication on top of the functions above
  test/
    anchor.ts            mock anchor: stellar.toml, SEP-10, SEP-12, SEP-31 (also used as a model for MCP's mock)
    flow.test.ts         discovery, addresses, memos, SEP-10 + SEP-31 flow, token safety, redaction
    client.test.ts       EgressClient end to end, typed errors, polling stop conditions
    pay.test.ts          payment building and submission against a Horizon stand-in
    testnet.test.ts      opt-in read-only test against testanchor.stellar.org
  examples/pay-invoice.ts
  scripts/create-issues.sh   creates GitHub issues from docs/wave-issues.md
  docs/                      this documentation (GitBook root, see .gitbook.yaml)
```

Dependency direction inside `src/`: `client.ts` depends on everything; `http.ts` and `errors.ts` depend on nothing else;
`pay.ts` depends on `address.ts`, `signer.ts` and the `CreateTransactionResponse` type; no cycles. Only `@stellar/stellar-sdk`
is a runtime dependency.

### Design rules (SDK)

1. The library reads no environment variables and writes no files; configuration is passed in.
2. Every anchor call goes through one helper so that token safety, error mapping and body encoding are in one place.
3. Verification before signing: the SEP-10 challenge is checked before the signer sees it; the destination and memo are
   checked before a payment is built.
4. Never invent data: customer fields come from the caller.
5. Fail clearly instead of paying incorrectly (`W...`, `C...`, missing memo).
6. Tests use local servers; the only network test is opt-in.

## Egress-mcp

```
Egress-mcp/
  src/
    bin.ts        entry point: serve (stdio) and the approvals / approve / reject CLI
    server.ts     createServer: registers the five tools, zod input schemas, error wrapping with redaction
    service.ts    EgressService: listCorridors, getQuote, preparePayout, executePayout, payoutStatus; plans; locking
    policy.ts     PolicySchema (zod), parsePolicy, loadPolicy, evaluate (pure)
    money.ts      toStroops, fromStroops (bigint)
    audit.ts      AuditLog: append (redacted JSON Lines), entries, spent
    approval.ts   ApprovalStore (files), hashPlan
    signer.ts     signerFromEnv
    index.ts      public exports (bin.ts is not exported)
  test/
    anchor.ts, horizon.ts       local mock anchor (adds SEP-38 and options) and Horizon stand-in
    policy.test.ts              money, evaluate, policy loading
    service.test.ts             all five tools through an in-memory MCP client
  policy.example.yaml
  docs/ (this documentation, with its own .gitbook.yaml)
```

### The service in one picture

```
tool call (zod-validated)  ->  EgressService
                                   |  evaluate(policy, request, audit.spent())      pure, no I/O
                                   |  EgressClient(anchor)  -> SDK  -> anchor
                                   |  files: plans/, approvals/, audit.jsonl
                                   v
                           JSON text result  |  isError + redacted message
```

- `evaluate` is a pure function of (policy, request, spent totals). All policy semantics are in `policy.ts`.
- `EgressService` owns I/O and ordering. `executePayout` chains calls on a promise so that two calls in one process never
  interleave; this is the only concurrency control.
- `EgressService` accepts a `clientFor(domain)` function so tests and embedders can provide an `AnchorClient` (the subset of
  `EgressClient` the service needs: `anchorInfo`, `info`, `price`, `quote`, `putCustomer`, `createTransaction`,
  `payTransaction`, `transaction`).
- The audit log is both an output and an input: `spent()` and the "already executed" check read it.

### Design rules (MCP)

1. Policy checks run in the server before anything is signed and cannot be changed by tool arguments.
2. The agent supplies only anchor, receiver id, amount, plan id and transaction id.
3. Fail closed: no `perPayout` cap, no start; unknown anchors, assets and receivers are denied.
4. State is plain files so operators can inspect it, and everything is written before the action it describes
   (`payout_submitted` precedes the Stellar payment).
5. Redact on every outbound text (tool errors) and every audit write.
6. Tests drive the server through an MCP client, not by calling internals.

## How the repositories connect

`Egress-mcp/package.json` has `"@egress90/sdk": "file:../Egress-sdk"`. In CI the workflow checks out both repositories side by
side and builds the SDK first. When the SDK is published, the dependency must change to a version range before the MCP package
is published (see [Release checklist](release-checklist.md)).
