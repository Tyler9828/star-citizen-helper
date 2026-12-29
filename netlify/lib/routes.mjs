// JS port of app/routes.py. Keep both in step.
// All profit numbers are in aUEC. Buy and sell prices are per SCU.

import * as parse from "./parse.mjs";

export const MAX_PAIRS_PER_COMMODITY = 5;
export const DEFAULT_TOP_ROUTES = 80;

export function placeText(terminal, fallback = "") {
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
  return Array.from(new Set(parts)).join(", ") || fallback;
}

export function estimateRun(buyPrice, sellPrice, cargoScu, stockScu = 0, demandScu = 0, budget = 0) {
  const cargo = Math.max(0, parse.whole(cargoScu));
  const buy = Math.max(0.0, parse.num(buyPrice));
  const sell = Math.max(0.0, parse.num(sellPrice));
  const margin = sell - buy;

  let maxHaul = cargo;
  const stock = Math.max(0, parse.whole(stockScu));
  const demand = Math.max(0, parse.whole(demandScu));
  if (stock > 0) maxHaul = Math.min(maxHaul, stock);
  if (demand > 0) maxHaul = Math.min(maxHaul, demand);
  maxHaul = Math.max(0, maxHaul);

  let runHaul = maxHaul;
  const budgetLimit = Math.max(0, parse.whole(budget));
  if (budgetLimit > 0 && buy > 0) {
    runHaul = Math.min(maxHaul, Math.floor(budgetLimit / buy));
  }

  return {
    margin_per_scu: margin,
    max_haul_scu: maxHaul,
    trip_cost: maxHaul * buy,
    profit_per_trip: maxHaul * margin,
    run_scu: runHaul,
    run_cost: runHaul * buy,
    run_profit: runHaul * margin,
    budget_limited: runHaul < maxHaul,
  };
}

function terminalSystem(terminals, terminalId) {
  const t = terminals.get(terminalId);
  return t ? parse.text(t.star_system_name) : "";
}

