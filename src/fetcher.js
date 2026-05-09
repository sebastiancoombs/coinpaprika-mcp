// Coinpaprika v1 client. No API key on free tier (25k req/mo).
// Docs: https://api.coinpaprika.com

const BASE = "https://api.coinpaprika.com/v1";

async function callJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "money-tree/coinpaprika-mcp" } });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const e = new Error(`Coinpaprika upstream ${res.status}: ${text.slice(0, 240)}`);
    e.status = 502;
    throw e;
  }
  return res.json();
}

export async function fetchCoinpaprikaCoins({ search, limit }) {
  const data = await callJson(`${BASE}/coins`);
  let rows = Array.isArray(data) ? data : [];
  if (search) {
    const needle = String(search).toLowerCase();
    rows = rows.filter((r) => (r.name || "").toLowerCase().includes(needle) || (r.symbol || "").toLowerCase().includes(needle));
  }
  const cap = Math.max(1, Math.min(5000, Number(limit) || 200));
  rows = rows.slice(0, cap);
  return { source: "coinpaprika.com", endpoint: "coins", count: rows.length, results: rows };
}

export async function fetchCoinpaprikaTicker({ coin_id, quotes }) {
  if (!coin_id) { const e = new Error("`coin_id` is required"); e.status = 400; throw e; }
  const params = new URLSearchParams();
  if (quotes) params.set("quotes", String(quotes));
  const qs = params.toString();
  const url = `${BASE}/tickers/${encodeURIComponent(coin_id)}${qs ? `?${qs}` : ""}`;
  const data = await callJson(url);
  return { source: "coinpaprika.com", endpoint: "tickers/:id", coin_id, data };
}

export async function fetchCoinpaprikaGlobal() {
  const data = await callJson(`${BASE}/global`);
  return { source: "coinpaprika.com", endpoint: "global", data };
}
