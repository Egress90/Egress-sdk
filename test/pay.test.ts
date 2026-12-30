import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Keypair, Networks, TransactionBuilder, Operation } from "@stellar/stellar-sdk";
import { buildPayment, keypairSigner, pay } from "../src/index.js";

// Minimal Horizon stand-in: serves the account and accepts submissions.
let server: http.Server;
let url: string;
const kp = Keypair.random();
const dest = Keypair.random().publicKey();
let submitted = "";

beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      submitted = decodeURIComponent(Buffer.concat(chunks).toString().replace(/^tx=/, ""));
      res.end(JSON.stringify({ hash: "abc123", successful: true, ledger: 1 }));
    } else {
      res.end(JSON.stringify({ id: kp.publicKey(), account_id: kp.publicKey(), sequence: "100", balances: [] }));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const base = () => ({
  horizonUrl: url,
  networkPassphrase: Networks.TESTNET,
  signer: keypairSigner(kp),
  asset: { code: "USDC", issuer: Keypair.random().publicKey() },
  amount: "10.5000000",
  tx: { stellar_account_id: dest, stellar_memo: "memo-1", stellar_memo_type: "text" as const },
});

describe("payment", () => {
  it("builds a signed payment with the exact amount and memo", async () => {
    const xdr = await buildPayment(base());
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    expect(tx.signatures.length).toBe(1);
    const t = tx as unknown as { memo: { value: string | Uint8Array }; operations: Operation.Payment[] };
    expect(Buffer.from(t.memo.value).toString()).toBe("memo-1");
    expect(t.operations[0]?.amount).toBe("10.5000000");
    expect(t.operations[0]?.destination).toBe(dest);
  });

  it("submits and returns the hash", async () => {
    const res = await pay(base());
    expect(res.hash).toBe("abc123");
    expect(submitted.length).toBeGreaterThan(10);
  });

  it("dry run does not submit", async () => {
    submitted = "";
    const res = await pay({ ...base(), dryRun: true });
    expect(res.hash).toHaveLength(64);
    expect(submitted).toBe("");
  });

  it("refuses to pay without a memo", async () => {
    const b = base();
    await expect(buildPayment({ ...b, tx: { stellar_account_id: dest } })).rejects.toThrow(/memo/);
  });

  it("refuses W muxed contract destinations", async () => {
    const b = base();
    await expect(
      buildPayment({ ...b, tx: { ...b.tx, stellar_account_id: "W" + "A".repeat(68) } }),
    ).rejects.toThrow(/Muxed contract/);
  });
});
