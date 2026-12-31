"""Turn raw UEX JSON into small, safe records for the app.

UEX data has nulls, numbers stored as text, and missing keys. Every helper
here accepts that and never raises on a bad field.
"""

from __future__ import annotations

from collections import defaultdict

# UEX category ids for the Loadouts tab. Checked against /categories on 2026-12-28.
LOADOUT_SLOTS = [
    {"key": "shields", "label": "Shields", "group": "Ship components", "category_ids": [23]},
    {"key": "power_plants", "label": "Power plants", "group": "Ship components", "category_ids": [21]},
    {"key": "coolers", "label": "Coolers", "group": "Ship components", "category_ids": [19]},
    {"key": "quantum_drives", "label": "Quantum drives", "group": "Ship components", "category_ids": [22]},
    {"key": "ship_guns", "label": "Ship guns", "group": "Ship components", "category_ids": [32], "weapon": True},
    {"key": "missiles", "label": "Missiles", "group": "Ship components", "category_ids": [34], "weapon": True},
    {"key": "turrets", "label": "Turrets", "group": "Ship components", "category_ids": [35], "weapon": True},
    {"key": "helmets", "label": "Helmets", "group": "Gear", "category_ids": [3], "gear": True},
    {"key": "torso", "label": "Torso armor", "group": "Gear", "category_ids": [5], "gear": True},
    {"key": "arms", "label": "Arms armor", "group": "Gear", "category_ids": [1], "gear": True},
    {"key": "legs", "label": "Legs armor", "group": "Gear", "category_ids": [4], "gear": True},
    {"key": "undersuits", "label": "Undersuits", "group": "Gear", "category_ids": [24], "gear": True},
    {"key": "backpacks", "label": "Backpacks", "group": "Gear", "category_ids": [2], "gear": True},
    {"key": "personal_weapons", "label": "Personal weapons", "group": "Gear", "category_ids": [18], "weapon": True},
]

MAX_OFFERS_PER_ITEM = 6


class UexDataError(ValueError):
    """Raised when a UEX reply does not have the shape the app expects."""


def num(value, default: float = 0.0) -> float:
    """Read a number that UEX may send as text, null or a float."""
    if value is None or value == "":
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def whole(value, default: int = 0) -> int:
    """Read a whole number (SCU, ids, stock)."""
    return int(num(value, default))


def text(value) -> str:
    """Read text that UEX may send as null."""
    if value is None:
        return ""
    return str(value).strip()


def size_text(value) -> str:
    """Component size as text. Null or empty means UEX did not list a size."""
    s = text(value)
    return s


def envelope_data(payload) -> list:
    """Check a raw UEX reply and return its data list."""
    if not isinstance(payload, dict):
        raise UexDataError("UEX reply is not an object.")
    status = payload.get("status")
    data = payload.get("data")
    if status == "ok" and isinstance(data, list):
        return data
    message = text(payload.get("message")) or text(status) or "unknown error"
    raise UexDataError("UEX reply was not ok: " + message)


def parse_commodities(rows) -> list[dict]:
    out = []
    for row in rows or []:
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        out.append(
            {
                "id": whole(row.get("id")),
                "name": text(row.get("name")),
                "code": text(row.get("code")),
                "kind": text(row.get("kind")),
                "price_buy": num(row.get("price_buy")),
                "price_sell": num(row.get("price_sell")),
                "is_illegal": whole(row.get("is_illegal")),
                "is_buyable": whole(row.get("is_buyable")),
                "is_sellable": whole(row.get("is_sellable")),
            }
        )
    return out


def parse_prices_all(rows) -> list[dict]:
    """Normalize /commodities_prices_all rows."""
    out = []
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        out.append(
            {
                "id_commodity": whole(row.get("id_commodity")),
                "id_terminal": whole(row.get("id_terminal")),
                "price_buy": num(row.get("price_buy")),
                "price_sell": num(row.get("price_sell")),
                "scu_buy": whole(row.get("scu_buy")),
                "scu_sell": whole(row.get("scu_sell")),
                "scu_sell_stock": whole(row.get("scu_sell_stock")),
                "status_buy": whole(row.get("status_buy")),
                "status_sell": whole(row.get("status_sell")),
                "container_sizes": text(row.get("container_sizes")),
                "commodity_name": text(row.get("commodity_name")),
                "terminal_name": text(row.get("terminal_name")),
                "date_modified": whole(row.get("date_modified")),
            }
        )
    return out


