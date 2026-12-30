import { request, type FetchLike } from "./http.js";

export interface CustomerStatus {
  id?: string;
  status: "ACCEPTED" | "PROCESSING" | "NEEDS_INFO" | "REJECTED";
  fields?: Record<string, { type: string; description?: string; optional?: boolean; choices?: string[] }>;
  message?: string;
}

interface Ctx {
  kycServer: string;
  jwt: string;
  fetch?: FetchLike;
}

/** SEP-12 GET /customer. */
export function getCustomer(
  ctx: Ctx,
  q: { id?: string; account?: string; memo?: string; type?: string } = {},
): Promise<CustomerStatus> {
  return request("GET", `${ctx.kycServer}/customer`, { fetch: ctx.fetch, jwt: ctx.jwt, query: q });
}

/**
 * SEP-12 PUT /customer with fields the business supplied from its own records.
 * The SDK never fabricates values.
 */
export function putCustomer(
  ctx: Ctx,
  fields: Record<string, string | number>,
): Promise<{ id: string }> {
  return request("PUT", `${ctx.kycServer}/customer`, {
    fetch: ctx.fetch,
    jwt: ctx.jwt,
    body: fields,
    form: true,
  });
}
