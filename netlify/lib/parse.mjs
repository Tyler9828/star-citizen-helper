// JS port of app/parse.py. Keep both in step.
// UEX data has nulls, numbers stored as text, and missing keys. Every helper
// here accepts that and never throws on a bad field.

import * as wiki from "./wiki.mjs";

// UEX category ids for the Loadouts tab. Checked against /categories on 2026-12-28.
export const LOADOUT_SLOTS = [
  { key: "shields", label: "Shields", group: "Ship components", category_ids: [23] },
  { key: "power_plants", label: "Power plants", group: "Ship components", category_ids: [21] },
  { key: "coolers", label: "Coolers", group: "Ship components", category_ids: [19] },
  { key: "quantum_drives", label: "Quantum drives", group: "Ship components", category_ids: [22] },
  { key: "ship_guns", label: "Ship guns", group: "Ship components", category_ids: [32], weapon: true },
  { key: "missiles", label: "Missiles", group: "Ship components", category_ids: [34], weapon: true },
  { key: "turrets", label: "Turrets", group: "Ship components", category_ids: [35], weapon: true },
  { key: "helmets", label: "Helmets", group: "Gear", category_ids: [3], gear: true },
  { key: "torso", label: "Torso armor", group: "Gear", category_ids: [5], gear: true },
  { key: "arms", label: "Arms armor", group: "Gear", category_ids: [1], gear: true },
  { key: "legs", label: "Legs armor", group: "Gear", category_ids: [4], gear: true },
  { key: "undersuits", label: "Undersuits", group: "Gear", category_ids: [24], gear: true },
  { key: "backpacks", label: "Backpacks", group: "Gear", category_ids: [2], gear: true },
  { key: "personal_weapons", label: "Personal weapons", group: "Gear", category_ids: [18], weapon: true },
];

export const MAX_OFFERS_PER_ITEM = 6;

export class UexDataError extends Error {
  constructor(message) {
    super(message);
    this.name = "UexDataError";
  }
}

export function num(value, fallback = 0.0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function whole(value, fallback = 0) {
  return Math.trunc(num(value, fallback));
}

export function text(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

export function sizeText(value) {
  return text(value);
}

export function envelopeData(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new UexDataError("UEX reply is not an object.");
  }
  if (payload.status === "ok" && Array.isArray(payload.data)) {
    return payload.data;
  }
  const message = text(payload.message) || text(payload.status) || "unknown error";
  throw new UexDataError("UEX reply was not ok: " + message);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseCommodities(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row) || row.id === null || row.id === undefined) continue;
    out.push({
      id: whole(row.id),
      name: text(row.name),
      code: text(row.code),
      kind: text(row.kind),
      price_buy: num(row.price_buy),
      price_sell: num(row.price_sell),
      is_illegal: whole(row.is_illegal),
      is_buyable: whole(row.is_buyable),
      is_sellable: whole(row.is_sellable),
    });
  }
  return out;
}

export function parsePricesAll(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row)) continue;
    out.push({
      id_commodity: whole(row.id_commodity),
      id_terminal: whole(row.id_terminal),
      price_buy: num(row.price_buy),
      price_sell: num(row.price_sell),
      scu_buy: whole(row.scu_buy),
      scu_sell: whole(row.scu_sell),
      scu_sell_stock: whole(row.scu_sell_stock),
      status_buy: whole(row.status_buy),
      status_sell: whole(row.status_sell),
      container_sizes: text(row.container_sizes),
      commodity_name: text(row.commodity_name),
      terminal_name: text(row.terminal_name),
      date_modified: whole(row.date_modified),
    });
  }
  return out;
}

export function parseTerminals(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row) || row.id === null || row.id === undefined) continue;
    out.push({
      id: whole(row.id),
      name: text(row.name),
      fullname: text(row.fullname),
      displayname: text(row.displayname),
      code: text(row.code),
      type: text(row.type),
      star_system_name: text(row.star_system_name),
      planet_name: text(row.planet_name),
      orbit_name: text(row.orbit_name),
      moon_name: text(row.moon_name),
      city_name: text(row.city_name),
      outpost_name: text(row.outpost_name),
      space_station_name: text(row.space_station_name),
      is_available_live: whole(row.is_available_live),
    });
  }
  return out;
}

