"""Tests for route math, using sample UEX JSON. No token and no network needed."""

import json
import unittest
from pathlib import Path

from app import parse, routes

SAMPLES = Path(__file__).resolve().parent / "samples"


def load(name):
    return json.loads((SAMPLES / name).read_text(encoding="utf-8"))


class EstimateRunTests(unittest.TestCase):
    def test_full_cargo_run(self):
        est = routes.estimate_run(100, 150, 10)
        self.assertEqual(est["margin_per_scu"], 50)
        self.assertEqual(est["max_haul_scu"], 10)
        self.assertEqual(est["trip_cost"], 1000)
        self.assertEqual(est["profit_per_trip"], 500)
        self.assertEqual(est["run_scu"], 10)
        self.assertEqual(est["run_cost"], 1000)
        self.assertEqual(est["run_profit"], 500)
        self.assertFalse(est["budget_limited"])

    def test_stock_and_demand_cap_the_haul(self):
        self.assertEqual(routes.estimate_run(100, 150, 10, stock_scu=4)["max_haul_scu"], 4)
        self.assertEqual(routes.estimate_run(100, 150, 10, demand_scu=3)["max_haul_scu"], 3)
        est = routes.estimate_run(100, 150, 10, stock_scu=4, demand_scu=7)
        self.assertEqual(est["max_haul_scu"], 4)
        self.assertEqual(est["profit_per_trip"], 200)

    def test_zero_stock_or_demand_means_not_reported(self):
        est = routes.estimate_run(100, 150, 10, stock_scu=0, demand_scu=0)
        self.assertEqual(est["max_haul_scu"], 10)

    def test_budget_caps_the_run_but_not_profit_per_trip(self):
        est = routes.estimate_run(1000, 1500, 10, budget=4500)
        self.assertEqual(est["run_scu"], 4)
        self.assertEqual(est["run_cost"], 4000)
        self.assertEqual(est["run_profit"], 2000)
        self.assertTrue(est["budget_limited"])
        self.assertEqual(est["profit_per_trip"], 5000)
        self.assertEqual(est["trip_cost"], 10000)

    def test_budget_too_small_for_one_scu(self):
        est = routes.estimate_run(1000, 1500, 10, budget=500)
        self.assertEqual(est["run_scu"], 0)
        self.assertEqual(est["run_cost"], 0)
        self.assertEqual(est["run_profit"], 0)
        self.assertTrue(est["budget_limited"])
        self.assertEqual(est["profit_per_trip"], 5000)

    def test_zero_budget_is_no_limit(self):
        est = routes.estimate_run(1000, 1500, 10, budget=0)
        self.assertEqual(est["run_scu"], 10)
        self.assertFalse(est["budget_limited"])

    def test_negative_margin_is_math_not_an_error(self):
        est = routes.estimate_run(200, 150, 10)
        self.assertEqual(est["margin_per_scu"], -50)
        self.assertEqual(est["profit_per_trip"], -500)

    def test_cargo_zero_gives_no_run(self):
        est = routes.estimate_run(100, 150, 0)
        self.assertEqual(est["max_haul_scu"], 0)
        self.assertEqual(est["profit_per_trip"], 0)

    def test_text_numbers_are_accepted(self):
        est = routes.estimate_run("100", "150", "4", stock_scu="2", budget="250")
        self.assertEqual(est["max_haul_scu"], 2)
        self.assertEqual(est["run_scu"], 2)
        self.assertEqual(est["run_cost"], 200)
        self.assertFalse(est["budget_limited"])


