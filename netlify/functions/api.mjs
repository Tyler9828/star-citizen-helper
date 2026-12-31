// Netlify Function for Star Citizen Helper.
// Answers every /api/... call for the website and proxies UEX.
// The UEX token comes from process.env.UEX_TOKEN and never leaves the server.

import { createRequire } from "node:module";
import * as uex from "../lib/uex.mjs";
import * as parse from "../lib/parse.mjs";
import * as routes from "../lib/routes.mjs";
import * as wiki from "../lib/wiki.mjs";

const require = createRequire(import.meta.url);
const CONTENT_FILE = require("../../content/new_content.json");

export const config = { path: "/api/*" };

const VERSION = "0.1.0";
const MAX_CARGO_SCU = 2000;
const REQUIRED_CONTENT_KEYS = ["patch", "title", "sections", "ships", "links", "sources"];

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function staleWarnings(...pairs) {
  const out = [];
  for (const [label, res] of pairs) {
    if (res && res.stale) {
      out.push(label + ": " + (res.error || "showing saved data."));
    }
  }
  return out;
}

async function optionalResource(name) {
  try {
    return [await uex.resource(name), null];
  } catch (err) {
    return [null, String(err.message || err)];
  }
}

function shipsFromVehicles(vehicles) {
  return vehicles.filter((v) => !v.is_concept && !v.is_ground_vehicle);
}

function apiStatus() {
  const [token, source] = uex.getToken();
  return {
    version: VERSION,
    mode: "site",
    has_token: Boolean(token),
    token_source: source,
    cache: uex.cacheSummary(),
  };
}

async function apiTradingData() {
  const [comRes, priceRes, termRes, vehPair] = await Promise.all([
    uex.resource("commodities"),
    uex.resource("commodities_prices_all"),
    uex.resource("terminals"),
    optionalResource("vehicles"),
  ]);
  const [vehiclesRes, vehiclesError] = vehPair;

  const commodities = parse.parseCommodities(comRes.data);
  const prices = parse.parsePricesAll(priceRes.data);
  const terminals = parse.parseTerminals(termRes.data);
  const table = parse.summarizeCommodities(commodities, prices, terminals);

  const vehicles = vehiclesRes ? parse.parseVehicles(vehiclesRes.data) : [];
  const ships = shipsFromVehicles(vehicles).map((v) => ({
    id: v.id,
    name: v.name,
    name_full: v.name_full,
    company: v.company_name,
    scu: v.scu,
    crew: v.crew,
  }));
  ships.sort((a, b) => {
    if (b.scu !== a.scu) return b.scu - a.scu;
    const an = a.name_full.toLowerCase();
    const bn = b.name_full.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });

  const systems = Array.from(
    new Set(terminals.map((t) => t.star_system_name).filter(Boolean))
  ).sort();

  const warnings = staleWarnings(
    ["Commodities", comRes],
    ["Prices", priceRes],
    ["Terminals", termRes]
  );
  if (vehiclesError) warnings.push("Ship list: " + vehiclesError);

  return {
    commodities: table,
    ships,
    systems,
    updated: {
      fetched_at: priceRes.fetched_at,
      newest_report: parse.newestReportTime(prices),
      stale: [comRes, priceRes, termRes].some((r) => r && r.stale),
    },
    warnings,
  };
}

