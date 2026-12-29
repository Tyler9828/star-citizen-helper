"""Tests for weapon stats (damage, DPS, type, DPS rank) in Loadouts."""

import unittest

from app import parse, wiki


def gun_item(item_id, name, uuid=""):
    return {
        "id": item_id,
        "name": name,
        "uuid": uuid,
        "category_id": 32,
        "category": "Guns",
        "section": "Vehicle Weapons",
        "size": "2",
        "company_name": "Maker",
    }


class WikiRecordTests(unittest.TestCase):
    def test_vehicle_weapon_record(self):
        item = {
            "uuid": "u-1",
            "name": "10-Series Greatsword Cannon",
            "vehicle_weapon": {
                "type": "Ballistic Cannon",
                "rpm": 250,
                "damage": {
                    "alpha_total": 157.7,
                    "burst": 656.9,
                    "dps": {"physical": 656.9, "energy": 0},
                },
            },
        }
        rec = wiki.weapon_record(item)
        self.assertEqual(rec["weapon_type"], "Ballistic Cannon")
        self.assertEqual(rec["damage"], 157.7)
        self.assertEqual(rec["dps"], 656.9)

    def test_vehicle_weapon_dps_falls_back_to_dps_vector(self):
        item = {
            "uuid": "u-2",
            "name": "Test Gun",
            "vehicle_weapon": {
                "type": "Laser Repeater",
                "damage": {"alpha_total": 10, "dps": {"energy": 100, "distortion": 5}},
            },
        }
        rec = wiki.weapon_record(item)
        self.assertEqual(rec["dps"], 105.0)

    def test_personal_weapon_record(self):
        item = {
            "uuid": "u-3",
            "name": "A03 Akuma Sniper Rifle",
            "personal_weapon": {
                "type": "Sniper Rifle",
                "damage": {"dps_total": 159.4, "alpha_total": 42.5},
            },
        }
        rec = wiki.weapon_record(item)
        self.assertEqual(rec["weapon_type"], "Sniper Rifle")
        self.assertEqual(rec["damage"], 42.5)
        self.assertEqual(rec["dps"], 159.4)

    def test_missile_record_has_damage_and_no_dps(self):
        item = {
            "uuid": "u-4",
            "name": "Argos IX Torpedo",
            "type": "Missile",
            "sub_type_label": "Torpedo",
            "missile": {"damage_total": 980000},
        }
        rec = wiki.weapon_record(item)
        self.assertEqual(rec["weapon_type"], "Torpedo")
        self.assertEqual(rec["damage"], 980000.0)
        self.assertIsNone(rec["dps"])

    def test_lookup_by_uuid_then_normalised_name(self):
        records = [
            {"uuid": "abc", "name": "P8-SC \"Midnight\" SMG", "weapon_type": "SMG", "damage": 10, "dps": 50},
            {"uuid": "def", "name": "Maris Cannon", "weapon_type": "Laser Cannon", "damage": 20, "dps": 80},
        ]
        index = wiki.build_index(records)
        self.assertEqual(wiki.lookup(index, "abc", "other")["dps"], 50)
        # NBSP and quotes are normalised, so the name finds the same record.
        found = wiki.lookup(index, "", "P8-SC\u00a0\"Midnight\" SMG")
        self.assertIsNotNone(found)
        self.assertEqual(found["damage"], 10)
        self.assertEqual(wiki.lookup(index, "missing", "Maris Cannon")["weapon_type"], "Laser Cannon")
        self.assertIsNone(wiki.lookup(index, "missing", "Nothing Here"))


class WeaponSlotTests(unittest.TestCase):
    def setUp(self):
        records = [
            {"uuid": "u1", "name": "Gun One", "weapon_type": "Laser Repeater", "damage": 10.0, "dps": 200.0},
            {"uuid": "", "name": "Gun\u00a0Two", "weapon_type": "Ballistic Cannon", "damage": 50.0, "dps": 100.0},
            {"uuid": "u3", "name": "Gun Three", "weapon_type": "Laser Cannon", "damage": 20.0, "dps": 200.0},
        ]
        self.index = wiki.build_index(records)
        self.items = [
            gun_item(1, "Gun One", "u1"),
            gun_item(2, "Gun Two"),  # matches by normalised name
            gun_item(3, "Gun Three", "u3"),
            gun_item(4, "Gun No Stats", "u4"),
        ]
        self.offers = {1: [{"price": 1000, "terminal": "Shop", "terminal_id": 1, "updated": 0}]}
        self.slot = next(s for s in parse.LOADOUT_SLOTS if s["key"] == "ship_guns")

    def test_weapon_slot_gets_stats_and_rank(self):
        rows = parse.build_slot_items(self.slot, {32: self.items}, self.offers, self.index)
        by_id = {r["id"]: r for r in rows}
        self.assertEqual(by_id[1]["weapon_type"], "Laser Repeater")
        self.assertEqual(by_id[1]["damage"], 10.0)
        self.assertEqual(by_id[1]["dps"], 200.0)
        self.assertEqual(by_id[1]["dps_rank"], 1)
        # Tied highest DPS shares rank 1.
        self.assertEqual(by_id[3]["dps_rank"], 1)
        self.assertEqual(by_id[2]["dps_rank"], 2)
        self.assertEqual(by_id[2]["weapon_type"], "Ballistic Cannon")
        self.assertIsNone(by_id[4]["damage"])
        self.assertIsNone(by_id[4]["dps"])
        self.assertIsNone(by_id[4]["dps_rank"])
        self.assertEqual(by_id[4]["weapon_type"], "")

    def test_missing_stats_still_builds_rows_with_na_fields(self):
        rows = parse.build_slot_items(self.slot, {32: self.items}, self.offers, None)
        for row in rows:
            self.assertIsNone(row["damage"])
            self.assertIsNone(row["dps"])
            self.assertIsNone(row["dps_rank"])
            self.assertEqual(row["weapon_type"], "")

    def test_missile_slot_has_no_dps_rank(self):
        slot = next(s for s in parse.LOADOUT_SLOTS if s["key"] == "missiles")
        self.assertTrue(slot.get("weapon"))
        items = [gun_item(9, "Torpedo", "u9")]
        records = wiki.build_index([
            {"uuid": "u9", "name": "Torpedo", "weapon_type": "Torpedo", "damage": 500000.0, "dps": None},
        ])
        rows = parse.build_slot_items(slot, {34: items}, {}, records)
        self.assertEqual(rows[0]["damage"], 500000.0)
        self.assertEqual(rows[0]["weapon_type"], "Torpedo")
        self.assertIsNone(rows[0]["dps"])
        self.assertIsNone(rows[0]["dps_rank"])

    def test_component_slot_keeps_old_fields(self):
        slot = next(s for s in parse.LOADOUT_SLOTS if s["key"] == "shields")
        self.assertFalse(slot.get("weapon"))
        item = gun_item(5, "Shield", "u5")
        item["category_id"] = 23
        rows = parse.build_slot_items(slot, {23: [item]}, self.offers, self.index)
        self.assertNotIn("damage", rows[0])
        self.assertNotIn("dps", rows[0])
        self.assertNotIn("weapon_type", rows[0])
        self.assertNotIn("dps_rank", rows[0])

    def test_weapon_slots_are_flagged(self):
        weapon_keys = {s["key"] for s in parse.LOADOUT_SLOTS if s.get("weapon")}
        self.assertEqual(weapon_keys, {"ship_guns", "personal_weapons", "missiles", "turrets"})


if __name__ == "__main__":
    unittest.main()