export function buildComputedRoutes(
  prices,
  terminals,
  cargoScu,
  budget = 0,
  system = "",
  commodityId = 0,
  maxPairs = MAX_PAIRS_PER_COMMODITY
) {
  const tmap = parse.terminalMap(terminals);
  const systemKey = parse.text(system).toLowerCase();
  const wanted = parse.whole(commodityId);

  const buys = new Map();
  const sells = new Map();
  for (const row of prices || []) {
    const cid = parse.whole(row.id_commodity);
    if (!cid) continue;
    if (wanted && cid !== wanted) continue;
    const buy = parse.num(row.price_buy);
    const sell = parse.num(row.price_sell);
    if (buy > 0 && parse.whole(row.id_terminal)) {
      if (!buys.has(cid)) buys.set(cid, []);
      buys.get(cid).push(row);
    }
    if (sell > 0 && parse.whole(row.id_terminal)) {
      if (!sells.has(cid)) sells.set(cid, []);
      sells.get(cid).push(row);
    }
  }

  const results = [];
  for (const [cid, buyRows] of buys.entries()) {
    const sellRows = sells.get(cid);
    if (!sellRows) continue;

    const buySorted = buyRows.slice().sort((a, b) => parse.num(a.price_buy) - parse.num(b.price_buy));
    const sellSorted = sellRows.slice().sort((a, b) => parse.num(b.price_sell) - parse.num(a.price_sell));
    const topBuys = uniqueTerminals(buySorted).slice(0, maxPairs);
    const topSells = uniqueTerminals(sellSorted).slice(0, maxPairs);

    for (const buyRow of topBuys) {
      const buyTid = parse.whole(buyRow.id_terminal);
      const buyPrice = parse.num(buyRow.price_buy);
      const buySystem = terminalSystem(tmap, buyTid);
      if (systemKey && buySystem.toLowerCase() !== systemKey) continue;
      const buyInfo = tmap.get(buyTid);
      let buyName = buyInfo ? parse.text(buyInfo.name) : "";
      buyName = buyName || parse.text(buyRow.terminal_name);
      for (const sellRow of topSells) {
        const sellTid = parse.whole(sellRow.id_terminal);
        if (sellTid === buyTid) continue;
        const sellPrice = parse.num(sellRow.price_sell);
        if (sellPrice <= buyPrice) continue;
        const sellSystem = terminalSystem(tmap, sellTid);
        if (systemKey && sellSystem.toLowerCase() !== systemKey) continue;
        const est = estimateRun(
          buyPrice,
          sellPrice,
          cargoScu,
          buyRow.scu_buy || 0,
          sellRow.scu_sell || 0,
          budget
        );
        if (est.max_haul_scu <= 0 || est.margin_per_scu <= 0) continue;
        const sellInfo = tmap.get(sellTid);
        let sellName = sellInfo ? parse.text(sellInfo.name) : "";
        sellName = sellName || parse.text(sellRow.terminal_name);
        results.push({
          source: "computed",
          commodity_id: cid,
          commodity_name: parse.text(buyRow.commodity_name) || parse.text(sellRow.commodity_name),
          buy_terminal_id: buyTid,
          buy_terminal: buyName,
          buy_place: placeText(buyInfo, parse.text(buyRow.terminal_name)),
          buy_system: buySystem,
          buy_price: buyPrice,
          sell_terminal_id: sellTid,
          sell_terminal: sellName,
          sell_place: placeText(sellInfo, parse.text(sellRow.terminal_name)),
          sell_system: sellSystem,
          sell_price: sellPrice,
          stock_scu: parse.whole(buyRow.scu_buy),
          demand_scu: parse.whole(sellRow.scu_sell),
          buy_updated: parse.whole(buyRow.date_modified),
          sell_updated: parse.whole(sellRow.date_modified),
          ...est,
        });
      }
    }
  }

  results.sort((a, b) => {
    if (b.profit_per_trip !== a.profit_per_trip) return b.profit_per_trip - a.profit_per_trip;
    if (b.margin_per_scu !== a.margin_per_scu) return b.margin_per_scu - a.margin_per_scu;
    const an = a.commodity_name.toLowerCase();
    const bn = b.commodity_name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return results;
}

function uniqueTerminals(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const tid = parse.whole(row.id_terminal);
    if (seen.has(tid)) continue;
    seen.add(tid);
    out.push(row);
  }
  return out;
}

export function routeKey(route) {
  return [
    route.source || "",
    route.commodity_id || 0,
    route.buy_terminal_id || 0,
    route.sell_terminal_id || 0,
  ].join("|");
}

export function topRoutes(routes, n = DEFAULT_TOP_ROUTES) {
  const byTrip = routes
    .slice()
    .sort((a, b) => {
      if (b.profit_per_trip !== a.profit_per_trip) return b.profit_per_trip - a.profit_per_trip;
      return b.margin_per_scu - a.margin_per_scu;
    })
    .slice(0, n);
  const byScu = routes
    .slice()
    .sort((a, b) => {
      if (b.margin_per_scu !== a.margin_per_scu) return b.margin_per_scu - a.margin_per_scu;
      return b.profit_per_trip - a.profit_per_trip;
    })
    .slice(0, n);
  const seen = new Set();
  const out = [];
  for (const route of byTrip.concat(byScu)) {
    const key = routeKey(route);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(route);
  }
  out.sort((a, b) => {
    if (b.profit_per_trip !== a.profit_per_trip) return b.profit_per_trip - a.profit_per_trip;
    return b.margin_per_scu - a.margin_per_scu;
  });
  return out;
}

export function normalizeUexRoutes(rows, cargoScu, budget = 0, system = "") {
  const systemKey = parse.text(system).toLowerCase();
  const out = [];
  for (const row of rows || []) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const buyPrice = parse.num(row.price_origin);
    const sellPrice = parse.num(row.price_destination);
    if (buyPrice <= 0 || sellPrice <= buyPrice) continue;
    const originSystem = parse.text(row.origin_star_system_name);
    const destSystem = parse.text(row.destination_star_system_name);
    if (systemKey && (originSystem.toLowerCase() !== systemKey || destSystem.toLowerCase() !== systemKey)) {
      continue;
    }
    const est = estimateRun(
      buyPrice,
      sellPrice,
      cargoScu,
      row.scu_origin || 0,
      row.scu_destination || 0,
      budget
    );
    if (est.max_haul_scu <= 0) continue;
    const code = parse.text(row.code);
    out.push({
      source: "uex",
      commodity_id: parse.whole(row.id_commodity),
      commodity_name: parse.text(row.commodity_name),
      buy_terminal_id: parse.whole(row.id_terminal_origin),
      buy_terminal: parse.text(row.origin_terminal_name),
      buy_place: joinPlace(row.origin_planet_name, row.origin_orbit_name, originSystem),
      buy_system: originSystem,
      buy_price: buyPrice,
      sell_terminal_id: parse.whole(row.id_terminal_destination),
      sell_terminal: parse.text(row.destination_terminal_name),
      sell_place: joinPlace(row.destination_planet_name, row.destination_orbit_name, destSystem),
      sell_system: destSystem,
      sell_price: sellPrice,
      stock_scu: parse.whole(row.scu_origin),
      demand_scu: parse.whole(row.scu_destination),
      distance_gm: parse.num(row.distance),
      uex_score: parse.whole(row.score),
      uex_profit: parse.num(row.profit),
      uex_investment: parse.num(row.investment),
      game_version_origin: parse.text(row.game_version_origin),
      game_version_destination: parse.text(row.game_version_destination),
      code,
      url: code ? "https://uexcorp.space/trade/route?code=" + code : "",
      ...est,
    });
  }
  out.sort((a, b) => {
    if (b.profit_per_trip !== a.profit_per_trip) return b.profit_per_trip - a.profit_per_trip;
    if (b.margin_per_scu !== a.margin_per_scu) return b.margin_per_scu - a.margin_per_scu;
    const an = a.commodity_name.toLowerCase();
    const bn = b.commodity_name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return out;
}

function joinPlace(...parts) {
  const clean = [];
  for (const p of parts) {
    const t = parse.text(p);
    if (t) clean.push(t);
  }
  return Array.from(new Set(clean)).join(", ");
}
