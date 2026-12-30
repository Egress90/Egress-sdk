import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  AddressError,
  AnchorHttpError,
  AuthError,
  authenticate,
  createTransaction,
  discover,
  getCustomer,
  getInfo,
  getTransaction,
  keypairSigner,
  memoFor,
  parseDestination,
  parseStellarToml,
  putCustomer,
  redact,
  requireField,
  updateTransaction,
  waitForStatus,
} from "../src/index.js";
import { startMockAnchor, type MockAnchor } from "./anchor.js";

let anchor: MockAnchor;
const sender = Keypair.random();

beforeAll(async () => {
  anchor = await startMockAnchor({ statuses: ["pending_stellar", "pending_receiver", "completed"] });
});
afterAll(async () => anchor.close());

describe("stellar.toml discovery", () => {
  it("parses top-level keys, arrays and currencies", () => {
    const t = parseStellarToml('A="x" # c\nB=["1","2"]\n[[CURRENCIES]]\ncode="USDC"\n[[CURRENCIES]]\ncode="XLM"');
    expect(t.A).toBe("x");
    expect(t.B).toEqual(["1", "2"]);
    expect((t.CURRENCIES as unknown[]).length).toBe(2);
  });

  it("discovers endpoints from a server", async () => {
    const info = await discover(anchor.host, { scheme: "http" });
    expect(info.directPaymentServer).toBe(`${anchor.url}/sep31`);
    expect(info.currencies[0]?.code).toBe("USDC");
    expect(requireField(info, "signingKey")).toBe(anchor.signer.publicKey());
  });

  it("fails clearly for missing fields", async () => {
    const info = await discover(anchor.host, { scheme: "http" });
    expect(() => requireField({ ...info, kycServer: undefined }, "kycServer")).toThrow(/kycServer/);
  });
});

describe("addresses and memos", () => {
  it("accepts G addresses and rejects garbage", () => {
    expect(parseDestination(Keypair.random().publicKey()).kind).toBe("account");
    expect(() => parseDestination("nonsense")).toThrow(AddressError);
  });
  it("refuses W muxed contract addresses clearly", () => {
    expect(() => parseDestination("W" + "A".repeat(68))).toThrow(/Muxed contract/);
  });
  it("builds memos and refuses a missing memo", () => {
    expect(memoFor({ stellar_account_id: "x", stellar_memo: "abc", stellar_memo_type: "text" }).value).toBe("abc");
    expect(() => memoFor({ stellar_account_id: "x" })).toThrow(AddressError);
  });
});

describe("SEP-10 + SEP-31 flow against mock anchor", () => {
  it("authenticates, creates a transaction and tracks it to completion", async () => {
    const info = await discover(anchor.host, { scheme: "http" });
    const jwt = await authenticate({
      webAuthEndpoint: requireField(info, "webAuthEndpoint"),
      serverSigningKey: requireField(info, "signingKey"),
      homeDomain: anchor.host,
      networkPassphrase: Networks.TESTNET,
      signer: keypairSigner(sender),
    });
    expect(jwt.split(".").length).toBe(3);

    const server = requireField(info, "directPaymentServer");
    const sepInfo = await getInfo({ server, jwt });
    expect(sepInfo.receive.USDC?.enabled).toBe(true);

    const cust = await putCustomer({ kycServer: requireField(info, "kycServer"), jwt }, { first_name: "Ada" });
    expect(cust.id).toBe("cust-1");
    expect((await getCustomer({ kycServer: requireField(info, "kycServer"), jwt }, { id: cust.id })).status).toBe("ACCEPTED");

    const created = await createTransaction(
      { server, jwt },
      { amount: "10", asset_code: "USDC", sender_id: "a", receiver_id: "b" },
    );
    expect(created.stellar_memo).toBe(`memo-${created.id}`);
    expect(parseDestination(created.stellar_account_id).kind).toBe("account");

    const seen: string[] = [];
    const final = await waitForStatus({ server, jwt, id: created.id, intervalMs: 5, onUpdate: (t) => seen.push(t.status) });
    expect(final.status).toBe("completed");
    expect(seen).toEqual(["pending_stellar", "pending_receiver", "completed"]);

    await updateTransaction({ server, jwt }, created.id, { transaction: { a: "b" } });
    expect((await getTransaction({ server, jwt }, created.id)).id).toBe(created.id);
    expect(anchor.requests.some((r) => r.auth === `Bearer ${jwt}`)).toBe(true);
  });

  it("rejects a challenge signed by the wrong anchor key", async () => {
    const info = await discover(anchor.host, { scheme: "http" });
    await expect(
      authenticate({
        webAuthEndpoint: requireField(info, "webAuthEndpoint"),
        serverSigningKey: Keypair.random().publicKey(),
        homeDomain: anchor.host,
        networkPassphrase: Networks.TESTNET,
        signer: keypairSigner(sender),
      }),
    ).rejects.toThrow(AuthError);
  });

  it("never sends a token over plain HTTP to a remote host", async () => {
    await expect(getInfo({ server: "http://anchor.example/sep31", jwt: "j" })).rejects.toThrow(/plain HTTP/);
  });

  it("surfaces anchor HTTP errors", async () => {
    await expect(getInfo({ server: `${anchor.url}/nope` })).rejects.toThrow(AnchorHttpError);
  });
});

describe("customer info update", () => {
  it("stops polling on pending_customer_info_update", async () => {
    const a = await startMockAnchor({ statuses: ["pending_customer_info_update"] });
    try {
      const tx = await waitForStatus({ server: `${a.url}/sep31`, jwt: "j", id: "tx-1", intervalMs: 5 });
      expect(tx.status).toBe("pending_customer_info_update");
    } finally {
      await a.close();
    }
  });
});

describe("redaction", () => {
  it("hides JWTs and secret seeds", () => {
    const secret = Keypair.random().secret();
    const out = redact(`Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln and ${secret}`);
    expect(out).not.toContain("eyJ");
    expect(out).not.toContain(secret);
  });
});
