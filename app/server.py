"""Local web server for Star Citizen Helper.

Serves the pages in web/ and a small JSON API on http://localhost.
It listens on 127.0.0.1 only, so other computers cannot reach it.
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import traceback
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import __version__, content, parse, routes, uex, wiki

WEB_DIR = Path(__file__).resolve().parent.parent / "web"
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/sort.js": ("sort.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/config.js": ("config.js", "text/javascript; charset=utf-8"),
    "/ads.js": ("ads.js", "text/javascript; charset=utf-8"),
    "/ads.txt": ("ads.txt", "text/plain; charset=utf-8"),
    "/robots.txt": ("robots.txt", "text/plain; charset=utf-8"),
    "/sitemap.xml": ("sitemap.xml", "application/xml; charset=utf-8"),
    "/about.html": ("about.html", "text/html; charset=utf-8"),
    "/privacy.html": ("privacy.html", "text/html; charset=utf-8"),
}
DEFAULT_PORT = 8765
MAX_CARGO_SCU = 2000
MAX_BODY_BYTES = 16_384


def _stale_warnings(*pairs) -> list[str]:
    out = []
    for label, res in pairs:
        if res and res.get("stale"):
            msg = "%s: %s" % (label, res.get("error") or "showing saved data.")
            out.append(msg)
    return out


def _optional_resource(name: str):
    try:
        return uex.resource(name), None
    except uex.UexError as exc:
        return None, str(exc)


def _ships_from_vehicles(vehicles: list[dict]) -> list[dict]:
    return [v for v in vehicles if not v["is_concept"] and not v["is_ground_vehicle"]]


def api_status() -> dict:
    token, source = uex.get_token()
    return {
        "version": __version__,
        "has_token": bool(token),
        "token_source": source,
        "cache": uex.cache_summary(),
    }


def api_trading_data() -> dict:
    with ThreadPoolExecutor(max_workers=4) as pool:
        f_com = pool.submit(uex.resource, "commodities")
        f_price = pool.submit(uex.resource, "commodities_prices_all")
        f_term = pool.submit(uex.resource, "terminals")
        f_veh = pool.submit(_optional_resource, "vehicles")
        com_res = f_com.result()
        price_res = f_price.result()
        term_res = f_term.result()
        vehicles_res, vehicles_error = f_veh.result()

    commodities = parse.parse_commodities(com_res["data"])
    prices = parse.parse_prices_all(price_res["data"])
    terminals = parse.parse_terminals(term_res["data"])
    table = parse.summarize_commodities(commodities, prices, terminals)

    vehicles = parse.parse_vehicles(vehicles_res["data"]) if vehicles_res else []
    ships = [
        {
            "id": v["id"],
            "name": v["name"],
            "name_full": v["name_full"],
            "company": v["company_name"],
            "scu": v["scu"],
            "crew": v["crew"],
        }
        for v in _ships_from_vehicles(vehicles)
    ]
    ships.sort(key=lambda s: (-s["scu"], s["name_full"].lower()))

    systems = sorted({t["star_system_name"] for t in terminals if t["star_system_name"]})
    warnings = _stale_warnings(("Commodities", com_res), ("Prices", price_res), ("Terminals", term_res))
    if vehicles_error:
        warnings.append("Ship list: " + vehicles_error)

    return {
        "commodities": table,
        "ships": ships,
        "systems": systems,
        "updated": {
            "fetched_at": price_res["fetched_at"],
            "newest_report": parse.newest_report_time(prices),
            "stale": any(r and r.get("stale") for r in (com_res, price_res, term_res)),
        },
        "warnings": warnings,
    }


def api_trading_routes(qs: dict) -> dict:
    cargo = max(1, min(MAX_CARGO_SCU, parse.whole(qs.get("cargo", [8])[0], 8) or 8))
    budget = max(0, parse.whole(qs.get("budget", [0])[0], 0))
    system = parse.text(qs.get("system", [""])[0])
    commodity_id = max(0, parse.whole(qs.get("commodity_id", [0])[0], 0))

    price_res = uex.resource("commodities_prices_all")
    term_res = uex.resource("terminals")
    prices = parse.parse_prices_all(price_res["data"])
    terminals = parse.parse_terminals(term_res["data"])

    computed = routes.build_computed_routes(
        prices,
        terminals,
        cargo,
        budget=budget,
        system=system,
        commodity_id=commodity_id,
    )
    top = routes.top_routes(computed, routes.DEFAULT_TOP_ROUTES)

    notes = _stale_warnings(("Prices", price_res), ("Terminals", term_res))
    uex_common: list[dict] = []
    if commodity_id > 0:
        try:
            res = uex.routes_for_commodity(commodity_id)
            uex_common = routes.normalize_uex_routes(res["data"], cargo, budget=budget, system=system)
            uex_common = uex_common[:60]
            notes.extend(_stale_warnings(("UEX common routes", res)))
            if not uex_common:
                notes.append("UEX has no common routes for this commodity with these filters.")
        except uex.UexError as exc:
            notes.append("UEX common routes could not load: " + str(exc))
    else:
        notes.append("Pick one commodity to also see UEX common routes. The list below is worked out from all live prices.")

    return {
        "computed": top,
        "uex_common": uex_common,
        "cargo": cargo,
        "budget": budget,
        "system": system,
        "commodity_id": commodity_id,
        "updated": {
            "fetched_at": price_res["fetched_at"],
            "newest_report": parse.newest_report_time(prices),
        },
        "notes": notes,
    }


def api_loadouts_data() -> dict:
    category_ids: list[int] = []
    for slot in parse.LOADOUT_SLOTS:
        for category_id in slot["category_ids"]:
            if category_id not in category_ids:
                category_ids.append(category_id)

    def _optional_weapon_stats():
        try:
            return wiki.weapon_stats(), None
        except wiki.WikiError as exc:
            return None, str(exc)

    def _optional_armor_stats():
        try:
            return wiki.armor_stats(), None
        except wiki.WikiError as exc:
            return None, str(exc)

    category_items: dict[int, list[dict]] = {}
    category_updated: dict[int, int] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        f_price = pool.submit(uex.resource, "items_prices_all")
        f_cats = {cid: pool.submit(uex.items_for_category, cid) for cid in category_ids}
        f_veh = pool.submit(_optional_resource, "vehicles")
        f_wiki = pool.submit(_optional_weapon_stats)
        f_armor = pool.submit(_optional_armor_stats)
        price_res = f_price.result()
        for category_id, future in f_cats.items():
            res = future.result()
            category_items[category_id] = parse.parse_items(res["data"])
            category_updated[category_id] = res["fetched_at"]
        vehicles_res, vehicles_error = f_veh.result()
        weapon_stats_res, wiki_error = f_wiki.result()
        armor_stats_res, armor_error = f_armor.result()

    prices = parse.parse_item_prices(price_res["data"])
    offers = parse.offers_by_item(prices)

    slots = []
    for slot in parse.LOADOUT_SLOTS:
        items = parse.build_slot_items(slot, category_items, offers, weapon_stats_res, armor_stats_res)
        priced = sum(1 for item in items if item["price_min"] > 0)
        slots.append(
            {
                "key": slot["key"],
                "label": slot["label"],
                "group": slot["group"],
                "weapon": bool(slot.get("weapon")),
                "gear": bool(slot.get("gear")),
                "items": items,
                "item_count": len(items),
                "priced_count": priced,
            }
        )

    vehicles = parse.parse_vehicles(vehicles_res["data"]) if vehicles_res else []
    ships = _ships_from_vehicles(vehicles)
    ground = [v for v in vehicles if v["is_ground_vehicle"] and not v["is_concept"]]

    notes = [
        "UEX does not list slot sizes for each ship. Pick a ship to see its cargo and crew, "
        "then filter by component size. The app shows what UEX has: component size and class, "
        "shop, and price. It does not guess what fits your ship.",
        "UEX has no separate thruster category in its item list yet, so thrusters are not shown.",
        "Armor weight class and damage reduction come from the Star Citizen Wiki API, checked 2026-12-31. "
        "Damage reduction follows the game classes: flight suit / undersuit 10%, light 20%, medium 30%, heavy 40%, super heavy / specialized 50%.",
    ]
    warnings = _stale_warnings(("Item prices", price_res))
    if vehicles_error:
        warnings.append("Ship list: " + vehicles_error)
    if wiki_error:
        warnings.append("Weapon damage data: " + wiki_error)
    elif weapon_stats_res and weapon_stats_res.get("stale"):
        warnings.append("Weapon damage data: " + (weapon_stats_res.get("error") or "showing saved data."))
    if armor_error:
        warnings.append("Armor weight class data: " + armor_error)
    elif armor_stats_res and armor_stats_res.get("stale"):
        warnings.append("Armor weight class data: " + (armor_stats_res.get("error") or "showing saved data."))

    return {
        "slots": slots,
        "ships": ships,
        "ground_vehicles": ground,
        "updated": {
            "fetched_at": price_res["fetched_at"],
            "newest_report": parse.newest_report_time(prices),
            "categories_fetched_at": max(category_updated.values()) if category_updated else 0,
        },
        "notes": notes,
        "warnings": warnings,
    }


def api_newcontent() -> dict:
    return content.load_content()


class Handler(BaseHTTPRequestHandler):
    server_version = "StarCitizenHelper/" + __version__

    def log_message(self, fmt, *args):  # keep the console quiet and clean
        return

    def _send_bytes(self, body: bytes, content_type: str, status: int = 200) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._send_bytes(body, "application/json; charset=utf-8", status)

    def _send_error_json(self, message: str, status: int) -> None:
        self._send_json({"error": message}, status)

    def do_GET(self):
        parsed = urlparse(self.path)
        route = parsed.path
        qs = parse_qs(parsed.query)
        try:
            if route in STATIC_FILES:
                filename, ctype = STATIC_FILES[route]
                path = WEB_DIR / filename
                if not path.is_file():
                    self._send_error_json("Page file is missing: " + filename, 404)
                    return
                self._send_bytes(path.read_bytes(), ctype)
                return
            if route == "/api/status":
                self._send_json(api_status())
            elif route == "/api/trading/data":
                self._send_json(api_trading_data())
            elif route == "/api/trading/routes":
                self._send_json(api_trading_routes(qs))
            elif route == "/api/loadouts/data":
                self._send_json(api_loadouts_data())
            elif route == "/api/newcontent":
                self._send_json(api_newcontent())
            else:
                self._send_error_json("Unknown page or API path.", 404)
        except uex.UexError as exc:
            self._send_error_json(str(exc), 502)
        except (parse.UexDataError, content.ContentError) as exc:
            self._send_error_json(str(exc), 502)
        except Exception as exc:  # keep the server alive and show the cause
            traceback.print_exc()
            self._send_error_json("Something went wrong in the app: " + str(exc), 500)

    def _read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY_BYTES:
            raise ValueError("Request body is empty or too large.")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise ValueError("Request body is not valid JSON.") from exc
        if not isinstance(data, dict):
            raise ValueError("Request body must be a JSON object.")
        return data

    def do_POST(self):
        route = urlparse(self.path).path
        try:
            if route == "/api/settings":
                body = self._read_json_body()
                token = body.get("token", "")
                if not isinstance(token, str):
                    raise ValueError("Token must be text.")
                try:
                    has_token = uex.save_token(token)
                except ValueError as exc:
                    self._send_error_json(str(exc), 400)
                    return
                payload = api_status()
                payload["saved"] = True
                payload["has_token"] = has_token
                self._send_json(payload)
            elif route == "/api/refresh":
                removed = uex.clear_cache()
                payload = api_status()
                payload["removed"] = removed
                self._send_json(payload)
            else:
                self._send_error_json("Unknown API path.", 404)
        except ValueError as exc:
            self._send_error_json(str(exc), 400)
        except Exception as exc:
            traceback.print_exc()
            self._send_error_json("Something went wrong in the app: " + str(exc), 500)


def _make_server(host: str, port: int) -> ThreadingHTTPServer:
    ThreadingHTTPServer.allow_reuse_address = True
    return ThreadingHTTPServer((host, port), Handler)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Run Star Citizen Helper in your browser.")
    ap.add_argument("--host", default="127.0.0.1", help="Address to listen on (default 127.0.0.1).")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help="Port to use (default 8765).")
    ap.add_argument("--no-browser", action="store_true", help="Do not open the browser.")
    args = ap.parse_args(argv)

    server = None
    port = args.port
    last_error = None
    for candidate in range(args.port, args.port + 12):
        try:
            server = _make_server(args.host, candidate)
            port = candidate
            break
        except OSError as exc:
            last_error = exc
    if server is None:
        print("Could not start the app on port %d: %s" % (args.port, last_error))
        return 1

    url = "http://localhost:%d/" % port
    print("=====================================")
    print(" Star Citizen Helper %s" % __version__)
    print(" Open in your browser: %s" % url)
    print(" Press Ctrl+C to stop.")
    print("=====================================")
    sys.stdout.flush()

    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Star Citizen Helper.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
