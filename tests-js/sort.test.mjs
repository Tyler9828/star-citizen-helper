// Tests for the page sort helpers in web/sort.js. No browser needed.

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SchSort = require("../web/sort.js");

test("ship names sort A to Z and ignore case", () => {
  const ships = [
    { name_full: "Origin 100i" },
    { name_full: "aegis Avenger Titan" },
    { name_full: "MISC Hull C" },
    { name_full: "draka" },
  ];
  const out = SchSort.sortShipsByName(ships, (s) => s.name_full);
  assert.deepEqual(out.map((s) => s.name_full), [
    "aegis Avenger Titan",
    "draka",
    "MISC Hull C",
    "Origin 100i",
  ]);
  // The input list is not changed.
  assert.equal(ships[0].name_full, "Origin 100i");
});

test("nextSort toggles the same column and uses first direction for a new one", () => {
  const start = { key: "name", dir: "asc" };
  assert.deepEqual(SchSort.nextSort(start, "name", "asc"), { key: "name", dir: "desc" });
  assert.deepEqual(SchSort.nextSort({ key: "name", dir: "desc" }, "name", "asc"), {
    key: "name",
    dir: "asc",
  });
  assert.deepEqual(SchSort.nextSort(start, "profit", "desc"), { key: "profit", dir: "desc" });
  assert.deepEqual(SchSort.nextSort(start, "profit", "asc"), { key: "profit", dir: "asc" });
});

test("text rows sort A to Z and back, ignoring case, stable on ties", () => {
  const columns = [{ key: "name", type: "text" }];
  const rows = [
    { name: "beta", id: 1 },
    { name: "Alpha", id: 2 },
    { name: "alpha", id: 3 },
    { name: "Gamma", id: 4 },
  ];
  const asc = SchSort.sortRows(rows, columns, { key: "name", dir: "asc" });
  assert.deepEqual(asc.map((r) => r.id), [2, 3, 1, 4]);
  const desc = SchSort.sortRows(rows, columns, { key: "name", dir: "desc" });
  assert.deepEqual(desc.map((r) => r.id), [4, 1, 2, 3]);
});

test("number rows sort up and down and missing values stay last", () => {
  const columns = [{ key: "price", type: "number" }];
  const rows = [
    { name: "a", price: 300 },
    { name: "b", price: 100 },
    { name: "c", price: null },
    { name: "d", price: 200 },
  ];
  const asc = SchSort.sortRows(rows, columns, { key: "price", dir: "asc" });
  assert.deepEqual(asc.map((r) => r.name), ["b", "d", "a", "c"]);
  const desc = SchSort.sortRows(rows, columns, { key: "price", dir: "desc" });
  assert.deepEqual(desc.map((r) => r.name), ["a", "d", "b", "c"]);
});

test("custom getter sorts route columns like profit per trip", () => {
  const columns = [
    { key: "commodity_name", type: "text" },
    { key: "profit_per_trip", type: "number" },
  ];
  const routes = [
    { commodity_name: "WiDoW", profit_per_trip: 4000 },
    { commodity_name: "Agricium", profit_per_trip: 12790 },
    { commodity_name: "Aluminum", profit_per_trip: 2900 },
  ];
  const byProfit = SchSort.sortRows(routes, columns, { key: "profit_per_trip", dir: "desc" });
  assert.deepEqual(byProfit.map((r) => r.commodity_name), ["Agricium", "WiDoW", "Aluminum"]);
  const byName = SchSort.sortRows(routes, columns, { key: "commodity_name", dir: "asc" });
  assert.deepEqual(byName.map((r) => r.commodity_name), ["Agricium", "Aluminum", "WiDoW"]);
});