async function apiTradingRoutes(qs) {
  const cargoRaw = parse.whole(qs.get("cargo") || "8", 8) || 8;
  const cargo = Math.max(1, Math.min(MAX_CARGO_SCU, cargoRaw));
  const budget = Math.max(0, parse.whole(qs.get("budget") || "0", 0));
  const system = parse.text(qs.get("system") || "");
  const commodityId = Math.max(0, parse.whole(qs.get("commodity_id") || "0", 0));

  const [priceRes, termRes] = await Promise.all([
    uex.resource("commodities_prices_all"),
    uex.resource("terminals"),
  ]);
  const prices = parse.parsePricesAll(priceRes.data);
  const terminals = parse.parseTerminals(termRes.data);

  const computed = routes.buildComputedRoutes(
    prices,
    terminals,
    cargo,
    budget,
    system,
    commodityId
  );
  const top = routes.topRoutes(computed, routes.DEFAULT_TOP_ROUTES);

  const notes = staleWarnings(["Prices", priceRes], ["Terminals", termRes]);
  let uexCommon = [];
  if (commodityId > 0) {
    try {
      const res = await uex.routesForCommodity(commodityId);
      uexCommon = routes.normalizeUexRoutes(res.data, cargo, budget, system).slice(0, 60);
      notes.push(...staleWarnings(["UEX common routes", res]));
      if (!uexCommon.length) {
        notes.push("UEX has no common routes for this commodity with these filters.");
      }
    } catch (err) {
      notes.push("UEX common routes could not load: " + String(err.message || err));
    }
  } else {
    notes.push(
      "Pick one commodity to also see UEX common routes. The list below is worked out from all live prices."
    );
  }

  return {
    computed: top,
    uex_common: uexCommon,
    cargo,
    budget,
    system,
    commodity_id: commodityId,
    updated: {
      fetched_at: priceRes.fetched_at,
      newest_report: parse.newestReportTime(prices),
    },
    notes,
  };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(limit, items.length); i++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

async function optionalWeaponStats() {
  try {
    return [await wiki.weaponStats(), null];
  } catch (err) {
    return [null, String(err.message || err)];
  }
}

async function optionalArmorStats() {
  try {
    return [await wiki.armorStats(), null];
  } catch (err) {
    return [null, String(err.message || err)];
  }
}

async function apiLoadoutsData() {
  const categoryIds = [];
  for (const slot of parse.LOADOUT_SLOTS) {
    for (const cid of slot.category_ids) {
      if (!categoryIds.includes(cid)) categoryIds.push(cid);
    }
  }

  const pricePromise = uex.resource("items_prices_all");
  const catPromise = mapLimit(categoryIds, 6, async (cid) => {
    const res = await uex.itemsForCategory(cid);
    return [cid, res];
  });
  const vehPromise = optionalResource("vehicles");
  const wikiPromise = optionalWeaponStats();
  const armorPromise = optionalArmorStats();

  const [priceRes, catPairs, vehPair, wikiPair, armorPair] = await Promise.all([
    pricePromise,
    catPromise,
    vehPromise,
    wikiPromise,
    armorPromise,
  ]);
  const [vehiclesRes, vehiclesError] = vehPair;
  const [weaponStatsRes, wikiError] = wikiPair;
  const [armorStatsRes, armorError] = armorPair;

  const categoryItems = {};
  const categoryUpdated = {};
  for (const [cid, res] of catPairs) {
    categoryItems[cid] = parse.parseItems(res.data);
    categoryUpdated[cid] = res.fetched_at;
  }

  const prices = parse.parseItemPrices(priceRes.data);
  const offers = parse.offersByItem(prices);

  const slots = [];
  for (const slot of parse.LOADOUT_SLOTS) {
    const items = parse.buildSlotItems(slot, categoryItems, offers, weaponStatsRes, armorStatsRes);
    const priced = items.filter((item) => item.price_min > 0).length;
    slots.push({
      key: slot.key,
      label: slot.label,
      group: slot.group,
      weapon: Boolean(slot.weapon),
      gear: Boolean(slot.gear),
      items,
      item_count: items.length,
      priced_count: priced,
    });
  }

  const vehicles = vehiclesRes ? parse.parseVehicles(vehiclesRes.data) : [];
  const ships = shipsFromVehicles(vehicles);
  const ground = vehicles.filter((v) => v.is_ground_vehicle && !v.is_concept);

  const notes = [
    "UEX does not list slot sizes for each ship. Pick a ship to see its cargo and crew, " +
      "then filter by component size. The app shows what UEX has: component size and class, " +
      "shop, and price. It does not guess what fits your ship.",
    "UEX has no separate thruster category in its item list yet, so thrusters are not shown.",
    "Armor weight class and damage reduction come from the Star Citizen Wiki API, checked 2026-12-31. " +
      "Damage reduction follows the game classes: flight suit / undersuit 10%, light 20%, medium 30%, heavy 40%, super heavy / specialized 50%.",
  ];
  const warnings = staleWarnings(["Item prices", priceRes]);
  if (vehiclesError) warnings.push("Ship list: " + vehiclesError);
  if (wikiError) warnings.push("Weapon damage data: " + wikiError);
  else if (weaponStatsRes && weaponStatsRes.stale) {
    warnings.push("Weapon damage data: " + (weaponStatsRes.error || "showing saved data."));
  }
  if (armorError) warnings.push("Armor weight class data: " + armorError);
  else if (armorStatsRes && armorStatsRes.stale) {
    warnings.push("Armor weight class data: " + (armorStatsRes.error || "showing saved data."));
  }

  const updatedValues = Object.values(categoryUpdated);
  return {
    slots,
    ships,
    ground_vehicles: ground,
    updated: {
      fetched_at: priceRes.fetched_at,
      newest_report: parse.newestReportTime(prices),
      categories_fetched_at: updatedValues.length ? Math.max(...updatedValues) : 0,
    },
    notes,
    warnings,
  };
}

function apiNewContent() {
  if (!CONTENT_FILE || typeof CONTENT_FILE !== "object" || Array.isArray(CONTENT_FILE)) {
    throw new parse.UexDataError("The New Content file must contain one JSON object.");
  }
  const missing = REQUIRED_CONTENT_KEYS.filter((key) => !(key in CONTENT_FILE));
  if (missing.length) {
    throw new parse.UexDataError("The New Content file is missing: " + missing.join(", "));
  }
  return CONTENT_FILE;
}

export default async function handler(request) {
  const url = new URL(request.url);
  const route = url.pathname;
  const method = (request.method || "GET").toUpperCase();

  try {
    if (method === "GET") {
      if (route === "/api/status") return json(apiStatus());
      if (route === "/api/trading/data") return json(await apiTradingData());
      if (route === "/api/trading/routes") return json(await apiTradingRoutes(url.searchParams));
      if (route === "/api/loadouts/data") return json(await apiLoadoutsData());
      if (route === "/api/newcontent") return json(apiNewContent());
      return json({ error: "Unknown page or API path." }, 404);
    }
    if (method === "POST") {
      if (route === "/api/refresh") {
        const removed = uex.clearCache();
        const payload = apiStatus();
        payload.removed = removed;
        return json(payload);
      }
      if (route === "/api/settings") {
        return json(
          {
            error:
              "Token settings are only in the local app. On the website the UEX token is set on the server.",
          },
          403
        );
      }
      return json({ error: "Unknown API path." }, 404);
    }
    return json({ error: "Method not allowed." }, 405);
  } catch (err) {
    const message = String((err && err.message) || err);
    if (err instanceof uex.UexError) return json({ error: message }, 502);
    if (err instanceof parse.UexDataError) return json({ error: message }, 502);
    return json({ error: "Something went wrong in the app: " + message }, 500);
  }
}
