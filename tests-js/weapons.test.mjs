// Tests for weapon stats (damage, DPS, type, DPS rank) in the JS port.

import test from "node:test";
import assert from "node:assert/strict";

import * as parse from "../netlify/lib/parse.mjs";
import * as wiki from "../netlify/lib/wiki.mjs";

function gunItem(id, name, uuid = "") {
  return {
    id,
    name,
    uuid,
    category_id: 32,
    category: "Guns",
    section: "Vehicle Weapons",
    size: "2",
    company_name: "Maker",
  };
}

test("wiki weapon records cover guns, personal weapons and missiles", () => {
  const gun = wiki.weaponRecord({
    uuid: "u-1",
    name: "10-Series Greatsword Cannon",
    vehicle_weapon: {
      type: "Ballistic Cannon",
      damage: { alpha_total: 157.7, burst: 656.9, dps: { physical: 656.9, energy: 0 } },
    },
  });
  assert.equal(gun.weapon_type, "Ballistic Cannon");
  assert.equal(gun.damage, 157.7);
  assert.equal(gun.dps, 656.9);

  const fallback = wiki.weaponRecord({
    uuid: "u-2",
    name: "Test Gun",
    vehicle_weapon: { type: "Laser Repeater", damage: { alpha_total: 10, dps: { energy: 100, distortion: 5 } } },
  });
  assert.equal(fallback.dps, 105);

  const personal = wiki.weaponRecord({
    uuid: "u-3",
    name: "A03 Akuma Sniper Rifle",
    personal_weapon: { type: "Sniper Rifle", damage: { dps_total: 159.4, alpha_total: 42.5 } },
  });
  assert.equal(personal.weapon_type, "Sniper Rifle");
  assert.equal(personal.damage, 42.5);
  assert.equal(personal.dps, 159.4);

  const missile = wiki.weaponRecord({
    uuid: "u-4",
    name: "Argos IX Torpedo",
    type: "Missile",
    sub_type_label: "Torpedo",
    missile: { damage_total: 980000 },
  });
  assert.equal(missile.weapon_type, "Torpedo");
  assert.equal(missile.damage, 980000);
  assert.equal(missile.dps, null);
});

test("wiki lookup matches by uuid then normalised name", () => {
  const index = wiki.buildIndex([
    { uuid: "abc", name: 'P8-SC "Midnight" SMG', weapon_type: "SMG", damage: 10, dps: 50 },
    { uuid: "def", name: "Maris Cannon", weapon_type: "Laser Cannon", damage: 20, dps: 80 },
  ]);
  assert.equal(wiki.lookup(index, "abc", "other").dps, 50);
  assert.equal(wiki.lookup(index, "", 'P8-SC\u00a0"Midnight" SMG').damage, 10);
  assert.equal(wiki.lookup(index, "missing", "Maris Cannon").weapon_type, "Laser Cannon");
  assert.equal(wiki.lookup(index, "missing", "Nothing Here"), null);
});

test("weapon slots get damage, dps, type and DPS rank", () => {
  const index = wiki.buildIndex([
    { uuid: "u1", name: "Gun One", weapon_type: "Laser Repeater", damage: 10, dps: 200 },
    { uuid: "", name: "Gun\u00a0Two", weapon_type: "Ballistic Cannon", damage: 50, dps: 100 },
    { uuid: "u3", name: "Gun Three", weapon_type: "Laser Cannon", damage: 20, dps: 200 },
  ]);
  const slot = parse.LOADOUT_SLOTS.find((s) => s.key === "ship_guns");
  assert.equal(slot.weapon, true);
  const items = [
    gunItem(1, "Gun One", "u1"),
    gunItem(2, "Gun Two"),
    gunItem(3, "Gun Three", "u3"),
    gunItem(4, "Gun No Stats", "u4"),
  ];
  const offers = new Map([
    [1, [{ price: 1000, terminal: "Shop", terminal_id: 1, updated: 0 }]],
  ]);
  const rows = parse.buildSlotItems(slot, { 32: items }, offers, index);
  const byId = new Map(rows.map((r) => [r.id, r]));
  assert.equal(byId.get(1).weapon_type, "Laser Repeater");
  assert.equal(byId.get(1).damage, 10);
  assert.equal(byId.get(1).dps, 200);
  assert.equal(byId.get(1).dps_rank, 1);
  assert.equal(byId.get(3).dps_rank, 1); // tie shares rank 1
  assert.equal(byId.get(2).dps_rank, 2);
  assert.equal(byId.get(2).weapon_type, "Ballistic Cannon");
  assert.equal(byId.get(4).damage, null);
  assert.equal(byId.get(4).dps, null);
  assert.equal(byId.get(4).dps_rank, null);
  assert.equal(byId.get(5), undefined);
});

test("missiles have damage but no DPS rank", () => {
  const slot = parse.LOADOUT_SLOTS.find((s) => s.key === "missiles");
  const items = [gunItem(9, "Torpedo", "u9")];
  const index = wiki.buildIndex([
    { uuid: "u9", name: "Torpedo", weapon_type: "Torpedo", damage: 500000, dps: null },
  ]);
  const rows = parse.buildSlotItems(slot, { 34: items }, new Map(), index);
  assert.equal(rows[0].damage, 500000);
  assert.equal(rows[0].weapon_type, "Torpedo");
  assert.equal(rows[0].dps, null);
  assert.equal(rows[0].dps_rank, null);
});

test("non-weapon slots keep the old fields", () => {
  const slot = parse.LOADOUT_SLOTS.find((s) => s.key === "shields");
  assert.ok(!slot.weapon);
  const item = gunItem(5, "Shield", "u5");
  item.category_id = 23;
  const rows = parse.buildSlotItems(slot, { 23: [item] }, new Map(), wiki.buildIndex([]));
  assert.ok(!("damage" in rows[0]));
  assert.ok(!("dps" in rows[0]));
  assert.ok(!("weapon_type" in rows[0]));
  assert.ok(!("dps_rank" in rows[0]));
});

test("weapon slots are flagged", () => {
  const keys = parse.LOADOUT_SLOTS.filter((s) => s.weapon).map((s) => s.key).sort();
  assert.deepEqual(keys, ["missiles", "personal_weapons", "ship_guns", "turrets"]);
});
