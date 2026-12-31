import test from "node:test";
import assert from "node:assert/strict";
import * as wiki from "../netlify/lib/wiki.mjs";
import * as parse from "../netlify/lib/parse.mjs";

test("armor classes map to damage reduction", () => {
  assert.deepEqual(wiki.WEIGHT_CLASS_REDUCTION, {
    "Flight suit / undersuit": 10,
    Light: 20,
    Medium: 30,
    Heavy: 40,
    "Super heavy / specialized": 50,
  });
});

test("armorRecord classifies known items", () => {
  const heavy = wiki.armorRecord({
    uuid: "p1", name: "Pembroke Exploration Suit",
    type: "Char_Armor_Undersuit", sub_type: "Heavy",
    class_name: "clda_env_heavy_undersuit_01",
    suit_armor: { damage_resistance: { impact: 0.4 } },
  });
  assert.equal(heavy.weight_class, "Heavy");
  assert.equal(heavy.damage_reduction, 40);

  const flight = wiki.armorRecord({
    uuid: "f1", name: "Ace Interceptor Racing Flight Suit",
    type: "Char_Armor_Undersuit", sub_type: "Light",
    suit_armor: { damage_resistance: { impact: 0.9 } },
  });
  assert.equal(flight.weight_class, "Flight suit / undersuit");
  assert.equal(flight.damage_reduction, 10);

  const superHeavy = wiki.armorRecord({
    uuid: "s1", name: "BUL-H4 Armor",
    type: "Char_Armor_Undersuit", sub_type: "Heavy",
    class_name: "cds_combat_superheavy_suit_01",
    suit_armor: { damage_resistance: { impact: 0.125 } },
  });
  assert.equal(superHeavy.weight_class, "Super heavy / specialized");
  assert.equal(superHeavy.damage_reduction, 50);

  const backpack = wiki.armorRecord({
    uuid: "b1", name: "Novikov Backpack",
    type: "Char_Armor_Backpack", sub_type: "Personal",
    class_name: "clda_env_heavy_backpack_01_01_01",
  });
  assert.equal(backpack.weight_class, "Heavy");
});

test("gear slot rows get weight class and reduction", () => {
  const records = [{ uuid: "p1", name: "Pembroke Exploration Suit", weight_class: "Heavy", damage_reduction: 40 }];
  const index = wiki.buildIndex(records);
  const items = [{ id: 1, name: "Pembroke Exploration Suit", uuid: "p1", category: "Undersuits", section: "Undersuits", size: "", company_name: "Maker" }];
  const slot = parse.LOADOUT_SLOTS.find((s) => s.key === "undersuits");
  const rows = parse.buildSlotItems(slot, { 24: items }, new Map(), null, index);
  assert.equal(rows[0].weight_class, "Heavy");
  assert.equal(rows[0].damage_reduction, 40);
});
