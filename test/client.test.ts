import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  CustomerInfoNeededError,
  EgressClient,
  keypairSigner,
  waitForStatus,
} from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";

let anchor: MockAnchor;
let horizon: http.Server;
let horizonUrl = "";
const kp = Keypair.random();

beforeAll(async () => {
  anchor = await startMockAnchor({ statuses: ["pending_receiver", "completed"] });
  horizon = http.createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: kp.publicKey(), account_id: kp.publicKey(), sequence: "7", balances: [] }));
  });
  await new Promise<void>((r) => horizon.listen(0, "127.0.0.1", r));
  horizonUrl = `http://127.0.0.1:${(horizon.address() as { port: number }).port}`;
});
afterAll(async () => {
  await anchor.close();
  await new Promise<void>((r) => horizon.close(() => r()));
});

const make = () =>
  new EgressClient({
    domain: anchor.host,
    scheme: "http",
    signer: keypairSigner(kp),
    networkPassphrase: Networks.TESTNET,
    horizonUrl,
  });

describe("EgressClient", () => {
  it("runs discover, auth, info, customer, create, pay (dry run) and status", async () => {
    const c = make();
    expect((await c.info()).receive.USDC?.enabled).toBe(true);
    const receiver = await c.putCustomer({ first_name: "Ada" });
    const created = await c.createTransaction({ amount: "10", asset_code: "USDC", receiver_id: receiver.id });
    const paid = await c.payTransaction(created, { code: "USDC", issuer: Keypair.random().publicKey() }, "10", {
      dryRun: true,
    });
    expect(paid.hash).toHaveLength(64);
    const final = await c.waitForStatus(created.id, { intervalMs: 5 });
    expect(final.status).toBe("completed");
  });
});

describe("anchor asks for more data", () => {
  it("throws a typed error for customer_info_needed", async () => {
    const a = await startMockAnchor({ customerInfoNeeded: true });
    try {
      const c = new EgressClient({
        domain: a.host,
        scheme: "http",
        signer: keypairSigner(kp),
        networkPassphrase: Networks.TESTNET,
        horizonUrl,
      });
      const err = await c.createTransaction({ amount: "1", asset_code: "USDC" }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CustomerInfoNeededError);
      expect((err as CustomerInfoNeededError).customerType).toBe("sep31-receiver");
    } finally {
      await a.close();
    }
  });

  it("stops polling on pending_transaction_info_update", async () => {
    const a = await startMockAnchor({ statuses: ["pending_transaction_info_update"] });
    try {
      const tx = await waitForStatus({ server: `${a.url}/sep31`, jwt: "j", id: "tx-1", intervalMs: 5 });
      expect(tx.status).toBe("pending_transaction_info_update");
    } finally {
      await a.close();
    }
  });
});
