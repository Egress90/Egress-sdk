import { request, type FetchLike } from "./http.js";

export interface Quote {
  id: string;
  expires_at: string;
  total_price: string;
  price: string;
  sell_asset: string;
  sell_amount: string;
  buy_asset: string;
  buy_amount: string;
}

export interface QuoteRequest {
  sell_asset: string;
  buy_asset: string;
  sell_amount?: string;
  buy_amount?: string;
  context: "sep31" | "sep6" | "sep24";
  sell_delivery_method?: string;
  buy_delivery_method?: string;
  country_code?: string;
}

/** SEP-38 POST /quote: firm quote. */
export function createQuote(
  ctx: { quoteServer: string; jwt: string; fetch?: FetchLike },
  req: QuoteRequest,
): Promise<Quote> {
  return request("POST", `${ctx.quoteServer}/quote`, { fetch: ctx.fetch, jwt: ctx.jwt, body: req });
}

/** SEP-38 GET /price: indicative price. */
export function getPrice(
  ctx: { quoteServer: string; jwt?: string; fetch?: FetchLike },
  q: QuoteRequest,
): Promise<{ total_price: string; price: string; sell_amount: string; buy_amount: string }> {
  return request("GET", `${ctx.quoteServer}/price`, { fetch: ctx.fetch, jwt: ctx.jwt, query: { ...q } });
}