def parse_terminals(rows) -> list[dict]:
    out = []
    for row in rows or []:
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        out.append(
            {
                "id": whole(row.get("id")),
                "name": text(row.get("name")),
                "fullname": text(row.get("fullname")),
                "displayname": text(row.get("displayname")),
                "code": text(row.get("code")),
                "type": text(row.get("type")),
                "star_system_name": text(row.get("star_system_name")),
                "planet_name": text(row.get("planet_name")),
                "orbit_name": text(row.get("orbit_name")),
                "moon_name": text(row.get("moon_name")),
                "city_name": text(row.get("city_name")),
                "outpost_name": text(row.get("outpost_name")),
                "space_station_name": text(row.get("space_station_name")),
                "is_available_live": whole(row.get("is_available_live")),
            }
        )
    return out


def parse_vehicles(rows) -> list[dict]:
    out = []
    for row in rows or []:
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        name_full = text(row.get("name_full")) or text(row.get("name"))
        out.append(
            {
                "id": whole(row.get("id")),
                "name": text(row.get("name")),
                "name_full": name_full,
                "company_name": text(row.get("company_name")),
                "scu": whole(row.get("scu")),
                "crew": text(row.get("crew")),
                "is_ground_vehicle": whole(row.get("is_ground_vehicle")),
                "is_cargo": whole(row.get("is_cargo")),
                "is_concept": whole(row.get("is_concept")),
                "pad_type": text(row.get("pad_type")),
                "container_sizes": text(row.get("container_sizes")),
            }
        )
    out.sort(key=lambda v: (v["name_full"].lower(), v["id"]))
    return out


def parse_items(rows) -> list[dict]:
    out = []
    for row in rows or []:
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        out.append(
            {
                "id": whole(row.get("id")),
                "name": text(row.get("name")),
                "uuid": text(row.get("uuid")),
                "category_id": whole(row.get("id_category")),
                "category": text(row.get("category")),
                "section": text(row.get("section")),
                "size": size_text(row.get("size")),
                "company_name": text(row.get("company_name")),
            }
        )
    return out


def parse_item_prices(rows) -> list[dict]:
    out = []
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        out.append(
            {
                "id_item": whole(row.get("id_item")),
                "id_category": whole(row.get("id_category")),
                "id_terminal": whole(row.get("id_terminal")),
                "terminal_name": text(row.get("terminal_name")),
                "price_buy": num(row.get("price_buy")),
                "price_sell": num(row.get("price_sell")),
                "date_modified": whole(row.get("date_modified")),
            }
        )
    return out


def _place_from_terminal(terminal: dict | None, fallback: str = "") -> str:
    if not terminal:
        return fallback
    parts: list[str] = []
    for key in ("planet_name", "orbit_name", "moon_name"):
        if terminal.get(key):
            parts.append(terminal[key])
            break
    for key in ("city_name", "outpost_name", "space_station_name"):
        if terminal.get(key):
            parts.append(terminal[key])
            break
    if terminal.get("star_system_name"):
        parts.append(terminal["star_system_name"])
    if not parts and terminal.get("name"):
        parts.append(terminal["name"])
    return ", ".join(dict.fromkeys(parts)) or fallback


def terminal_map(terminals) -> dict[int, dict]:
    return {int(t["id"]): t for t in terminals or [] if t.get("id") is not None}


