"""Route math for the Trading tab.

Two sources are combined:
1. Routes the app works out from all live buy and sell prices (computed).
2. Common routes from UEX /commodities_routes (used when one commodity is picked).

All profit numbers are in aUEC. Buy and sell prices are per SCU.
"""

from __future__ import annotations

from collections import defaultdict

from . import parse

MAX_PAIRS_PER_COMMODITY = 5
DEFAULT_TOP_ROUTES = 80


def place_text(terminal: dict | None, fallback: str = "") -> str:
    """Short 'where is it' text for a terminal, for example 'ArcCorp, Stanton'."""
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


def estimate_run(
    buy_price,
    sell_price,
    cargo_scu,
    stock_scu=0,
    demand_scu=0,
    budget=0,
) -> dict:
    """Work out one trade run.

    cargo_scu: ship cargo in SCU.
    stock_scu: SCU the buy terminal has. 0 means 'not reported', so no cap.
    demand_scu: SCU the sell terminal wants. 0 means 'not reported', so no cap.
    budget: aUEC you can spend. 0 means 'no limit'.

    Returns the numbers for a full cargo run and for the run you can afford.
    """
    cargo = max(0, parse.whole(cargo_scu))
    buy = max(0.0, parse.num(buy_price))
    sell = max(0.0, parse.num(sell_price))
    margin = sell - buy

    max_haul = cargo
    stock = max(0, parse.whole(stock_scu))
    demand = max(0, parse.whole(demand_scu))
    if stock > 0:
        max_haul = min(max_haul, stock)
    if demand > 0:
        max_haul = min(max_haul, demand)
    max_haul = max(0, max_haul)

    run_haul = max_haul
    budget_limit = max(0, parse.whole(budget))
    if budget_limit > 0 and buy > 0:
        run_haul = min(max_haul, int(budget_limit // buy))

    return {
        "margin_per_scu": margin,
        "max_haul_scu": max_haul,
        "trip_cost": max_haul * buy,
        "profit_per_trip": max_haul * margin,
        "run_scu": run_haul,
        "run_cost": run_haul * buy,
        "run_profit": run_haul * margin,
        "budget_limited": run_haul < max_haul,
    }


def _terminal_system(terminals: dict[int, dict], terminal_id: int) -> str:
    t = terminals.get(terminal_id)
    return parse.text(t.get("star_system_name")) if t else ""


def build_computed_routes(
    prices,
    terminals,
    cargo_scu,
    budget=0,
    system: str = "",
    commodity_id: int = 0,
    max_pairs: int = MAX_PAIRS_PER_COMMODITY,
) -> list[dict]:
    """Find the best buy-to-sell matches from all live prices.

    For every commodity, the app checks the cheapest buy terminals against the
    best paying sell terminals, and keeps pairs with a positive margin.
    """
    tmap = parse.terminal_map(terminals)
    system_key = parse.text(system).lower()
    wanted_commodity = parse.whole(commodity_id)

    buys: dict[int, list[dict]] = defaultdict(list)
    sells: dict[int, list[dict]] = defaultdict(list)
    for row in prices or []:
        cid = parse.whole(row.get("id_commodity"))
        if not cid:
            continue
        if wanted_commodity and cid != wanted_commodity:
            continue
        buy = parse.num(row.get("price_buy"))
        sell = parse.num(row.get("price_sell"))
        if buy > 0 and parse.whole(row.get("id_terminal")):
            buys[cid].append(row)
        if sell > 0 and parse.whole(row.get("id_terminal")):
            sells[cid].append(row)

    results: list[dict] = []
    for cid, buy_rows in buys.items():
        sell_rows = sells.get(cid)
        if not sell_rows:
            continue

        # Keep the best terminal for each price, then the best few terminals.
        buy_sorted = sorted(buy_rows, key=lambda r: parse.num(r.get("price_buy")))
        sell_sorted = sorted(sell_rows, key=lambda r: parse.num(r.get("price_sell")), reverse=True)
        top_buys = _unique_terminals(buy_sorted)[:max_pairs]
        top_sells = _unique_terminals(sell_sorted)[:max_pairs]

        for buy_row in top_buys:
            buy_tid = parse.whole(buy_row.get("id_terminal"))
            buy_price = parse.num(buy_row.get("price_buy"))
            buy_system = _terminal_system(tmap, buy_tid)
            if system_key and buy_system.lower() != system_key:
                continue
            buy_info = tmap.get(buy_tid)
            buy_name = parse.text(buy_info.get("name")) if buy_info else ""
            buy_name = buy_name or parse.text(buy_row.get("terminal_name"))
            for sell_row in top_sells:
                sell_tid = parse.whole(sell_row.get("id_terminal"))
                if sell_tid == buy_tid:
                    continue
                sell_price = parse.num(sell_row.get("price_sell"))
                if sell_price <= buy_price:
                    continue
                sell_system = _terminal_system(tmap, sell_tid)
                if system_key and sell_system.lower() != system_key:
                    continue
                est = estimate_run(
                    buy_price,
                    sell_price,
                    cargo_scu,
                    stock_scu=buy_row.get("scu_buy", 0),
                    demand_scu=sell_row.get("scu_sell", 0),
                    budget=budget,
                )
                if est["max_haul_scu"] <= 0 or est["margin_per_scu"] <= 0:
                    continue
                sell_info = tmap.get(sell_tid)
                sell_name = parse.text(sell_info.get("name")) if sell_info else ""
                sell_name = sell_name or parse.text(sell_row.get("terminal_name"))
                route = {
                    "source": "computed",
                    "commodity_id": cid,
                    "commodity_name": parse.text(buy_row.get("commodity_name")) or parse.text(sell_row.get("commodity_name")),
                    "buy_terminal_id": buy_tid,
                    "buy_terminal": buy_name,
                    "buy_place": place_text(buy_info, parse.text(buy_row.get("terminal_name"))),
                    "buy_system": buy_system,
                    "buy_price": buy_price,
                    "sell_terminal_id": sell_tid,
                    "sell_terminal": sell_name,
                    "sell_place": place_text(sell_info, parse.text(sell_row.get("terminal_name"))),
                    "sell_system": sell_system,
                    "sell_price": sell_price,
                    "stock_scu": parse.whole(buy_row.get("scu_buy")),
                    "demand_scu": parse.whole(sell_row.get("scu_sell")),
                    "buy_updated": parse.whole(buy_row.get("date_modified")),
                    "sell_updated": parse.whole(sell_row.get("date_modified")),
                }
                route.update(est)
                results.append(route)

    results.sort(key=lambda r: (-r["profit_per_trip"], -r["margin_per_scu"], r["commodity_name"].lower()))
    return results


def _unique_terminals(rows: list[dict]) -> list[dict]:
    seen = set()
    out = []
    for row in rows:
        tid = parse.whole(row.get("id_terminal"))
        if tid in seen:
            continue
        seen.add(tid)
        out.append(row)
    return out


def top_routes(routes: list[dict], n: int = DEFAULT_TOP_ROUTES) -> list[dict]:
    """Best routes by profit per trip and by profit per SCU, without duplicates."""
    by_trip = sorted(routes, key=lambda r: (-r["profit_per_trip"], -r["margin_per_scu"]))[:n]
    by_scu = sorted(routes, key=lambda r: (-r["margin_per_scu"], -r["profit_per_trip"]))[:n]
    seen = set()
    out = []
    for route in by_trip + by_scu:
        key = route_key(route)
        if key in seen:
            continue
        seen.add(key)
        out.append(route)
    out.sort(key=lambda r: (-r["profit_per_trip"], -r["margin_per_scu"]))
    return out


def route_key(route: dict) -> tuple:
    return (
        route.get("source", ""),
        route.get("commodity_id", 0),
        route.get("buy_terminal_id", 0),
        route.get("sell_terminal_id", 0),
    )


def normalize_uex_routes(rows, cargo_scu, budget=0, system: str = "") -> list[dict]:
    """Turn UEX /commodities_routes rows into the same shape as computed routes."""
    system_key = parse.text(system).lower()
    out = []
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        buy_price = parse.num(row.get("price_origin"))
        sell_price = parse.num(row.get("price_destination"))
        if buy_price <= 0 or sell_price <= buy_price:
            continue
        origin_system = parse.text(row.get("origin_star_system_name"))
        dest_system = parse.text(row.get("destination_star_system_name"))
        if system_key and (origin_system.lower() != system_key or dest_system.lower() != system_key):
            continue
        est = estimate_run(
            buy_price,
            sell_price,
            cargo_scu,
            stock_scu=row.get("scu_origin", 0),
            demand_scu=row.get("scu_destination", 0),
            budget=budget,
        )
        if est["max_haul_scu"] <= 0:
            continue
        code = parse.text(row.get("code"))
        buy_place = _join_place(
            row.get("origin_planet_name"),
            row.get("origin_orbit_name"),
            origin_system,
        )
        sell_place = _join_place(
            row.get("destination_planet_name"),
            row.get("destination_orbit_name"),
            dest_system,
        )
        route = {
            "source": "uex",
            "commodity_id": parse.whole(row.get("id_commodity")),
            "commodity_name": parse.text(row.get("commodity_name")),
            "buy_terminal_id": parse.whole(row.get("id_terminal_origin")),
            "buy_terminal": parse.text(row.get("origin_terminal_name")),
            "buy_place": buy_place,
            "buy_system": origin_system,
            "buy_price": buy_price,
            "sell_terminal_id": parse.whole(row.get("id_terminal_destination")),
            "sell_terminal": parse.text(row.get("destination_terminal_name")),
            "sell_place": sell_place,
            "sell_system": dest_system,
            "sell_price": sell_price,
            "stock_scu": parse.whole(row.get("scu_origin")),
            "demand_scu": parse.whole(row.get("scu_destination")),
            "distance_gm": parse.num(row.get("distance")),
            "uex_score": parse.whole(row.get("score")),
            "uex_profit": parse.num(row.get("profit")),
            "uex_investment": parse.num(row.get("investment")),
            "game_version_origin": parse.text(row.get("game_version_origin")),
            "game_version_destination": parse.text(row.get("game_version_destination")),
            "code": code,
            "url": ("https://uexcorp.space/trade/route?code=" + code) if code else "",
        }
        route.update(est)
        out.append(route)
    out.sort(key=lambda r: (-r["profit_per_trip"], -r["margin_per_scu"], r["commodity_name"].lower()))
    return out


def _join_place(*parts) -> str:
    clean = [parse.text(p) for p in parts if parse.text(p)]
    return ", ".join(dict.fromkeys(clean))
