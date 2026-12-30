import { getTransaction, type Sep31Transaction } from "./sep31.js";
import type { FetchLike } from "./http.js";

/** Statuses where the receiving anchor waits for the sender to supply more data. */
export const NEEDS_INFO = ["pending_customer_info_update", "pending_transaction_info_update"] as const;

export const TERMINAL = ["completed", "refunded", "expired", "error"] as const;

export function isTerminal(status: string): boolean {
  return (TERMINAL as readonly string[]).includes(status);
}

export interface PollOptions {
  server: string;
  jwt: string;
  id: string;
  fetch?: FetchLike;
  intervalMs?: number;
  timeoutMs?: number;
  /** Called on every status change. */
  onUpdate?: (tx: Sep31Transaction) => void;
}

/**
 * Poll until the transaction is terminal or needs customer info
 * (`pending_customer_info_update` / `pending_transaction_info_update`; the caller must surface the
 * required fields: SEP-12 PUT /customer for the first, SEP-31 PATCH for the second).
 */
export async function waitForStatus(opts: PollOptions): Promise<Sep31Transaction> {
  const interval = opts.intervalMs ?? 3000;
  const deadline = Date.now() + (opts.timeoutMs ?? 10 * 60_000);
  let last = "";
  for (;;) {
    const tx = await getTransaction(opts, opts.id);
    if (tx.status !== last) {
      last = tx.status;
      opts.onUpdate?.(tx);
    }
    if (isTerminal(tx.status) || (NEEDS_INFO as readonly string[]).includes(tx.status)) return tx;
    if (Date.now() >= deadline) return tx;
    await new Promise((r) => setTimeout(r, interval));
  }
}
