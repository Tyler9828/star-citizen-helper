"""Tests for UEX data parsing, the New Content file and local token storage."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from app import content, parse, routes, uex

SAMPLES = Path(__file__).resolve().parent / "samples"


def load(name):
    return json.loads((SAMPLES / name).read_text(encoding="utf-8"))


class EnvelopeTests(unittest.TestCase):
    def test_ok_envelope_returns_data(self):
        payload = load("commodities.json")
        data = parse.envelope_data(payload)
        self.assertEqual(len(data), 3)
        self.assertEqual(data[0]["name"], "Agricium")

    def test_error_envelope_raises(self):
        with self.assertRaises(parse.UexDataError):
            parse.envelope_data({"status": "error", "message": "missing token", "data": None})

    def test_not_an_object_raises(self):
        with self.assertRaises(parse.UexDataError):
            parse.envelope_data(["not", "an", "object"])


class ParseFieldTests(unittest.TestCase):
    def test_num_and_whole_are_safe(self):
        self.assertEqual(parse.num(None), 0.0)
        self.assertEqual(parse.num(""), 0.0)
        self.assertEqual(parse.num("2200"), 2200.0)
        self.assertEqual(parse.num("abc", 7), 7.0)
        self.assertEqual(parse.whole("12.9"), 12)
        self.assertEqual(parse.whole(None), 0)
        self.assertEqual(parse.text(None), "")
        self.assertEqual(parse.text("  hi "), "hi")

    def test_parse_commodities_with_nulls(self):
        rows = load("commodities.json")["data"]
        out = parse.parse_commodities(rows)
        self.assertEqual([c["name"] for c in out], ["Agricium", "Aluminum", "WiDoW"])
        widow = out[2]
        self.assertEqual(widow["price_buy"], 0.0)
        self.assertEqual(widow["price_sell"], 2200.0)
        self.assertEqual(widow["is_illegal"], 1)
        self.assertEqual(widow["kind"], "")

    def test_parse_prices_all_handles_bad_rows(self):
        rows = load("commodities_prices_all.json")["data"] + [
            {"id_commodity": 5, "id_terminal": 12, "price_buy": None, "price_sell": "x"},
            "not a dict",
        ]
        out = parse.parse_prices_all(rows)
        self.assertEqual(len(out), 9)
        last = out[-1]
        self.assertEqual(last["price_buy"], 0.0)
        self.assertEqual(last["price_sell"], 0.0)
        self.assertEqual(last["commodity_name"], "")
        self.assertEqual(out[0]["scu_buy"], 58)

    def test_parse_terminals(self):
        out = parse.parse_terminals(load("terminals.json")["data"])
        self.assertEqual(len(out), 4)
        by_id = parse.terminal_map(out)
        self.assertEqual(by_id[12]["star_system_name"], "Stanton")
        self.assertEqual(by_id[12]["city_name"], "Area 18")
        self.assertEqual(by_id[12]["moon_name"], "")
        self.assertEqual(by_id[301]["space_station_name"], "People's Service Station Lambda")

    def test_parse_items_size_none_and_empty(self):
        out = parse.parse_items(load("items_shields.json")["data"])
        by_id = {i["id"]: i for i in out}
        self.assertEqual(by_id[156]["size"], "1")
        self.assertEqual(by_id[155]["category"], "Shield Generators")
        self.assertEqual(by_id[500]["size"], "")
        self.assertEqual(by_id[500]["company_name"], "")

    def test_parse_item_prices_and_offers(self):
        rows = parse.parse_item_prices(load("items_prices_all.json")["data"])
        offers = parse.offers_by_item(rows)
        arbiter = offers[156]
        self.assertEqual([o["price"] for o in arbiter], [28500, 30000])
        self.assertEqual(arbiter[0]["terminal"], "Kel-To Aspire Grand")
        self.assertEqual([o["price"] for o in offers[155]], [64000])

    def test_build_slot_items(self):
        items = parse.parse_items(load("items_shields.json")["data"])
        offers = parse.offers_by_item(parse.parse_item_prices(load("items_prices_all.json")["data"]))
        slot = parse.LOADOUT_SLOTS[0]
        self.assertEqual(slot["key"], "shields")
        rows = parse.build_slot_items(slot, {23: items}, offers)
        self.assertEqual([r["name"] for r in rows], ["6SA 'Arbiter'", "Umbra", "Test Shield No Size"])
        self.assertEqual(rows[0]["price_min"], 28500)
        self.assertEqual(rows[0]["offer_count"], 2)
        self.assertEqual(rows[0]["size"], "1")
        self.assertEqual(rows[2]["offers"], [])
        self.assertEqual(rows[2]["price_min"], 0.0)

    def test_parse_vehicles(self):
        out = parse.parse_vehicles(load("vehicles.json")["data"])
        self.assertEqual([v["name_full"] for v in out],
                         ["Concept Ship", "Greycat MFC", "Origin 100i", "RSI Aurora MR"])
        by_name = {v["name_full"]: v for v in out}
        self.assertEqual(by_name["RSI Aurora MR"]["scu"], 3)
        self.assertEqual(by_name["Greycat MFC"]["is_ground_vehicle"], 1)
        self.assertEqual(by_name["Concept Ship"]["scu"], 0)
        self.assertEqual(by_name["Concept Ship"]["company_name"], "")

    def test_newest_report_time(self):
        prices = parse.parse_prices_all(load("commodities_prices_all.json")["data"])
        self.assertEqual(parse.newest_report_time(prices), 1798400700)
        self.assertEqual(parse.newest_report_time([]), 0)


class SummarizeTests(unittest.TestCase):
    def setUp(self):
        self.commodities = parse.parse_commodities(load("commodities.json")["data"])
        self.prices = parse.parse_prices_all(load("commodities_prices_all.json")["data"])
        self.terminals = parse.parse_terminals(load("terminals.json")["data"])
        table = parse.summarize_commodities(self.commodities, self.prices, self.terminals)
        self.by_id = {c["id"]: c for c in table}

    def test_best_buy_and_sell(self):
        agri = self.by_id[1]
        self.assertEqual(agri["best_buy"], 8721.0)
        self.assertEqual(agri["buy_terminal"], "Shubin Mining Facility SMCa-8")
        self.assertEqual(agri["buy_place"], "microTech, Shubin Mining Facility SMCa-8, Stanton")
        self.assertEqual(agri["best_sell"], 10000.0)
        self.assertEqual(agri["sell_terminal"], "TDD Area 18")
        self.assertEqual(agri["sell_place"], "ArcCorp, Area 18, Stanton")
        self.assertEqual(agri["margin"], 1279.0)
        self.assertEqual(agri["buy_count"], 1)
        self.assertEqual(agri["sell_count"], 2)
        self.assertAlmostEqual(agri["avg_buy"], 8026.5)
        self.assertEqual(agri["avg_sell"], 9724.0)

    def test_cheapest_buy_wins_even_with_a_dearer_row_present(self):
        alum = self.by_id[5]
        self.assertEqual(alum["best_buy"], 1050.0)
        self.assertEqual(alum["buy_terminal"], "TDD Area 18")
        self.assertEqual(alum["best_sell"], 1340.0)
        self.assertEqual(alum["margin"], 290.0)

    def test_restricted_commodity_best_terminals(self):
        widow = self.by_id[9]
        self.assertEqual(widow["best_buy"], 500.0)
        self.assertEqual(widow["buy_terminal"], "People's Service Station Lambda")
        self.assertEqual(widow["buy_place"], "People's Service Station Lambda, Nyx")
        self.assertEqual(widow["best_sell"], 900.0)
        self.assertEqual(widow["sell_terminal"], "TDD Levski")
        self.assertEqual(widow["margin"], 400.0)
        self.assertEqual(widow["is_illegal"], 1)

    def test_commodity_with_only_sell_rows(self):
        rows = parse.summarize_commodities(
            [{"id": 77, "name": "Test Ore", "code": "TEST"}],
            [{"id_commodity": 77, "id_terminal": 12, "price_sell": 800, "terminal_name": "TDD Area 18"}],
            self.terminals,
        )
        row = rows[0]
        self.assertEqual(row["best_buy"], 0.0)
        self.assertEqual(row["buy_terminal"], "")
        self.assertEqual(row["best_sell"], 800.0)
        self.assertEqual(row["margin"], 0.0)

    def test_table_is_sorted_by_name(self):
        rows = parse.summarize_commodities(self.commodities, self.prices, self.terminals)
        self.assertEqual([r["name"] for r in rows], ["Agricium", "Aluminum", "WiDoW"])

    def test_station_place_text(self):
        by_id = parse.terminal_map(self.terminals)
        self.assertEqual(routes.place_text(by_id[301]), "People's Service Station Lambda, Nyx")


class NewContentTests(unittest.TestCase):
    def test_real_content_file_is_valid(self):
        data = content.load_content()
        self.assertEqual(data["patch"], "Alpha 5.0")
        self.assertIn("New Horizons", data["title"])
        self.assertEqual(data["starting_auec"], 20000)
        self.assertGreaterEqual(len(data["sections"]), 5)
        ids = []
        for section in data["sections"]:
            self.assertTrue(section["title"])
            self.assertTrue(section["items"])
            for item in section["items"]:
                self.assertTrue(item["id"])
                self.assertTrue(item["title"])
                self.assertTrue(item["body"])
                ids.append(item["id"])
                if item.get("link"):
                    self.assertTrue(item["link"]["url"].startswith("http"))
                    self.assertTrue(item["link"]["label"])
        self.assertEqual(len(ids), len(set(ids)), "Checklist ids must be unique")
        self.assertEqual(len(data["ships"]), 5)
        ship_names = [s["name"] for s in data["ships"]]
        self.assertIn("Origin M60", ship_names)
        self.assertIn("Anvil HM6 Auxilia", ship_names)
        self.assertIn("Greycat MFC", ship_names)
        for link in data["links"]:
            self.assertTrue(link["url"].startswith("https://"))
        self.assertTrue(any("robertsspaceindustries.com" in s["url"] for s in data["sources"]))
        for source in data["sources"]:
            self.assertTrue(source["label"])
            self.assertTrue(source["url"].startswith("http"))

    def test_missing_file_raises_content_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(content.ContentError):
                content.load_content(Path(tmp) / "nope.json")

    def test_missing_keys_raises_content_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "new_content.json"
            path.write_text(json.dumps({"patch": "Alpha 5.1"}), encoding="utf-8")
            with self.assertRaises(content.ContentError):
                content.load_content(path)


class TokenStorageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.patches = [
            mock.patch.object(uex, "DATA_DIR", base),
            mock.patch.object(uex, "CACHE_DIR", base / "cache"),
            mock.patch.object(uex, "SETTINGS_FILE", base / "settings.json"),
            mock.patch.dict(os.environ, {}, clear=False),
        ]
        for p in self.patches:
            p.start()
        os.environ.pop("UEX_TOKEN", None)

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.tmp.cleanup()

    def test_no_token_at_start(self):
        self.assertEqual(uex.get_token(), ("", None))

    def test_save_and_remove_token(self):
        self.assertTrue(uex.save_token("  my-free-token  "))
        self.assertEqual(uex.get_token(), ("my-free-token", "settings"))
        saved = json.loads(uex.SETTINGS_FILE.read_text(encoding="utf-8"))
        self.assertEqual(saved["uex_token"], "my-free-token")
        self.assertFalse(uex.save_token(""))
        self.assertEqual(uex.get_token(), ("", None))
        self.assertFalse(uex.SETTINGS_FILE.exists())

    def test_env_token_is_used_as_fallback(self):
        os.environ["UEX_TOKEN"] = "env-token"
        self.assertEqual(uex.get_token(), ("env-token", "env"))
        uex.save_token("file-token")
        self.assertEqual(uex.get_token(), ("file-token", "settings"))

    def test_bad_token_text_is_rejected(self):
        with self.assertRaises(ValueError):
            uex.save_token("two words")
        with self.assertRaises(ValueError):
            uex.save_token("x" * 600)

    def test_cached_uses_stale_copy_when_uex_fails(self):
        uex._write_cache("demo", {"fetched_at": 1000, "data": [{"id": 1}]})
        with mock.patch.object(uex, "api_get", side_effect=uex.UexError("Could not reach UEX.")):
            res = uex.cached("demo", "demo", {}, ttl=0)
        self.assertTrue(res["stale"])
        self.assertEqual(res["data"], [{"id": 1}])
        self.assertEqual(res["fetched_at"], 1000)
        self.assertIn("Could not reach UEX", res["error"])

    def test_cached_raises_without_copy_when_uex_fails(self):
        with mock.patch.object(uex, "api_get", side_effect=uex.UexError("Could not reach UEX.")):
            with self.assertRaises(uex.UexError):
                uex.cached("missing", "missing", {}, ttl=0)

    def test_cache_summary_does_not_include_token(self):
        uex.save_token("secret-value")
        summary = json.dumps(uex.cache_summary())
        self.assertNotIn("secret-value", summary)


if __name__ == "__main__":
    unittest.main()