export function parseVehicles(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row) || row.id === null || row.id === undefined) continue;
    const nameFull = text(row.name_full) || text(row.name);
    out.push({
      id: whole(row.id),
      name: text(row.name),
      name_full: nameFull,
      company_name: text(row.company_name),
      scu: whole(row.scu),
      crew: text(row.crew),
      is_ground_vehicle: whole(row.is_ground_vehicle),
      is_cargo: whole(row.is_cargo),
      is_concept: whole(row.is_concept),
      pad_type: text(row.pad_type),
      container_sizes: text(row.container_sizes),
    });
  }
  out.sort((a, b) => {
    const an = a.name_full.toLowerCase();
    const bn = b.name_full.toLowerCase();
    if (an < bn) return -1;
    if (an > bn) return 1;
    return a.id - b.id;
  });
  return out;
}

export function parseItems(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row) || row.id === null || row.id === undefined) continue;
    out.push({
      id: whole(row.id),
      name: text(row.name),
      uuid: text(row.uuid),
      category_id: whole(row.id_category),
      category: text(row.category),
      section: text(row.section),
      size: sizeText(row.size),
      company_name: text(row.company_name),
    });
  }
  return out;
}

export function parseItemPrices(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!isObject(row)) continue;
    out.push({
      id_item: whole(row.id_item),
      id_category: whole(row.id_category),
      id_terminal: whole(row.id_terminal),
      terminal_name: text(row.terminal_name),
      price_buy: num(row.price_buy),
      price_sell: num(row.price_sell),
      date_modified: whole(row.date_modified),
    });
  }
  return out;
}

export function placeFromTerminal(terminal, fallback = "") {
  if (!terminal) return fallback;
  const parts = [];
  for (const key of ["planet_name", "orbit_name", "moon_name"]) {
    if (terminal[key]) {
      parts.push(terminal[key]);
      break;
    }
  }
  for (const key of ["city_name", "outpost_name", "space_station_name"]) {
    if (terminal[key]) {
      parts.push(terminal[key]);
      break;
    }
  }
  if (terminal.star_system_name) parts.push(terminal.star_system_name);
  if (!parts.length && terminal.name) parts.push(terminal.name);
  const unique = Array.from(new Set(parts));
  return unique.join(", ") || fallback;
}

export function terminalMap(terminals) {
  const map = new Map();
  for (const t of terminals || []) {
    if (t && t.id !== null && t.id !== undefined) map.set(Number(t.id), t);
  }
  return map;
}