def summarize_commodities(commodities, prices, terminals=None) -> list[dict]:
    """Make the commodity price table: average, best buy and best sell per commodity.

    Best buy is the cheapest terminal that sells (price_buy > 0).
    Best sell is the terminal that pays the most (price_sell > 0).
    """
    tmap = terminal_map(terminals)
    best_buy: dict[int, dict] = {}
    best_sell: dict[int, dict] = {}
    buy_count: dict[int, int] = defaultdict(int)
    sell_count: dict[int, int] = defaultdict(int)
    names: dict[int, str] = {}

    for row in prices or []:
        cid = whole(row.get("id_commodity"))
        if not cid:
            continue
        if row.get("commodity_name"):
            names[cid] = text(row["commodity_name"])
        p_buy = num(row.get("price_buy"))
        p_sell = num(row.get("price_sell"))
        if p_buy > 0:
            buy_count[cid] += 1
            cur = best_buy.get(cid)
            if cur is None or p_buy < cur["price"]:
                best_buy[cid] = {
                    "price": p_buy,
                    "terminal_id": whole(row.get("id_terminal")),
                    "terminal": text(row.get("terminal_name")),
                }
        if p_sell > 0:
            sell_count[cid] += 1
            cur = best_sell.get(cid)
            if cur is None or p_sell > cur["price"]:
                best_sell[cid] = {
                    "price": p_sell,
                    "terminal_id": whole(row.get("id_terminal")),
                    "terminal": text(row.get("terminal_name")),
                }

    out = []
    for com in commodities or []:
        cid = whole(com.get("id"))
        if not cid:
            continue
        name = text(com.get("name")) or names.get(cid, "")
        bb = best_buy.get(cid)
        bs = best_sell.get(cid)
        bb_term = tmap.get(bb["terminal_id"]) if bb else None
        bs_term = tmap.get(bs["terminal_id"]) if bs else None
        margin = 0.0
        if bb and bs:
            margin = bs["price"] - bb["price"]
        out.append(
            {
                "id": cid,
                "name": name,
                "code": text(com.get("code")),
                "kind": text(com.get("kind")),
                "is_illegal": whole(com.get("is_illegal")),
                "avg_buy": num(com.get("price_buy")),
                "avg_sell": num(com.get("price_sell")),
                "best_buy": bb["price"] if bb else 0.0,
                "buy_terminal": bb["terminal"] if bb else "",
                "buy_place": _place_from_terminal(bb_term, bb["terminal"] if bb else ""),
                "best_sell": bs["price"] if bs else 0.0,
                "sell_terminal": bs["terminal"] if bs else "",
                "sell_place": _place_from_terminal(bs_term, bs["terminal"] if bs else ""),
                "margin": margin,
                "buy_count": buy_count.get(cid, 0),
                "sell_count": sell_count.get(cid, 0),
            }
        )
    out.sort(key=lambda c: c["name"].lower())
    return out


def newest_report_time(prices) -> int:
    """Newest date_modified in a price list (unix seconds), or 0."""
    newest = 0
    for row in prices or []:
        ts = whole(row.get("date_modified"))
        if ts > newest:
            newest = ts
    return newest


def offers_by_item(price_rows) -> dict[int, list[dict]]:
    """Group item shop prices by item id. Only buy offers (price_buy > 0)."""
    offers: dict[int, list[dict]] = defaultdict(list)
    for row in price_rows or []:
        item_id = whole(row.get("id_item"))
        price = num(row.get("price_buy"))
        if not item_id or price <= 0:
            continue
        offers[item_id].append(
            {
                "terminal_id": whole(row.get("id_terminal")),
                "terminal": text(row.get("terminal_name")),
                "price": price,
                "updated": whole(row.get("date_modified")),
            }
        )
    for item_id in offers:
        offers[item_id].sort(key=lambda o: (o["price"], o["terminal"].lower()))
    return offers


def build_slot_items(
    slot: dict,
    items_by_category: dict[int, list[dict]],
    offers: dict[int, list[dict]],
    weapon_stats: dict | None = None,
    armor_stats: dict | None = None,
) -> list[dict]:
    """Build one Loadouts slot list with shop offers per item.

    Weapon slots also get damage, dps, weapon_type and dps_rank from the
    Star Citizen Wiki API index (weapon_stats). Gear slots get weight_class
    and damage_reduction from the wiki armor index (armor_stats).
    """
    from . import wiki

    is_weapon = bool(slot.get("weapon"))
    is_gear = bool(slot.get("gear"))
    rows = []
    seen = set()
    for category_id in slot["category_ids"]:
        for item in items_by_category.get(category_id, []):
            if item["id"] in seen:
                continue
            seen.add(item["id"])
            item_offers = offers.get(item["id"], [])
            row = {
                "id": item["id"],
                "name": item["name"],
                "company": item["company_name"],
                "size": item["size"],
                "category": item["category"],
                "section": item["section"],
                "price_min": item_offers[0]["price"] if item_offers else 0.0,
                "offers": item_offers[:MAX_OFFERS_PER_ITEM],
                "offer_count": len(item_offers),
                "updated": item_offers[0]["updated"] if item_offers else 0,
            }
            if is_weapon:
                info = wiki.lookup(weapon_stats, item.get("uuid"), item.get("name")) if weapon_stats else None
                row["damage"] = info.get("damage") if info else None
                row["dps"] = info.get("dps") if info else None
                row["weapon_type"] = info.get("weapon_type") if info else ""
                row["dps_rank"] = None
            elif is_gear:
                info = wiki.lookup(armor_stats, item.get("uuid"), item.get("name")) if armor_stats else None
                row["weight_class"] = info.get("weight_class") if info else ""
                row["damage_reduction"] = info.get("damage_reduction") if info else None
            rows.append(row)
    if is_weapon:
        wiki.rank_by_dps(rows)
    rows.sort(key=lambda r: (0 if r["price_min"] > 0 else 1, r["price_min"] or 0.0, r["name"].lower()))
    return rows
