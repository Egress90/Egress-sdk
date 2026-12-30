import { WebAuth } from "@stellar/stellar-sdk";
import type { Signer } from "./signer.js";
import { AuthError } from "./errors.js";
import { request, type FetchLike } from "./http.js";

export interface AuthOptions {
  webAuthEndpoint: string;
  /** Anchor SIGNING_KEY from stellar.toml; the challenge must be signed by it. */
  serverSigningKey: string;
  homeDomain: string;
  networkPassphrase: string;
  /** Signer for the account that authenticates (the business). */
  signer: Signer;
  fetch?: FetchLike;
}

/**
 * SEP-10: request a challenge, validate it, sign it and exchange it for a JWT.
 * Refuses challenges that do not verify against the anchor's signing key.
 */
export async function authenticate(opts: AuthOptions): Promise<string> {
  const ch = await request<{ transaction: string; network_passphrase?: string }>(
    "GET",
    opts.webAuthEndpoint,
    { fetch: opts.fetch, query: { account: opts.signer.publicKey(), home_domain: opts.homeDomain } },
  );
  if (ch.network_passphrase && ch.network_passphrase !== opts.networkPassphrase) {
    throw new AuthError("Anchor challenge uses a different network passphrase");
  }
  let clientAccount: string;
  try {
    clientAccount = WebAuth.readChallengeTx(
      ch.transaction,
      opts.serverSigningKey,
      opts.networkPassphrase,
      opts.homeDomain,
      new URL(opts.webAuthEndpoint).host,
    ).clientAccountID;
  } catch (e) {
    throw new AuthError(`Invalid SEP-10 challenge: ${(e as Error).message}`);
  }
  if (clientAccount !== opts.signer.publicKey()) {
    throw new AuthError("SEP-10 challenge was issued for a different account");
  }
  const signed = await opts.signer.signTransaction(ch.transaction, opts.networkPassphrase);
  const res = await request<{ token: string }>("POST", opts.webAuthEndpoint, {
    fetch: opts.fetch,
    body: { transaction: signed },
  });
  if (!res.token) throw new AuthError("Anchor returned no token");
  return res.token;
}
