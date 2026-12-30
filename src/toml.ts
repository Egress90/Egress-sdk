import { DiscoveryError } from "./errors.js";
import { request, type FetchLike } from "./http.js";

export interface AnchorInfo {
  domain: string;
  directPaymentServer?: string;
  anchorQuoteServer?: string;
  kycServer?: string;
  webAuthEndpoint?: string;
  /** WEB_AUTH_FOR_CONTRACTS_ENDPOINT (SEP-45). */
  webAuthContractEndpoint?: string;
  /** WEB_AUTH_CONTRACT_ID (SEP-45). */
  webAuthContractId?: string;
  signingKey?: string;
  networkPassphrase?: string;
  currencies: { code: string; issuer?: string; contract?: string }[];
  raw: Record<string, unknown>;
}

function strip(v: string): string {
  return v.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
}

/**
 * Minimal TOML reader for stellar.toml: top-level keys plus `[[CURRENCIES]]`
 * array tables. Enough for SEP-1 discovery; not a general TOML parser.
 */
export function parseStellarToml(text: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let target: Record<string, unknown> = out;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/(^|\s)#.*$/, "").trim();
    if (!line) continue;
    const arr = /^\[\[([A-Za-z0-9_.]+)\]\]$/.exec(line);
    if (arr) {
      const name = arr[1] as string;
      const list = (out[name] as Record<string, unknown>[] | undefined) ?? [];
      const row: Record<string, unknown> = {};
      list.push(row);
      out[name] = list;
      target = row;
      continue;
    }
    const tbl = /^\[([A-Za-z0-9_.]+)\]$/.exec(line);
    if (tbl) {
      const row: Record<string, unknown> = {};
      out[tbl[1] as string] = row;
      target = row;
      continue;
    }
    const kv = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    const key = kv[1] as string;
    const val = (kv[2] as string).trim();
    if (val.startsWith("[")) {
      target[key] = [...val.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]);
    } else if (val === "true" || val === "false") {
      target[key] = val === "true";
    } else {
      target[key] = strip(val);
    }
  }
  return out;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}

export function toAnchorInfo(domain: string, raw: Record<string, unknown>): AnchorInfo {
  const cur = Array.isArray(raw.CURRENCIES) ? (raw.CURRENCIES as Record<string, unknown>[]) : [];
  return {
    domain,
    directPaymentServer: str(raw.DIRECT_PAYMENT_SERVER),
    anchorQuoteServer: str(raw.ANCHOR_QUOTE_SERVER),
    kycServer: str(raw.KYC_SERVER) ?? str(raw.TRANSFER_SERVER),
    webAuthEndpoint: str(raw.WEB_AUTH_ENDPOINT),
    webAuthContractEndpoint: str(raw.WEB_AUTH_FOR_CONTRACTS_ENDPOINT),
    webAuthContractId: str(raw.WEB_AUTH_CONTRACT_ID),
    signingKey: str(raw.SIGNING_KEY),
    networkPassphrase: str(raw.NETWORK_PASSPHRASE),
    currencies: cur.flatMap((c) => {
      const code = str(c.code);
      return code ? [{ code, issuer: str(c.issuer), contract: str(c.contract) }] : [];
    }),
    raw,
  };
}

/** SEP-1: fetch and parse `https://<domain>/.well-known/stellar.toml`. */
export async function discover(
  domain: string,
  opts: { fetch?: FetchLike; scheme?: "https" | "http" } = {},
): Promise<AnchorInfo> {
  const scheme = opts.scheme ?? "https";
  const text = await request<string>("GET", `${scheme}://${domain}/.well-known/stellar.toml`, {
    fetch: opts.fetch,
  });
  if (typeof text !== "string") throw new DiscoveryError(`stellar.toml for ${domain} is not text`);
  return toAnchorInfo(domain, parseStellarToml(text));
}

export function requireField<K extends keyof AnchorInfo>(info: AnchorInfo, key: K): NonNullable<AnchorInfo[K]> {
  const v = info[key];
  if (v === undefined || v === null || v === "") {
    throw new DiscoveryError(`stellar.toml of ${info.domain} has no ${String(key)}`);
  }
  return v as NonNullable<AnchorInfo[K]>;
}