class ComputedRouteTests(unittest.TestCase):
    def setUp(self):
        self.prices = parse.parse_prices_all(load("commodities_prices_all.json")["data"])
        self.terminals = parse.parse_terminals(load("terminals.json")["data"])
        self.routes = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=10)

    def test_best_route_is_on_top(self):
        top = self.routes[0]
        self.assertEqual(top["commodity_name"], "Agricium")
        self.assertEqual(top["buy_terminal_id"], 85)
        self.assertEqual(top["sell_terminal_id"], 12)
        self.assertEqual(top["buy_price"], 8721)
        self.assertEqual(top["sell_price"], 10000)
        self.assertEqual(top["margin_per_scu"], 1279)
        self.assertEqual(top["max_haul_scu"], 10)
        self.assertEqual(top["run_scu"], 10)
        self.assertEqual(top["trip_cost"], 87210)
        self.assertEqual(top["profit_per_trip"], 12790)
        self.assertEqual(top["run_cost"], 87210)
        self.assertEqual(top["run_profit"], 12790)
        self.assertEqual(top["buy_terminal"], "Shubin Mining Facility SMCa-8")
        self.assertEqual(top["buy_place"], "microTech, Shubin Mining Facility SMCa-8, Stanton")
        self.assertEqual(top["sell_terminal"], "TDD Area 18")
        self.assertEqual(top["sell_place"], "ArcCorp, Area 18, Stanton")
        self.assertEqual(top["source"], "computed")

    def test_all_routes_have_positive_margin_and_different_terminals(self):
        self.assertTrue(self.routes)
        for r in self.routes:
            self.assertGreater(r["margin_per_scu"], 0)
            self.assertNotEqual(r["buy_terminal_id"], r["sell_terminal_id"])
            self.assertGreater(r["max_haul_scu"], 0)

    def test_aluminum_route_uses_cheapest_buy_and_best_sell(self):
        alum = [r for r in self.routes if r["commodity_name"] == "Aluminum"]
        self.assertEqual(len(alum), 1)
        r = alum[0]
        self.assertEqual(r["buy_terminal_id"], 12)
        self.assertEqual(r["buy_price"], 1050)
        self.assertEqual(r["sell_terminal_id"], 85)
        self.assertEqual(r["sell_price"], 1340)
        self.assertEqual(r["margin_per_scu"], 290)
        self.assertEqual(r["profit_per_trip"], 2900)

    def test_agricium_has_two_sell_options(self):
        agri = [r for r in self.routes if r["commodity_name"] == "Agricium"]
        self.assertEqual(len(agri), 2)
        by_sell = {r["sell_terminal_id"]: r for r in agri}
        self.assertEqual(by_sell[300]["margin_per_scu"], 879)
        self.assertEqual(by_sell[300]["max_haul_scu"], 10)  # demand not reported: no cap

    def test_same_terminal_pair_is_skipped(self):
        for r in self.routes:
            self.assertNotEqual(r["buy_terminal_id"], r["sell_terminal_id"])
        widow_pairs = [(r["buy_terminal_id"], r["sell_terminal_id"]) for r in self.routes if r["commodity_name"] == "WiDoW"]
        self.assertEqual(widow_pairs, [(301, 300)])

    def test_system_filter(self):
        nyx = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=10, system="Nyx")
        self.assertEqual([(r["commodity_name"], r["buy_terminal_id"], r["sell_terminal_id"]) for r in nyx],
                         [("WiDoW", 301, 300)])
        self.assertEqual(nyx[0]["margin_per_scu"], 400)
        self.assertEqual(nyx[0]["profit_per_trip"], 4000)
        stanton = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=10, system="stanton")
        self.assertEqual(len(stanton), 2)
        self.assertTrue(all(r["buy_system"] == "Stanton" and r["sell_system"] == "Stanton" for r in stanton))

    def test_commodity_filter(self):
        alum = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=10, commodity_id=5)
        self.assertEqual(len(alum), 1)
        self.assertEqual(alum[0]["commodity_name"], "Aluminum")

    def test_budget_limits_the_run(self):
        rows = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=10, budget=2000, commodity_id=5)
        r = rows[0]
        self.assertEqual(r["run_scu"], 1)
        self.assertEqual(r["run_cost"], 1050)
        self.assertEqual(r["run_profit"], 290)
        self.assertTrue(r["budget_limited"])
        self.assertEqual(r["max_haul_scu"], 10)
        self.assertEqual(r["profit_per_trip"], 2900)

    def test_smaller_cargo_changes_the_haul(self):
        rows = routes.build_computed_routes(self.prices, self.terminals, cargo_scu=4)
        top = rows[0]
        self.assertEqual(top["max_haul_scu"], 4)
        self.assertEqual(top["profit_per_trip"], 5116)
        self.assertEqual(top["trip_cost"], 34884)

    def test_max_pairs_keeps_only_best_terminals(self):
        prices = [
            {"id_commodity": 1, "id_terminal": 1, "price_buy": 100, "price_sell": 0, "commodity_name": "X"},
            {"id_commodity": 1, "id_terminal": 2, "price_buy": 120, "price_sell": 0, "commodity_name": "X"},
            {"id_commodity": 1, "id_terminal": 3, "price_buy": 130, "price_sell": 0, "commodity_name": "X"},
            {"id_commodity": 1, "id_terminal": 10, "price_buy": 0, "price_sell": 300, "commodity_name": "X"},
            {"id_commodity": 1, "id_terminal": 11, "price_buy": 0, "price_sell": 250, "commodity_name": "X"},
            {"id_commodity": 1, "id_terminal": 12, "price_buy": 0, "price_sell": 200, "commodity_name": "X"},
        ]
        rows = routes.build_computed_routes(prices, [], cargo_scu=5, max_pairs=1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["buy_terminal_id"], 1)
        self.assertEqual(rows[0]["sell_terminal_id"], 10)
        self.assertEqual(rows[0]["margin_per_scu"], 200)
        self.assertEqual(rows[0]["profit_per_trip"], 1000)

    def test_top_routes_keeps_high_margin_small_haul_routes(self):
        big = [
            {"source": "computed", "commodity_id": i, "buy_terminal_id": i, "sell_terminal_id": i + 1000,
             "commodity_name": "Big %d" % i, "profit_per_trip": 10000, "margin_per_scu": 100}
            for i in range(100)
        ]
        special = {"source": "computed", "commodity_id": 999, "buy_terminal_id": 1, "sell_terminal_id": 2,
                   "commodity_name": "Special", "profit_per_trip": 5000, "margin_per_scu": 5000}
        top = routes.top_routes(big + [special], n=10)
        names = [r["commodity_name"] for r in top]
        self.assertIn("Special", names)
        self.assertEqual(len(top), 11)
        self.assertEqual(names.count("Special"), 1)
        self.assertEqual(top[0]["profit_per_trip"], 10000)


