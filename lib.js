// Shared client logic for the FabTally Valid MCP server.
//
// The Valid API lives at https://valid.fabtally.com. All five validators are
// paid (x402, USDC on Base). For a paid call with no payment this client returns
// the decoded x402 402 challenge (price, network, asset, payTo, resource) so the
// calling agent knows the price and can pay-and-retry. If the caller already has
// an x402 payment payload it is forwarded verbatim as the X-PAYMENT header. This
// client never holds a key.

export const BASE = (process.env.FABTALLY_VALID_BASE || "https://valid.fabtally.com").replace(/\/+$/, "");
const UA = "fabtally-valid-mcp/1.0 (+https://valid.fabtally.com)";

async function paymentChallenge(resp) {
  const hdr = resp.headers.get("payment-required") || resp.headers.get("PAYMENT-REQUIRED");
  let challenge = null;
  if (hdr) { try { challenge = JSON.parse(Buffer.from(hdr, "base64").toString("utf8")); } catch { /* ignore */ } }
  let body = null;
  try { body = await resp.json(); } catch { /* may be empty */ }
  return {
    payment_required: true,
    price_note:
      "This is a paid validation endpoint (x402, USDC on Base / eip155:8453). No payment was supplied, so here is the " +
      "payment challenge. To get the result: build an x402 payment authorization for the `accepts` entry below " +
      "(EIP-3009 transferWithAuthorization to payTo) and call this tool again with the resulting token in the " +
      "`x_payment` argument. Humans can instead prepay and use an X-FabTally-Key credit key against the HTTP API.",
    http_status: 402,
    challenge: challenge || body || null,
  };
}

// POST JSON to a Valid endpoint. Returns the JSON result on 200, the decoded
// x402 challenge on 402, or throws on other errors (which include the 400 message).
export async function postCheck(name, payload) {
  const { x_payment, ...body } = payload || {};
  const headers = { "user-agent": UA, "content-type": "application/json" };
  if (x_payment) headers["X-PAYMENT"] = x_payment;
  const r = await fetch(`${BASE}/v1/${name}`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000) });
  if (r.status === 402) return await paymentChallenge(r);
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!r.ok) {
    const msg = json && json.error ? json.error : `HTTP ${r.status}`;
    throw new Error(`${name}: ${msg}`);
  }
  return json;
}

export function ok(obj) { return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] }; }
export function fail(msg) { return { content: [{ type: "text", text: JSON.stringify({ error: String(msg) }, null, 2) }], isError: true }; }
