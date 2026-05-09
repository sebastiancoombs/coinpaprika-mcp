import { Hono } from "hono";
import { paymentMiddleware } from "x402-hono";
import { paidCallsCapture, mountPaidCallsAdmin } from "./paid-calls.js";
import { createFacilitatorConfig } from "@coinbase/x402";
import { fetchCoinpaprikaCoins, fetchCoinpaprikaGlobal, fetchCoinpaprikaTicker } from "./fetcher.js";
import { mcpHandler, mcpInfoHandler } from "./mcp.js";

import agentCard from "./static/.well-known/agent-card.json" with { type: "json" };
import mcpManifest from "./static/.well-known/mcp.json" with { type: "json" };
import aiPlugin from "./static/.well-known/ai-plugin.json" with { type: "json" };
import openapiYaml from "./static/openapi.yaml";
import agentDiscoveryHtml from "./static/agent-discovery.html";

const PAY_TO = process.env.PAY_TO_ADDRESS;
const NETWORK = process.env.X402_NETWORK || "base";
const FACILITATOR_URL = process.env.X402_FACILITATOR_URL;
const CDP_API_KEY_ID = process.env.CDP_API_KEY_ID;
const CDP_API_KEY_SECRET = process.env.CDP_API_KEY_SECRET;

const FACILITATOR =
  CDP_API_KEY_ID && CDP_API_KEY_SECRET
    ? createFacilitatorConfig(CDP_API_KEY_ID, CDP_API_KEY_SECRET)
    : FACILITATOR_URL
    ? { url: FACILITATOR_URL }
    : undefined;

const SERVICE_SLUG = "coinpaprika-mcp";
const PRICE_BY_PATH = {
  "/v1/coins": 5000,
  "/v1/ticker": 5000,
  "/v1/global": 5000,
};

const app = new Hono();

app.get("/healthz", (c) =>
  c.json({
    ok: true,
    service: "coinpaprika-mcp",
    sources: ["Coinpaprika API v1"],
  })
);

// Discovery surfaces — UNPAID. Mounted before the paywall.
app.get("/.well-known/agent-card.json", (c) => c.json(agentCard));
app.get("/.well-known/mcp.json", (c) => c.json(mcpManifest));
app.get("/.well-known/ai-plugin.json", (c) => c.json(aiPlugin));
app.get("/openapi.yaml", (c) =>
  c.text(openapiYaml, 200, { "content-type": "application/yaml" })
);
app.get("/agent-discovery", (c) => c.html(agentDiscoveryHtml));

// MCP transport — unpaid (catalog discovery).
app.get("/mcp", mcpInfoHandler);
app.post("/mcp", mcpHandler);

app.get("/", (c) =>
  c.json({
    service: "coinpaprika-mcp",
    version: "0.1.0",
    description: "Pay-per-call MCP for Coinpaprika's free crypto market API (coins, tickers, exchanges, global stats \u2014 no API key on free tier). USDC on Base via x402.",
    source: { name: "Coinpaprika API v1", url: "https://api.coinpaprika.com", docs: "https://api.coinpaprika.com" },
    endpoints: {
      "POST /v1/coins": { price: "$0.005", network: NETWORK, source: "Coinpaprika API v1" },
      "POST /v1/ticker": { price: "$0.005", network: NETWORK, source: "Coinpaprika API v1" },
      "POST /v1/global": { price: "$0.005", network: NETWORK, source: "Coinpaprika API v1" }
    },
    pay_to: PAY_TO || null,
    repo: "https://github.com/sebastiancoombs/coinpaprika-mcp",
  })
);

if (PAY_TO) {
  app.use(
    paymentMiddleware(
      PAY_TO,
      {
        "POST /v1/coins": {
          price: "$0.005",
          network: NETWORK,
          config: {
            description: "Full crypto coin universe (id, name, symbol, rank, type) \u2014 Coinpaprika /v1/coins. $0.005.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {
              search: { type: "string", description: "Substring filter on name/symbol (optional)", example: "bitcoin" },
              limit: { type: "integer", description: "Max rows (1\u20135000)", example: 200 },
              },
            },
          },
        },
        "POST /v1/ticker": {
          price: "$0.005",
          network: NETWORK,
          config: {
            description: "Live ticker (price, volume, market cap, % changes) for a coin id. $0.005.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {
              coin_id: { type: "string", description: "Coinpaprika coin id (e.g., btc-bitcoin)", example: "btc-bitcoin" },
              quotes: { type: "string", description: "Comma-separated quote currencies (USD,EUR,BTC,ETH)", example: "USD" },
              },
            },
          },
        },
        "POST /v1/global": {
          price: "$0.005",
          network: NETWORK,
          config: {
            description: "Global crypto market stats (total market cap, 24h volume, BTC dominance, active markets). $0.005.",
            discoverable: true,
            inputSchema: {
              bodyType: "json",
              bodyFields: {

              },
            },
          },
        },
      },
      FACILITATOR
    )
  );
  app.use(paidCallsCapture({ service: SERVICE_SLUG, priceByPath: PRICE_BY_PATH }));
  console.log(
    `[startup] facilitator=${
      CDP_API_KEY_ID && CDP_API_KEY_SECRET
        ? "coinbase-cdp"
        : FACILITATOR_URL || "x402.org-default"
    }`
  );
} else {
  console.warn("[startup] PAY_TO_ADDRESS not set — running in UNPAID mode.");
}

app.post("/v1/coins", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const { search, limit } = body || {};
  try {
    const out = await fetchCoinpaprikaCoins({ search, limit });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchCoinpaprikaCoins_failed", message: String(err.message || err) }, status);
  }
});

app.post("/v1/ticker", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const { coin_id, quotes } = body || {};
  try {
    const out = await fetchCoinpaprikaTicker({ coin_id, quotes });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchCoinpaprikaTicker_failed", message: String(err.message || err) }, status);
  }
});

app.post("/v1/global", async (c) => {
  let body;
  try { body = await c.req.json(); } catch { body = {}; }
  const {  } = body || {};
  try {
    const out = await fetchCoinpaprikaGlobal({  });
    return c.json(out);
  } catch (err) {
    const status = err.status || 500;
    return c.json({ error: "fetchCoinpaprikaGlobal_failed", message: String(err.message || err) }, status);
  }
});

mountPaidCallsAdmin(app);

export { app };
