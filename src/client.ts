import { requireField, discover, type AnchorInfo } from "./toml.js";
import { authenticate } from "./auth.js";
import { getInfo, createTransaction, getTransaction, type Sep31Info, type Sep31Transaction, type CreateTransactionRequest, type CreateTransactionResponse } from "./sep31.js";
import { createQuote, getPrice, type Quote, type QuoteRequest } from "./quote.js";
import { getCustomer, putCustomer, type CustomerStatus } from "./kyc.js";
import { pay } from "./pay.js";
import { waitForStatus } from "./status.js";
import { EgressError } from "./errors.js";
import type { Signer } from "./signer.js";
import type { FetchLike } from "./http.js";

export interface EgressClientOptions {
  /** Receiving anchor home domain, e.g. `testanchor.stellar.org`. */
  domain: string;
  signer: Signer;
  networkPassphrase: string;
  horizonUrl: string;
  fetch?: FetchLike;
  /** Use `http` only for local test anchors. Default `https`. */
  scheme?: "https" | "http";
}

/**
 * High-level SEP-31 sending client: discovery and SEP-10 authentication happen lazily on first use
 * and the token is reused. The business (signer) is the sending customer.
 */
export class EgressClient {
  private anchor?: AnchorInfo;
  private token?: string;

  constructor(readonly options: EgressClientOptions) {}

  async anchorInfo(): Promise<AnchorInfo> {
    this.anchor ??= await discover(this.options.domain, { fetch: this.options.fetch, scheme: this.options.scheme });
    return this.anchor;
  }

  async jwt(): Promise<string> {
    if (!this.token) {
      const info = await this.anchorInfo();
      this.token = await authenticate({
        webAuthEndpoint: requireField(info, "webAuthEndpoint"),
        serverSigningKey: requireField(info, "signingKey"),
        homeDomain: this.options.domain,
        networkPassphrase: this.options.networkPassphrase,
        signer: this.options.signer,
        fetch: this.options.fetch,
      });
    }
    return this.token;
  }

  private async ctx() {
    const info = await this.anchorInfo();
    return { server: requireField(info, "directPaymentServer"), jwt: await this.jwt(), fetch: this.options.fetch };
  }

  /** SEP-31 GET /info: assets, fees, limits, funding methods. */
  async info(): Promise<Sep31Info> {
    return getInfo(await this.ctx());
  }

  /** SEP-38 firm quote (`POST /quote`). Requires the anchor to publish ANCHOR_QUOTE_SERVER. */
  async quote(req: QuoteRequest): Promise<Quote> {
    const info = await this.anchorInfo();
    return createQuote(
      { quoteServer: requireField(info, "anchorQuoteServer"), jwt: await this.jwt(), fetch: this.options.fetch },
      req,
    );
  }

  /** SEP-38 indicative price (`GET /price`). */
  async price(req: QuoteRequest) {
    const info = await this.anchorInfo();
    return getPrice(
      { quoteServer: requireField(info, "anchorQuoteServer"), jwt: await this.jwt(), fetch: this.options.fetch },
      req,
    );
  }

  /** SEP-12 GET /customer. */
  async customer(q: { id?: string; type?: string; transaction_id?: string } = {}): Promise<CustomerStatus> {
    const info = await this.anchorInfo();
    return getCustomer(
      { kycServer: requireField(info, "kycServer"), jwt: await this.jwt(), fetch: this.options.fetch },
      q,
    );
  }

  /** SEP-12 PUT /customer with values taken from the business's own records. */
  async putCustomer(fields: Record<string, string | number>): Promise<{ id: string }> {
    const info = await this.anchorInfo();
    return putCustomer(
      { kycServer: requireField(info, "kycServer"), jwt: await this.jwt(), fetch: this.options.fetch },
      fields,
    );
  }

  /** SEP-31 POST /transactions. */
  async createTransaction(req: CreateTransactionRequest): Promise<CreateTransactionResponse> {
    return createTransaction(await this.ctx(), req);
  }

  async transaction(id: string): Promise<Sep31Transaction> {
    return getTransaction(await this.ctx(), id);
  }

  /**
   * Pay a created transaction on Stellar with the exact amount and the anchor's memo.
   * When the anchor has not returned payment instructions yet, waits for `pending_sender`.
   */
  async payTransaction(
    created: Pick<CreateTransactionResponse, "id"> & Partial<CreateTransactionResponse>,
    asset: { code: string; issuer?: string },
    amount: string,
    opts: { dryRun?: boolean; instructionTimeoutMs?: number; intervalMs?: number } = {},
  ): Promise<{ hash: string; xdr: string }> {
    let tx: Partial<CreateTransactionResponse> = created;
    if (!tx.stellar_account_id || !tx.stellar_memo) {
      const ctx = await this.ctx();
      const deadline = Date.now() + (opts.instructionTimeoutMs ?? 120_000);
      for (;;) {
        const t = await getTransaction(ctx, created.id);
        if (t.stellar_account_id && t.stellar_memo) {
          tx = t;
          break;
        }
        if (t.status === "error" || t.status === "expired") {
          throw new EgressError(`Anchor ended the transaction as ${t.status} before payment`, "TX_NOT_PAYABLE");
        }
        if (Date.now() >= deadline) {
          throw new EgressError("Timed out waiting for the anchor's payment instructions", "TIMEOUT");
        }
        await new Promise((r) => setTimeout(r, opts.intervalMs ?? 3000));
      }
    }
    return pay({
      horizonUrl: this.options.horizonUrl,
      networkPassphrase: this.options.networkPassphrase,
      signer: this.options.signer,
      asset,
      amount,
      tx: tx as CreateTransactionResponse,
      dryRun: opts.dryRun,
    });
  }

  /** Poll until terminal or until the anchor asks for more information. */
  async waitForStatus(id: string, o: { intervalMs?: number; timeoutMs?: number; onUpdate?: (t: Sep31Transaction) => void } = {}) {
    return waitForStatus({ ...(await this.ctx()), id, ...o });
  }
}
