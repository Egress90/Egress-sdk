import { describe, expect, it } from "vitest";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { EgressClient, keypairSigner } from "../src/index.js";

// Opt-in: talks to SDF's public testnet reference anchor. Read-only: it discovers, authenticates
// with a throwaway key generated here (SEP-10) and reads SEP-31 /info. It moves no funds.
// Run with: EGRESS_TESTNET=1 npm run test:testnet
describe.skipIf(!process.env.EGRESS_TESTNET)("testnet reference anchor (testanchor.stellar.org)", () => {
  const client = new EgressClient({
    domain: "testanchor.stellar.org",
    signer: keypairSigner(Keypair.random()),
    networkPassphrase: Networks.TESTNET,
    horizonUrl: "https://horizon-testnet.stellar.org",
  });

  it("discovers the SEP-31 endpoints from stellar.toml", async () => {
    const info = await client.anchorInfo();
    expect(info.directPaymentServer).toMatch(/^https:\/\//);
    expect(info.webAuthEndpoint).toMatch(/^https:\/\//);
  });

  it("authenticates with SEP-10 and reads SEP-31 /info", async () => {
    expect((await client.jwt()).split(".")).toHaveLength(3);
    const info = await client.info();
    // On 2026-12-22 the reference anchor answered { "receive": {} }: no SEP-31 asset is enabled there,
    // so a full payout cannot be run against it. Anchors that enable assets return them here.
    expect(typeof info.receive).toBe("object");
  });
}, 60_000);
