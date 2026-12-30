import http from "node:http";
import { Keypair, Networks, WebAuth } from "@stellar/stellar-sdk";

export interface MockAnchor {
  url: string;
  host: string;
  signer: Keypair;
  txs: Map<string, Record<string, unknown>>;
  requests: { method: string; path: string; auth?: string; body: string }[];
  close(): Promise<void>;
}

/** Local mock anchor: stellar.toml, SEP-10, SEP-12, SEP-31. */
export async function startMockAnchor(
  opts: { destination?: string; statuses?: string[]; customerInfoNeeded?: boolean } = {},
): Promise<MockAnchor> {
  const signer = Keypair.random();
  const txs = new Map<string, Record<string, unknown>>();
  const requests: MockAnchor["requests"] = [];
  const statuses = [...(opts.statuses ?? ["completed"])];
  let base = "";
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks).toString();
    const u = new URL(req.url ?? "/", base);
    requests.push({ method: req.method ?? "", path: u.pathname, auth: req.headers.authorization, body });
    const json = (code: number, data: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (u.pathname === "/.well-known/stellar.toml") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(
        [
          `# comment`,
          `NETWORK_PASSPHRASE="${Networks.TESTNET}"`,
          `SIGNING_KEY="${signer.publicKey()}"`,
          `WEB_AUTH_ENDPOINT="${base}/auth"`,
          `DIRECT_PAYMENT_SERVER="${base}/sep31"`,
          `ANCHOR_QUOTE_SERVER="${base}/sep38"`,
          `KYC_SERVER="${base}/sep12"`,
          `[[CURRENCIES]]`,
          `code="USDC"`,
          `issuer="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"`,
        ].join("\n"),
      );
      return;
    }
    if (u.pathname === "/auth" && req.method === "GET") {
      const account = u.searchParams.get("account") as string;
      const xdr = WebAuth.buildChallengeTx(
        signer,
        account,
        u.searchParams.get("home_domain") as string,
        300,
        Networks.TESTNET,
        new URL(base).host,
      );
      json(200, { transaction: xdr, network_passphrase: Networks.TESTNET });
      return;
    }
    if (u.pathname === "/auth" && req.method === "POST") {
      json(200, { token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl" });
      return;
    }
    if (u.pathname === "/sep31/info") {
      json(200, { receive: { USDC: { enabled: true, min_amount: 1, max_amount: 1000, fee_fixed: 1 } } });
      return;
    }
    if (u.pathname === "/sep31/transactions" && req.method === "POST") {
      if (opts.customerInfoNeeded) {
        json(400, { error: "customer_info_needed", type: "sep31-receiver" });
        return;
      }
      const id = `tx-${txs.size + 1}`;
      txs.set(id, { id, status: "pending_sender" });
      json(201, {
        id,
        stellar_account_id: opts.destination ?? Keypair.random().publicKey(),
        stellar_memo_type: "text",
        stellar_memo: `memo-${id}`,
      });
      return;
    }
    const m = /^\/sep31\/transactions\/([^/]+)$/.exec(u.pathname);
    if (m && req.method === "GET") {
      const id = m[1] as string;
      const status = statuses.length > 1 ? (statuses.shift() as string) : (statuses[0] as string);
      json(200, { transaction: { id, status } });
      return;
    }
    if (m && req.method === "PATCH") {
      json(200, {});
      return;
    }
    if (u.pathname === "/sep12/customer" && req.method === "PUT") {
      json(202, { id: "cust-1" });
      return;
    }
    if (u.pathname === "/sep12/customer") {
      json(200, { status: "ACCEPTED", id: "cust-1" });
      return;
    }
    json(404, { error: "not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  base = `http://127.0.0.1:${port}`;
  return {
    url: base,
    host: `127.0.0.1:${port}`,
    signer,
    txs,
    requests,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
