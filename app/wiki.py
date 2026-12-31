"""Weapon and armor data from the Star Citizen Wiki API.

Source: https://api.star-citizen.wiki/ (public, no token, current LIVE build
by default). Checked 2026-12-29. Armor weight classes and damage reduction
added 2026-12-31. Credit to api.star-citizen.wiki is shown on the Loadouts
tab. Data is cached locally for one day. If the API fails, the app uses the
cached copy.

UEX /items has no damage fields for ship guns or missiles, and no weight
class for armor. This module gives one source for all lists.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from . import uex

BASE_URL = "https://api.star-citizen.wiki/api/v2/items"
USER_AGENT = "StarCitizenHelper/0.1 (local tool)"
ITEM_TYPES = ("WeaponGun", "WeaponPersonal", "Missile")
CACHE_TTL = 86400
PAGE_SIZE = 200
MAX_PAGES = 30
CACHE_FILE_NAME = "wiki_weapons.json"
ARMOR_CATEGORY = "fps-armor"
ARMOR_PAGE_SIZE = 500
ARMOR_CACHE_FILE_NAME = "wiki_armor.json"

# Game weight classes and their damage reduction, Tyler's rule (2026-12-31).
WEIGHT_CLASS_REDUCTION = {
    "Flight suit / undersuit": 10,
    "Light": 20,
    "Medium": 30,
    "Heavy": 40,
    "Super heavy / specialized": 50,
}
WEIGHT_CLASS_RANK = {"Flight suit / undersuit": 1, "Light": 2, "Medium": 3, "Heavy": 4, "Super heavy / specialized": 5}

_lock = threading.Lock()


class WikiError(Exception):
    """A friendly error from the Star Citizen Wiki API."""


def normalize_name(value) -> str:
    text = re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()
    return text


def _num(value):
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def weapon_record(item: dict) -> dict:
    """Turn one wiki item into the small record the Loadouts tab uses."""
    uuid = str(item.get("uuid") or "").strip()
    name = str(item.get("name") or "").strip()
    vw = _dict(item.get("vehicle_weapon"))
    pw = _dict(item.get("personal_weapon"))
    missile = _dict(item.get("missile"))
    damage = None
    dps = None
    weapon_type = ""

    if vw:
        d = _dict(vw.get("damage"))
        damage = _num(d.get("alpha_total"))
        dps = _num(d.get("burst"))
        if dps is None:
            vec = _dict(d.get("dps"))
            values = [v for v in (_num(x) for x in vec.values()) if v is not None]
            dps = sum(values) if values else None
        weapon_type = str(vw.get("type") or "").strip()
    elif pw:
        d = _dict(pw.get("damage"))
        damage = _num(d.get("alpha_total"))
        dps = _num(d.get("dps_total"))
        weapon_type = str(pw.get("type") or "").strip()
    elif missile:
        damage = _num(missile.get("damage_total"))
        weapon_type = str(item.get("sub_type_label") or item.get("type_label") or "Missile").strip()

    if not weapon_type:
        weapon_type = str(item.get("sub_type_label") or item.get("type_label") or "").strip()

    return {
        "uuid": uuid,
        "name": name,
        "weapon_type": weapon_type,
        "damage": damage,
        "dps": dps,
    }


def build_index(records) -> dict:
    """Index weapon records by uuid and by normalised name (first one wins)."""
    by_uuid: dict[str, dict] = {}
    by_name: dict[str, dict] = {}
    for record in records or []:
        if not isinstance(record, dict):
            continue
        uuid = str(record.get("uuid") or "").strip()
        if uuid and uuid not in by_uuid:
            by_uuid[uuid] = record
        key = normalize_name(record.get("name"))
        if key and key not in by_name:
            by_name[key] = record
    return {"by_uuid": by_uuid, "by_name": by_name}


def lookup(index, uuid, name):
    """Find a weapon record by UEX uuid, then by name."""
    if not index:
        return None
    by_uuid = index.get("by_uuid") or {}
    by_name = index.get("by_name") or {}
    uuid = str(uuid or "").strip()
    if uuid and uuid in by_uuid:
        return by_uuid[uuid]
    key = normalize_name(name)
    if key and key in by_name:
        return by_name[key]
    return None


def armor_class(item: dict) -> str:
    """Weight class for one wiki armor item, or "" when the API does not say.

    The API gives sub_type (Heavy, Medium, Light), class_name (for example
    clda_env_heavy_backpack_01) and suit_armor.damage_resistance.impact.
    Checked 2026-12-31 against Pembroke and Novikov (heavy), Arden-SL (light),
    Aril (medium), Ace Interceptor Racing Flight Suit (flight suit) and BUL-H4
    (super heavy).
    """
    item_type = str(item.get("type") or "")
    sub_type = str(item.get("sub_type") or "")
    class_name = str(item.get("class_name") or "").lower()
    tags = " ".join(str(x).lower() for x in (item.get("tags") or []) + (item.get("required_tags") or []))
    hay = tags + " " + class_name
    dr = _dict(_dict(item.get("suit_armor")).get("damage_resistance"))
    impact = _num(dr.get("impact"))

    if impact == 0.125 or "superheavy" in hay or "super_heavy" in hay or "specialized" in class_name:
        return "Super heavy / specialized"
    if item_type == "Char_Armor_Undersuit":
        if sub_type == "Heavy" or "heavy" in hay:
            return "Heavy"
        return "Flight suit / undersuit"
    if "heavy" in hay or sub_type == "Heavy":
        return "Heavy"
    if "medium" in hay or sub_type == "Medium":
        return "Medium"
    if "light" in hay or sub_type in ("Light", "LightArmor"):
        return "Light"
    if item_type == "Char_Armor_Backpack":
        return ""
    if impact is not None:
        if impact >= 0.9:
            return "Flight suit / undersuit"
        if impact <= 0.4:
            return "Heavy"
        if impact <= 0.6:
            return "Medium"
        if impact <= 0.8:
            return "Light"
    return ""


def armor_record(item: dict) -> dict:
    """Turn one wiki armor item into the small record the Loadouts tab uses."""
    cls = armor_class(item)
    return {
        "uuid": str(item.get("uuid") or "").strip(),
        "name": str(item.get("name") or "").strip(),
        "weight_class": cls,
        "damage_reduction": WEIGHT_CLASS_REDUCTION.get(cls),
    }


def _get_page(item_type: str, page: int, page_size: int = PAGE_SIZE):
    params = urlencode(
        {
            "filter[type]": item_type,
            "page[size]": page_size,
            "page[number]": page,
        }
    )
    return _get_url(BASE_URL + "?" + params)


def _get_category_page(category: str, page: int, page_size: int = ARMOR_PAGE_SIZE):
    params = urlencode(
        {
            "filter[category]": category,
            "page[size]": page_size,
            "page[number]": page,
        }
    )
    return _get_url(BASE_URL + "?" + params)


def _get_url(url: str):
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urlopen(request, timeout=40) as response:
            raw = response.read()
            content_type = response.headers.get("Content-Type", "")
    except HTTPError as exc:
        raise WikiError("Star Citizen Wiki API returned an error (HTTP %d)." % exc.code) from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise WikiError("Could not reach the Star Citizen Wiki API.") from exc
    if "json" not in content_type.lower():
        raise WikiError("Star Citizen Wiki API sent a reply the app could not read.")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise WikiError("Star Citizen Wiki API sent a reply the app could not read.") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        raise WikiError("Star Citizen Wiki API sent an unexpected reply.")
    meta = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
    try:
        last_page = max(1, int(meta.get("last_page") or 1))
    except (TypeError, ValueError):
        last_page = 1
    return payload["data"], last_page


def fetch_weapon_records() -> list[dict]:
    """Fetch all weapon items from the wiki API. Raises WikiError on failure."""
    records: list[dict] = []
    for item_type in ITEM_TYPES:
        page = 1
        while page <= MAX_PAGES:
            rows, last_page = _get_page(item_type, page)
            for row in rows:
                if isinstance(row, dict):
                    records.append(weapon_record(row))
            if page >= last_page:
                break
            page += 1
    return records


def fetch_armor_records() -> list[dict]:
    """Fetch all fps-armor items from the wiki API. Raises WikiError on failure."""
    records: list[dict] = []
    page = 1
    while page <= MAX_PAGES:
        rows, last_page = _get_category_page(ARMOR_CATEGORY, page)
        for row in rows:
            if isinstance(row, dict):
                records.append(armor_record(row))
        if page >= last_page:
            break
        page += 1
    return records


def _cache_path(name: str):
    return uex.CACHE_DIR / name


def _read_cache(name: str):
    try:
        with _cache_path(name).open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and isinstance(data.get("data"), list):
            return data
    except (OSError, ValueError):
        pass
    return None


def _write_cache(name: str, payload: dict) -> None:
    uex.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = _cache_path(name)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload), encoding="utf-8")
    os.replace(tmp, path)


def _cached_stats(name: str, fetch) -> dict:
    """Return an index from the cache or the API, with saved-copy fallback."""
    now = int(time.time())
    with _lock:
        saved = _read_cache(name)
        if saved and now - int(saved.get("fetched_at", 0)) < CACHE_TTL:
            out = build_index(saved.get("data"))
            out.update({"fetched_at": int(saved["fetched_at"]), "stale": False, "error": None})
            return out
        try:
            records = fetch()
        except WikiError as exc:
            if saved:
                out = build_index(saved.get("data"))
                out.update({"fetched_at": int(saved.get("fetched_at", 0)), "stale": True, "error": str(exc)})
                return out
            raise
        _write_cache(name, {"fetched_at": now, "data": records})
        out = build_index(records)
        out.update({"fetched_at": now, "stale": False, "error": None})
        return out


def weapon_stats() -> dict:
    """Return weapon stats index plus cache info.

    Keys: by_uuid, by_name, fetched_at, stale, error.
    Raises WikiError when there is no data and no saved copy.
    """
    return _cached_stats(CACHE_FILE_NAME, fetch_weapon_records)


def armor_stats() -> dict:
    """Return armor weight class index plus cache info.

    Keys: by_uuid, by_name, fetched_at, stale, error.
    Raises WikiError when there is no data and no saved copy.
    """
    return _cached_stats(ARMOR_CACHE_FILE_NAME, fetch_armor_records)


def rank_by_dps(rows: list[dict]) -> None:
    """Set dps_rank on each row: 1 is the highest DPS. Ties share a rank."""
    dps_values = [row["dps"] for row in rows if row.get("dps") is not None and row["dps"] > 0]
    rank_map = {}
    for position, value in enumerate(sorted(set(dps_values), reverse=True), start=1):
        rank_map[value] = position
    for row in rows:
        dps = row.get("dps")
        if dps is not None and dps > 0:
            row["dps_rank"] = rank_map.get(dps)
        else:
            row["dps_rank"] = None
