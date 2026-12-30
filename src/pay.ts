import {
  Asset,
  BASE_FEE,
  Horizon,
  Memo,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { AddressError } from "./errors.js";
import { parseDestination } from "./address.js";
import type { Signer } from "./signer.js";
import type { CreateTransactionResponse } from "./sep31.js";

export interface PayOptions {
  horizonUrl: string;
  networkPassphrase: string;
  signer: Signer;
  asset: { code: string; issuer?: string };
  /** Exact amount the anchor expects (amount_in, decimal string). */
  amount: string;
  tx: Pick<CreateTransactionResponse, "stellar_account_id" | "stellar_memo" | "stellar_memo_type">;
  /** Build and sign but do not submit (dry runs, tests). */
  dryRun?: boolean;
}

export function memoFor(tx: PayOptions["tx"]): Memo {
  if (!tx.stellar_memo || !tx.stellar_memo_type) {
    throw new AddressError("Anchor did not return a memo; refusing to pay");
  }
  switch (tx.stellar_memo_type) {
    case "text":
      return Memo.text(tx.stellar_memo);
    case "id":
      return Memo.id(tx.stellar_memo);
    case "hash":
      return Memo.hash(Buffer.from(tx.stellar_memo, "base64").toString("hex"));
  }
}

/** Build and sign a payment with the required memo. Returns the signed envelope XDR. */
export async function buildPayment(opts: PayOptions): Promise<string> {
  const dest = parseDestination(opts.tx.stellar_account_id);
  if (dest.kind === "contract") {
    throw new AddressError("Contract (C...) destinations need a SAC transfer, not supported yet");
  }
  const server = new Horizon.Server(opts.horizonUrl, { allowHttp: opts.horizonUrl.startsWith("http:") });
  const account = await server.loadAccount(opts.signer.publicKey());
  const asset = opts.asset.issuer ? new Asset(opts.asset.code, opts.asset.issuer) : Asset.native();
  const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: opts.networkPassphrase })
    .addOperation(Operation.payment({ destination: dest.address, asset, amount: opts.amount }))
    .addMemo(memoFor(opts.tx))
    .setTimeout(300)
    .build();
  return opts.signer.signTransaction(built.toXDR(), opts.networkPassphrase);
}

/** Build, sign and submit the payment; returns the Stellar transaction hash. */
export async function pay(opts: PayOptions): Promise<{ hash: string; xdr: string }> {
  const xdr = await buildPayment(opts);
  const tx = TransactionBuilder.fromXDR(xdr, opts.networkPassphrase);
  if (opts.dryRun) return { hash: Buffer.from(tx.hash()).toString("hex"), xdr };
  const server = new Horizon.Server(opts.horizonUrl, { allowHttp: opts.horizonUrl.startsWith("http:") });
  const res = await server.submitTransaction(tx);
  return { hash: res.hash, xdr };
}
