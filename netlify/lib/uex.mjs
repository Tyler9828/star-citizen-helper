// UEX API 2.0 client with an in-memory cache for the Netlify Function.
// The token comes from the UEX_TOKEN environment variable on the site.
// It is only sent to UEX and is never returned or logged.

export const BASE_URL = "https://api.uexcorp.uk/2.0/";
export const USER_AGENT = "StarCitizenHelper/0.1 (website)";

export const RESOURCES = {
  commodities: { path: "commodities", params: {}, ttl: 3600 },
  commodities_prices_all: { path: "commodities_prices_all", params: {}, ttl: 1800 },
  terminals: { path: "terminals", params: {}, ttl: 43200 },
  items_prices_all: { path: "items_prices_all", params: {}, ttl: 43200 },
  vehicles: { path: "vehicles", params: {}, ttl: 43200 },
  categories: { path: "categories", params: {}, ttl: 86400 },
};

export const CACHE_TTL_ROUTES = 1800;
export const CACHE_TTL_ITEMS = 86400;

// Keep the cache on globalThis so a warm function keeps it between calls.
const store = (globalThis.__schUexCache = globalThis.__schUexCache || {
  data: new Map(), // key -> { fetched_at, data }
  locks: new Map(), // key -> Promise chain tail
});

export class UexError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "UexError";
    this.status = status;
  }
}

export function getToken() {
  const token = String(process.env.UEX_TOKEN || "").trim();
  return token ? [token, "env"] : ["", null];
}

export async function apiGet(path, params = null, timeoutMs = 60000) {
  let url = BASE_URL + String(path).replace(/^\/+/, "");
  if (params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== null && v !== undefined && v !== "") qs.set(k, String(v));
    }
    const text = qs.toString();
    if (text) url += "?" + text;
  }
  const headers = { "User-Agent": USER_AGENT, Accept: "application/json" };
  const [token] = getToken();
  if (token) headers.Authorization = "Bearer " + token;

  let response;
  try {
    response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new UexError("Could not reach UEX. Check your internet connection.");
  }

  if (!response.ok) {
    const code = response.status;
    if (code === 401 || code === 403) {
      throw new UexError(
        "UEX refused the request (HTTP " + code + "). Check the UEX token on the server.",
        code
      );
    }
    if (code === 429) {
      throw new UexError(
        "UEX is limiting requests right now (HTTP 429). Wait a minute and try again.",
        code
      );
    }
    throw new UexError("UEX returned an error (HTTP " + code + ").", code);
  }

  let payload;
  try {
    payload = await response.json();
  } catch (err) {
    throw new UexError("UEX sent a reply the app could not read.");
  }
  if (!payload || typeof payload !== "object" || payload.status !== "ok") {
    let message = "";
    if (payload && typeof payload === "object") {
      message = String(payload.message || payload.status || "");
    }
    throw new UexError(
      "UEX did not return ok data" + (message ? ": " + message : ".") + " "
    );
  }
  if (!Array.isArray(payload.data)) {
    throw new UexError("UEX sent an unexpected reply.");
  }
  return payload.data;
}

async function withKeyLock(key, fn) {
  const previous = store.locks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  store.locks.set(key, previous.then(() => current));
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (store.locks.get(key) === current) store.locks.delete(key);
  }
}

export async function cached(key, path, params = null, ttl = 1800) {
  return withKeyLock(key, async () => {
    const now = Math.floor(Date.now() / 1000);
    const saved = store.data.get(key);
    if (saved && now - Number(saved.fetched_at || 0) < ttl) {
      return {
        data: saved.data,
        fetched_at: Number(saved.fetched_at),
        stale: false,
        error: null,
      };
    }
    let data;
    try {
      data = await apiGet(path, params);
    } catch (err) {
      if (saved) {
        return {
          data: saved.data,
          fetched_at: Number(saved.fetched_at || 0),
          stale: true,
          error: String(err.message || err),
        };
      }
      throw err;
    }
    store.data.set(key, { fetched_at: now, data });
    return { data, fetched_at: now, stale: false, error: null };
  });
}

export function resource(name) {
  const info = RESOURCES[name];
  if (!info) throw new UexError("Unknown UEX resource.");
  return cached(name, info.path, info.params, info.ttl);
}

export function itemsForCategory(categoryId) {
  return cached(
    "items_cat_" + Math.trunc(categoryId),
    "items",
    { id_category: Math.trunc(categoryId) },
    CACHE_TTL_ITEMS
  );
}

export function routesForCommodity(commodityId) {
  return cached(
    "routes_commodity_" + Math.trunc(commodityId),
    "commodities_routes",
    { id_commodity: Math.trunc(commodityId) },
    CACHE_TTL_ROUTES
  );
}

export function cacheSummary() {
  const out = {};
  for (const [key, value] of store.data.entries()) {
    if (value && value.fetched_at) out[key] = Number(value.fetched_at);
  }
  return out;
}

export function clearCache() {
  const removed = store.data.size;
  store.data.clear();
  return removed;
}
