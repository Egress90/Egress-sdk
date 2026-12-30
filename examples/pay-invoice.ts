/**
 * Pay an invoice through a SEP-31 anchor on TESTNET.
 *
 *   EGRESS_SENDER_SECRET=S... EGRESS_ANCHOR_DOMAIN=<anchor with a SEP-31 asset> npm run example
 *
 * The sender account must be funded (Friendbot), hold the anchor's asset and have been
 * onboarded with the anchor (KYB). Receiver fields come from your own records.
 * Set DRY_RUN=1 to stop before the Stellar payment.
 */
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  authenticate,
  keypairSigner,
  createTransaction,
  discover,
  getInfo,
  pay,
  putCustomer,
  requireField,
  waitForStatus,
} from "../src/index.js";

const secret = process.env.EGRESS_SENDER_SECRET;
const domain = process.env.EGRESS_ANCHOR_DOMAIN ?? "testanchor.stellar.org";
const horizonUrl = process.env.HORIZON_URL ?? "https://horizon-testnet.stellar.org";
if (!secret) throw new Error("Set EGRESS_SENDER_SECRET (a testnet secret key)");

const keypair = Keypair.fromSecret(secret);
const info = await discover(domain);
const jwt = await authenticate({
  webAuthEndpoint: requireField(info, "webAuthEndpoint"),
  serverSigningKey: requireField(info, "signingKey"),
  homeDomain: domain,
  networkPassphrase: Networks.TESTNET,
  signer: keypairSigner(keypair),
});

const server = requireField(info, "directPaymentServer");
const sep31 = await getInfo({ server, jwt });
const assetCode = Object.keys(sep31.receive).find((c) => sep31.receive[c]?.enabled);
if (!assetCode) {
  throw new Error(`${domain} has no SEP-31 asset enabled in /info; use an anchor that enables one`);
}
const issuer = info.currencies.find((c) => c.code === assetCode)?.issuer;

// Replace with your own receiver record.
const kycServer = requireField(info, "kycServer");
const receiver = await putCustomer(
  { kycServer, jwt },
  { first_name: "Receiver", last_name: "Example", email_address: "receiver@example.com" },
);

const created = await createTransaction(
  { server, jwt },
  { amount: "10", asset_code: assetCode, receiver_id: receiver.id },
);
console.log("created", created.id, "->", created.stellar_account_id, created.stellar_memo);

if (process.env.DRY_RUN) process.exit(0);

const paid = await pay({
  horizonUrl,
  networkPassphrase: Networks.TESTNET,
  signer: keypairSigner(keypair),
  asset: { code: assetCode, issuer },
  amount: "10",
  tx: created,
});
console.log("paid", paid.hash);
const final = await waitForStatus({ server, jwt, id: created.id, onUpdate: (t) => console.log(t.status) });
console.log("final", final.status);
