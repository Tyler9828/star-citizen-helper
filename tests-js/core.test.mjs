// Tests for the website JS port and the Netlify Function. No token and no
// network needed. Sample UEX JSON comes from tests/samples/.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import * as parse from "../netlify/lib/parse.mjs";
import * as routes from "../netlify/lib/routes.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLES = join(HERE, "..", "tests", "samples");

function load(name) {
  return JSON.parse(readFileSync(join(SAMPLES, name), "utf8"));
}

test("parse helpers are safe", () => {
  assert.equal(parse.num(null), 0.0);
  assert.equal(parse.num(""), 0.0);
  assert.equal(parse.num("2200"), 2200.0);
  assert.equal(parse.num("abc", 7), 7.0);
  assert.equal(parse.whole("12.9"), 12);
  assert.equal(parse.whole(null), 0);
  assert.equal(parse.text(null), "");
  assert.equal(parse.text("  hi "), "hi");
});

test("summarize commodities picks best buy and sell", () => {
  const commodities = parse.parseCommodities(load("commodities.json").data);
  const prices = parse.parsePricesAll(load("commodities_prices_all.json").data);
  const terminals = parse.parseTerminals(load("terminals.json").data);
  const table = parse.summarizeCommodities(commodities, prices, terminals);
  const byId = new Map(table.map((c) => [c.id, c]));
  assert.deepEqual(table.map((r) => r.name), ["Agricium", "Aluminum", "WiDoW"]);
  const agri = byId.get(1);
  assert.equal(agri.best_buy, 8721.0);
  assert.equal(agri.buy_terminal, "Shubin Mining Facility SMCa-8");
  assert.equal(agri.best_sell, 10000.0);
  assert.equal(agri.sell_terminal, "TDD Area 18");
  assert.equal(agri.margin, 1279.0);
  assert.equal(parse.newestReportTime(prices), 1798400700);
});

test("loadout slot items group offers", () => {
  const items = parse.parseItems(load("items_shields.json").data);
  const offers = parse.offersByItem(parse.parseItemPrices(load("items_prices_all.json").data));
  const rows = parse.buildSlotItems(parse.LOADOUT_SLOTS[0], { 23: items }, offers);
  assert.deepEqual(rows.map((r) => r.name), ["6SA 'Arbiter'", "Umbra", "Test Shield No Size"]);
  assert.equal(rows[0].price_min, 28500);
  assert.equal(rows[0].offer_count, 2);
  assert.equal(rows[2].offers.length, 0);
});

test("estimate run math", () => {
  let est = routes.estimateRun(100, 150, 10);
  assert.equal(est.margin_per_scu, 50);
  assert.equal(est.max_haul_scu, 10);
  assert.equal(est.profit_per_trip, 500);
  assert.equal(est.budget_limited, false);

  est = routes.estimateRun(100, 150, 10, 4, 7);
  assert.equal(est.max_haul_scu, 4);
  assert.equal(est.profit_per_trip, 200);

  est = routes.estimateRun(1000, 1500, 10, 0, 0, 4500);
  assert.equal(est.run_scu, 4);
  assert.equal(est.run_cost, 4000);
  assert.equal(est.run_profit, 2000);
  assert.equal(est.budget_limited, true);
  assert.equal(est.profit_per_trip, 5000);

  est = routes.estimateRun(1000, 1500, 10, 0, 0, 500);
  assert.equal(est.run_scu, 0);
  assert.equal(est.budget_limited, true);

  est = routes.estimateRun("100", "150", "4", "2", 0, "250");
  assert.equal(est.max_haul_scu, 2);
  assert.equal(est.run_cost, 200);
});

test("computed routes match the Python results", () => {
  const prices = parse.parsePricesAll(load("commodities_prices_all.json").data);
  const terminals = parse.parseTerminals(load("terminals.json").data);
  const rows = routes.buildComputedRoutes(prices, terminals, 10);
  const top = rows[0];
  assert.equal(top.commodity_name, "Agricium");
  assert.equal(top.buy_terminal_id, 85);
  assert.equal(top.sell_terminal_id, 12);
  assert.equal(top.margin_per_scu, 1279);
  assert.equal(top.profit_per_trip, 12790);
  assert.equal(top.buy_place, "microTech, Shubin Mining Facility SMCa-8, Stanton");
  assert.equal(top.sell_place, "ArcCorp, Area 18, Stanton");
  for (const r of rows) {
    assert.ok(r.margin_per_scu > 0);
    assert.notEqual(r.buy_terminal_id, r.sell_terminal_id);
  }
  const nyx = routes.buildComputedRoutes(prices, terminals, 10, 0, "Nyx");
  assert.deepEqual(
    nyx.map((r) => [r.commodity_name, r.buy_terminal_id, r.sell_terminal_id]),
    [["WiDoW", 301, 300]]
  );
  const alum = routes.buildComputedRoutes(prices, terminals, 10, 0, "", 5);
  assert.equal(alum.length, 1);
  assert.equal(alum[0].margin_per_scu, 290);
  const budget = routes.buildComputedRoutes(prices, terminals, 10, 2000, "", 5)[0];
  assert.equal(budget.run_scu, 1);
  assert.equal(budget.run_profit, 290);
  assert.equal(budget.profit_per_trip, 2900);
});

test("UEX common routes are normalized", () => {
  const rows = load("commodities_routes.json").data;
  const out = routes.normalizeUexRoutes(rows, 10);
  assert.deepEqual(out.map((r) => r.commodity_name), ["Agricium", "WiDoW"]);
  const agri = out[0];
  assert.equal(agri.buy_place, "microTech, Stanton");
  assert.equal(agri.sell_place, "ArcCorp, Stanton");
  assert.equal(agri.url, "https://uexcorp.space/trade/route?code=9db9ca68");
  assert.equal(agri.profit_per_trip, 12790);
  const budget = routes.normalizeUexRoutes(rows, 10, 3000);
  const widow = budget.find((r) => r.commodity_name === "WiDoW");
  assert.equal(widow.run_scu, 6);
  assert.equal(widow.run_profit, 2400);
});

test("function serves New Content and hides the token", async () => {
  process.env.UEX_TOKEN = "test-secret-value-not-real";
  const { default: handler } = await import("../netlify/functions/api.mjs");

  const contentRes = await handler(new Request("https://example.test/api/newcontent"));
  assert.equal(contentRes.status, 200);
  const content = await contentRes.json();
  assert.equal(content.patch, "Alpha 5.0");
  assert.ok(content.sections.length >= 5);

  const statusRes = await handler(new Request("https://example.test/api/status"));
  assert.equal(statusRes.status, 200);
  const statusText = await statusRes.text();
  assert.ok(!statusText.includes("test-secret-value-not-real"));
  const status = JSON.parse(statusText);
  assert.equal(status.has_token, true);
  assert.equal(status.mode, "site");

  const settingsRes = await handler(
    new Request("https://example.test/api/settings", { method: "POST", body: "{}" })
  );
  assert.equal(settingsRes.status, 403);

  delete process.env.UEX_TOKEN;
});