export function summarizeCommodities(commodities, prices, terminals = null) {
  const tmap = terminalMap(terminals);
  const bestBuy = new Map();
  const bestSell = new Map();
  const buyCount = new Map();
  const sellCount = new Map();
  const names = new Map();

  for (const row of prices || []) {
    const cid = whole(row.id_commodity);
    if (!cid) continue;
    if (row.commodity_name) names.set(cid, text(row.commodity_name));
    const pBuy = num(row.price_buy);
    const pSell = num(row.price_sell);
    if (pBuy > 0) {
      buyCount.set(cid, (buyCount.get(cid) || 0) + 1);
      const cur = bestBuy.get(cid);
      if (!cur || pBuy < cur.price) {
        bestBuy.set(cid, {
          price: pBuy,
          terminal_id: whole(row.id_terminal),
          terminal: text(row.terminal_name),
        });
      }
    }
    if (pSell > 0) {
      sellCount.set(cid, (sellCount.get(cid) || 0) + 1);
      const cur = bestSell.get(cid);
      if (!cur || pSell > cur.price) {
        bestSell.set(cid, {
          price: pSell,
          terminal_id: whole(row.id_terminal),
          terminal: text(row.terminal_name),
        });
      }
    }
  }

  const out = [];
  for (const com of commodities || []) {
    const cid = whole(com.id);
    if (!cid) continue;
    const name = text(com.name) || names.get(cid) || "";
    const bb = bestBuy.get(cid);
    const bs = bestSell.get(cid);
    const bbTerm = bb ? tmap.get(bb.terminal_id) : null;
    const bsTerm = bs ? tmap.get(bs.terminal_id) : null;
    let margin = 0.0;
    if (bb && bs) margin = bs.price - bb.price;
    out.push({
      id: cid,
      name,
      code: text(com.code),
      kind: text(com.kind),
      is_illegal: whole(com.is_illegal),
      avg_buy: num(com.price_buy),
      avg_sell: num(com.price_sell),
      best_buy: bb ? bb.price : 0.0,
      buy_terminal: bb ? bb.terminal : "",
      buy_place: placeFromTerminal(bbTerm, bb ? bb.terminal : ""),
      best_sell: bs ? bs.price : 0.0,
      sell_terminal: bs ? bs.terminal : "",
      sell_place: placeFromTerminal(bsTerm, bs ? bs.terminal : ""),
      margin,
      buy_count: buyCount.get(cid) || 0,
      sell_count: sellCount.get(cid) || 0,
    });
  }
  out.sort((a, b) => {
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return out;
}

export function newestReportTime(prices) {
  let newest = 0;
  for (const row of prices || []) {
    const ts = whole(row.date_modified);
    if (ts > newest) newest = ts;
  }
  return newest;
}

export function offersByItem(priceRows) {
  const offers = new Map();
  for (const row of priceRows || []) {
    const itemId = whole(row.id_item);
    const price = num(row.price_buy);
    if (!itemId || price <= 0) continue;
    if (!offers.has(itemId)) offers.set(itemId, []);
    offers.get(itemId).push({
      terminal_id: whole(row.id_terminal),
      terminal: text(row.terminal_name),
      price,
      updated: whole(row.date_modified),
    });
  }
  for (const list of offers.values()) {
    list.sort((a, b) => {
      if (a.price !== b.price) return a.price - b.price;
      const an = a.terminal.toLowerCase();
      const bn = b.terminal.toLowerCase();
      return an < bn ? -1 : an > bn ? 1 : 0;
    });
  }
  return offers;
}

export function buildSlotItems(slot, itemsByCategory, offers, weaponStats = null, armorStats = null) {
  const rows = [];
  const seen = new Set();
  const isWeapon = Boolean(slot.weapon);
  const isGear = Boolean(slot.gear);
  for (const categoryId of slot.category_ids) {
    for (const item of itemsByCategory[categoryId] || []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const itemOffers = offers.get(item.id) || [];
      const row = {
        id: item.id,
        name: item.name,
        company: item.company_name,
        size: item.size,
        category: item.category,
        section: item.section,
        price_min: itemOffers.length ? itemOffers[0].price : 0.0,
        offers: itemOffers.slice(0, MAX_OFFERS_PER_ITEM),
        offer_count: itemOffers.length,
        updated: itemOffers.length ? itemOffers[0].updated : 0,
      };
      if (isWeapon) {
        const info = weaponStats ? wiki.lookup(weaponStats, item.uuid, item.name) : null;
        row.damage = info && info.damage !== undefined ? info.damage : null;
        row.dps = info && info.dps !== undefined ? info.dps : null;
        row.weapon_type = info && info.weapon_type ? info.weapon_type : "";
        row.dps_rank = null;
      } else if (isGear) {
        const info = armorStats ? wiki.lookup(armorStats, item.uuid, item.name) : null;
        row.weight_class = info && info.weight_class ? info.weight_class : "";
        row.damage_reduction = info && info.damage_reduction !== undefined ? info.damage_reduction : null;
      }
      rows.push(row);
    }
  }
  if (isWeapon) wiki.rankByDps(rows);
  rows.sort((a, b) => {
    const ap = a.price_min > 0 ? 0 : 1;
    const bp = b.price_min > 0 ? 0 : 1;
    if (ap !== bp) return ap - bp;
    if (a.price_min !== b.price_min) return a.price_min - b.price_min;
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return rows;
}
