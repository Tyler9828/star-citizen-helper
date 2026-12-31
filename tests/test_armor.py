"""Tests for armor weight class and damage reduction in Loadouts."""

import unittest

from app import parse, wiki


def armor_item(item_id, name, uuid="", category="Torso"):
    return {
        "id": item_id,
        "name": name,
        "uuid": uuid,
        "category_id": 5,
        "category": category,
        "section": "Armor",
        "size": "",
        "company_name": "Maker",
    }


class ArmorRecordTests(unittest.TestCase):
    def test_classes_map_to_reduction(self):
        self.assertEqual(wiki.WEIGHT_CLASS_REDUCTION["Flight suit / undersuit"], 10)
        self.assertEqual(wiki.WEIGHT_CLASS_REDUCTION["Light"], 20)
        self.assertEqual(wiki.WEIGHT_CLASS_REDUCTION["Medium"], 30)
        self.assertEqual(wiki.WEIGHT_CLASS_REDUCTION["Heavy"], 40)
        self.assertEqual(wiki.WEIGHT_CLASS_REDUCTION["Super heavy / specialized"], 50)

    def test_heavy_undersuit_is_heavy(self):
        rec = wiki.armor_record({
            "uuid": "p1", "name": "Pembroke Exploration Suit",
            "type": "Char_Armor_Undersuit", "sub_type": "Heavy",
            "class_name": "clda_env_heavy_undersuit_01",
            "suit_armor": {"damage_resistance": {"impact": 0.4}},
        })
        self.assertEqual(rec["weight_class"], "Heavy")
        self.assertEqual(rec["damage_reduction"], 40)

    def test_flight_suit_is_flight_suit_class(self):
        rec = wiki.armor_record({
            "uuid": "f1", "name": "Ace Interceptor Racing Flight Suit",
            "type": "Char_Armor_Undersuit", "sub_type": "Light",
            "class_name": "kap_undersuit_light_01",
            "suit_armor": {"damage_resistance": {"impact": 0.9}},
        })
        self.assertEqual(rec["weight_class"], "Flight suit / undersuit")
        self.assertEqual(rec["damage_reduction"], 10)

    def test_super_heavy_undersuit(self):
        rec = wiki.armor_record({
            "uuid": "s1", "name": "BUL-H4 Armor",
            "type": "Char_Armor_Undersuit", "sub_type": "Heavy",
            "class_name": "cds_combat_superheavy_suit_01",
            "required_tags": ["CdsSuperheavySuit_01"],
            "suit_armor": {"damage_resistance": {"impact": 0.125}},
        })
        self.assertEqual(rec["weight_class"], "Super heavy / specialized")
        self.assertEqual(rec["damage_reduction"], 50)

    def test_backpack_class_from_class_name(self):
        rec = wiki.armor_record({
            "uuid": "b1", "name": "Novikov Backpack",
            "type": "Char_Armor_Backpack", "sub_type": "Personal",
            "class_name": "clda_env_heavy_backpack_01_01_01",
        })
        self.assertEqual(rec["weight_class"], "Heavy")
        rec = wiki.armor_record({
            "uuid": "b2", "name": "Arden-CL Backpack",
            "type": "Char_Armor_Backpack", "sub_type": "LightArmor",
            "class_name": "rrs_combat_light_backpack_01_01_01",
        })
        self.assertEqual(rec["weight_class"], "Light")
        self.assertEqual(rec["damage_reduction"], 20)

    def test_light_medium_armor(self):
        light = wiki.armor_record({
            "uuid": "l1", "name": "Arden-SL Core",
            "type": "Char_Armor_Torso", "sub_type": "Light",
            "suit_armor": {"damage_resistance": {"impact": 0.8}},
        })
        medium = wiki.armor_record({
            "uuid": "m1", "name": "Aril Core",
            "type": "Char_Armor_Torso", "sub_type": "Medium",
            "suit_armor": {"damage_resistance": {"impact": 0.6}},
        })
        self.assertEqual((light["weight_class"], light["damage_reduction"]), ("Light", 20))
        self.assertEqual((medium["weight_class"], medium["damage_reduction"]), ("Medium", 30))


class GearSlotTests(unittest.TestCase):
    def test_gear_slot_gets_class_and_reduction(self):
        records = [
            {"uuid": "p1", "name": "Pembroke Exploration Suit", "weight_class": "Heavy", "damage_reduction": 40},
        ]
        index = wiki.build_index(records)
        items = [
            armor_item(1, "Pembroke Exploration Suit", "p1", "Undersuits"),
            armor_item(2, "Unknown Suit", "", "Undersuits"),
        ]
        slot = next(s for s in parse.LOADOUT_SLOTS if s["key"] == "undersuits")
        rows = parse.build_slot_items(slot, {24: items}, {}, None, index)
        by_id = {r["id"]: r for r in rows}
        self.assertEqual(by_id[1]["weight_class"], "Heavy")
        self.assertEqual(by_id[1]["damage_reduction"], 40)
        self.assertEqual(by_id[2]["weight_class"], "")
        self.assertIsNone(by_id[2]["damage_reduction"])

    def test_weapon_slot_has_no_gear_fields(self):
        slot = next(s for s in parse.LOADOUT_SLOTS if s["key"] == "ship_guns")
        rows = parse.build_slot_items(slot, {32: [armor_item(1, "Gun", "", "Guns")]}, {}, None, None)
        self.assertNotIn("weight_class", rows[0])


if __name__ == "__main__":
    unittest.main()