class UexRouteTests(unittest.TestCase):
    def setUp(self):
        self.rows = load("commodities_routes.json")["data"]

    def test_normalize_uex_routes(self):
        out = routes.normalize_uex_routes(self.rows, cargo_scu=10)
        self.assertEqual([r["commodity_name"] for r in out], ["Agricium", "WiDoW"])
        agri = out[0]
        self.assertEqual(agri["source"], "uex")
        self.assertEqual(agri["buy_terminal"], "Shubin Mining Facility SMCa-8")
        self.assertEqual(agri["sell_terminal"], "TDD - Trade and Development Division - Area 18")
        self.assertEqual(agri["buy_place"], "microTech, Stanton")
        self.assertEqual(agri["sell_place"], "ArcCorp, Stanton")
        self.assertEqual(agri["margin_per_scu"], 1279)
        self.assertEqual(agri["max_haul_scu"], 10)
        self.assertEqual(agri["run_scu"], 10)
        self.assertEqual(agri["run_cost"], 87210)
        self.assertEqual(agri["run_profit"], 12790)
        self.assertEqual(agri["profit_per_trip"], 12790)
        self.assertEqual(agri["distance_gm"], 59)
        self.assertEqual(agri["uex_score"], 28878)
        self.assertEqual(agri["url"], "https://uexcorp.space/trade/route?code=9db9ca68")

    def test_negative_margin_uex_route_is_dropped(self):
        out = routes.normalize_uex_routes(self.rows, cargo_scu=10)
        self.assertNotIn("badmargin", [r["code"] for r in out])

    def test_uex_route_with_budget(self):
        out = routes.normalize_uex_routes(self.rows, cargo_scu=10, budget=3000)
        widow = [r for r in out if r["commodity_name"] == "WiDoW"][0]
        self.assertEqual(widow["run_scu"], 6)
        self.assertEqual(widow["run_cost"], 3000)
        self.assertEqual(widow["run_profit"], 2400)
        self.assertTrue(widow["budget_limited"])
        self.assertEqual(widow["profit_per_trip"], 4000)

    def test_uex_route_system_filter(self):
        nyx = routes.normalize_uex_routes(self.rows, cargo_scu=10, system="Nyx")
        self.assertEqual([r["commodity_name"] for r in nyx], ["WiDoW"])
        stanton = routes.normalize_uex_routes(self.rows, cargo_scu=10, system="Stanton")
        self.assertEqual([r["commodity_name"] for r in stanton], ["Agricium"])

    def test_uex_route_place_without_planet(self):
        nyx = routes.normalize_uex_routes(self.rows, cargo_scu=10, system="Nyx")
        self.assertEqual(nyx[0]["buy_place"], "Nyx")
        self.assertEqual(nyx[0]["sell_place"], "Delamar, Nyx")

    def test_bad_rows_are_skipped(self):
        out = routes.normalize_uex_routes([None, {}, {"price_origin": None, "price_destination": "x"}], cargo_scu=10)
        self.assertEqual(out, [])


if __name__ == "__main__":
    unittest.main()
