import { request, type FetchLike } from "./http.js";

export interface Sep31AssetInfo {
  enabled: boolean;
  quotes_supported?: boolean;
  quotes_required?: boolean;
  funding_methods?: string[];
  sep12?: { sender?: { types?: Record<string, { description?: string }> }; receiver?: { types?: Record<string, { description?: string }> } };
  fee_fixed?: number;
  fee_percent?: number;
  min_amount?: number;
  max_amount?: number;
  sender_sep12_type?: string;
  receiver_sep12_type?: string;
  fields?: { transaction?: Record<string, { description?: string; optional?: boolean; choices?: string[] }> };
}

export interface Sep31Info {
  receive: Record<string, Sep31AssetInfo>;
}

export interface CreateTransactionRequest {
  amount: string | number;
  asset_code: string;
  asset_issuer?: string;
  destination_asset?: string;
  quote_id?: string;
  funding_method?: string;
  refund_memo?: string;
  refund_memo_type?: "text" | "hash" | "id";
  sender_id?: string;
  receiver_id?: string;
  fields?: { transaction?: Record<string, string> };
  lang?: string;
}

export interface CreateTransactionResponse {
  id: string;
  stellar_account_id: string;
  stellar_memo_type?: "text" | "hash" | "id";
  stellar_memo?: string;
}

export type Sep31Status =
  | "pending_sender"
  | "pending_stellar"
  | "pending_customer_info_update"
  | "pending_transaction_info_update"
  | "pending_receiver"
  | "pending_external"
  | "completed"
  | "refunded"
  | "expired"
  | "error";

export interface Sep31Transaction {
  id: string;
  status: Sep31Status;
  status_eta?: number;
  status_message?: string;
  amount_in?: string;
  amount_out?: string;
  amount_fee?: string;
  amount_in_asset?: string;
  amount_out_asset?: string;
  quote_id?: string;
  stellar_account_id?: string;
  stellar_memo_type?: "text" | "hash" | "id";
  stellar_memo?: string;
  stellar_transaction_id?: string;
  external_transaction_id?: string;
  required_info_message?: string;
  required_info_updates?: { transaction?: Record<string, { description?: string; optional?: boolean }> };
  refunds?: unknown;
}

interface Ctx {
  server: string;
  jwt: string;
  fetch?: FetchLike;
}

export const getInfo = (ctx: Omit<Ctx, "jwt"> & { jwt?: string }): Promise<Sep31Info> =>
  request("GET", `${ctx.server}/info`, { fetch: ctx.fetch, jwt: ctx.jwt });

export const createTransaction = (
  ctx: Ctx,
  body: CreateTransactionRequest,
): Promise<CreateTransactionResponse> =>
  request("POST", `${ctx.server}/transactions`, { fetch: ctx.fetch, jwt: ctx.jwt, body });

export const getTransaction = async (ctx: Ctx, id: string): Promise<Sep31Transaction> => {
  const r = await request<{ transaction: Sep31Transaction }>(
    "GET",
    `${ctx.server}/transactions/${encodeURIComponent(id)}`,
    { fetch: ctx.fetch, jwt: ctx.jwt },
  );
  return r.transaction;
};

/** SEP-31 PATCH /transactions/:id, used to answer `pending_customer_info_update`. */
export const updateTransaction = (
  ctx: Ctx,
  id: string,
  fields: { transaction: Record<string, string> },
): Promise<void> =>
  request("PATCH", `${ctx.server}/transactions/${encodeURIComponent(id)}`, {
    fetch: ctx.fetch,
    jwt: ctx.jwt,
    body: { fields },
  });
