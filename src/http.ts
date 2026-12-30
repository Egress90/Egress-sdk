import {
  AnchorHttpError,
  CustomerInfoNeededError,
  EgressError,
  TransactionInfoNeededError,
} from "./errors.js";

export type FetchLike = typeof fetch;

export interface RequestOptions {
  fetch?: FetchLike;
  jwt?: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Send the body as multipart/form-data (SEP-12 PUT /customer) instead of JSON. */
  form?: boolean;
}

export function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** Replace JWT-looking and secret-looking values so they never reach logs or errors. */
export function redact(text: string): string {
  return text
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[redacted-jwt]")
    .replace(/\bS[A-Z2-7]{55}\b/g, "[redacted-secret]");
}

export async function request<T>(
  method: string,
  url: string,
  opts: RequestOptions = {},
): Promise<T> {
  const f = opts.fetch ?? fetch;
  const u = new URL(url);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined) u.searchParams.set(k, String(v));
  }
  if (opts.jwt && u.protocol !== "https:" && !isLoopback(u.hostname)) {
    throw new EgressError(`Refusing to send a token over plain HTTP to ${u.host}`, "INSECURE_URL");
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.jwt) headers.Authorization = `Bearer ${opts.jwt}`;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    if (opts.form) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(opts.body as Record<string, unknown>)) {
        if (v !== undefined && v !== null) fd.append(k, String(v));
      }
      body = fd;
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
  }
  const res = await f(u.toString(), { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    /* keep raw text */
  }
  if (!res.ok) {
    const where = u.origin + u.pathname;
    const b = (typeof parsed === "object" && parsed !== null ? parsed : {}) as Record<string, unknown>;
    if (res.status === 400 && b.error === "customer_info_needed") {
      throw new CustomerInfoNeededError(res.status, where, parsed, typeof b.type === "string" ? b.type : undefined);
    }
    if (res.status === 400 && b.error === "transaction_info_needed") {
      throw new TransactionInfoNeededError(
        res.status,
        where,
        parsed,
        (b.fields ?? {}) as Record<string, unknown>,
      );
    }
    throw new AnchorHttpError(res.status, where, parsed);
  }
  return parsed as T;
}
