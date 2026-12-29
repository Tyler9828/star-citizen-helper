---
name: trade-route-math
description: "Trade route math for Star Citizen: profit per SCU, profit per trip, run cost, budget caps, cargo and stock limits, and what a route estimate ignores."
---

# Trade route math

Checked 2026-12-29. Money is in aUEC. Buy and sell prices are per SCU.
The code lives in `app/routes.py` (Python) and `netlify/lib/routes.mjs`
(JS). Keep the two in step and test both.

## Inputs

- `cargo_scu`: ship cargo in SCU. Local app limits it to 1 to 2000. Default 8.
- `budget`: aUEC you can spend. `0` means no limit.
- `stock_scu`: SCU the buy terminal has. `0` means "not reported", so no cap.
- `demand_scu`: SCU the sell terminal wants. `0` means "not reported", so
  no cap.
- `system`: optional star system filter. Both buy and sell terminal must be
  in that system when it is set.

## Equations

```
margin_per_scu = sell_price - buy_price

max_haul_scu = cargo_scu
if stock_scu > 0:  max_haul_scu = min(max_haul_scu, stock_scu)
if demand_scu > 0: max_haul_scu = min(max_haul_scu, demand_scu)

trip_cost      = max_haul_scu * buy_price
profit_per_trip = max_haul_scu * margin_per_scu

run_scu = max_haul_scu
if budget > 0 and buy_price > 0:
    run_scu = min(max_haul_scu, floor(budget / buy_price))

run_cost     = run_scu * buy_price
run_profit   = run_scu * margin_per_scu
budget_limited = run_scu < max_haul_scu
```

- Whole numbers: SCU values are whole numbers, and prices read as numbers.
- Budget too small for one SCU gives `run_scu = 0`, `run_cost = 0`,
  `run_profit = 0`, and `budget_limited = true`.
- A negative margin is math, not an error. Computed routes only keep
  routes with a positive margin.

## Computed routes (from all live prices)

1. Group `/commodities_prices_all` rows by commodity. A row with
   `price_buy > 0` is a buy option. A row with `price_sell > 0` is a sell
   option.
2. For each commodity, sort buy rows by `price_buy` (cheapest first) and
   sell rows by `price_sell` (highest first).
3. Keep at most `MAX_PAIRS_PER_COMMODITY` (5) different terminals on each
   side.
4. Skip a pair when the buy and sell terminal are the same, or when
   `sell_price <= buy_price`.
5. Apply the system filter to both terminals.
6. Run `estimate_run` with the buy row's `scu_buy` as stock and the sell
   row's `scu_sell` as demand. Keep routes with a positive margin and haul.
7. Sort by profit per trip, then profit per SCU.
8. `top_routes` takes the top 80 by profit per trip and the top 80 by
   profit per SCU, removes duplicates by
   `(source, commodity_id, buy_terminal_id, sell_terminal_id)`, merges them
   and sorts by profit per trip.

## UEX common routes

- Loaded from `/commodities_routes?id_commodity=<id>` only when one
  commodity is picked.
- `price_origin` is the buy price. `price_destination` is the sell price.
- `scu_origin` is stock. `scu_destination` is demand.
- Drop rows with a buy price of 0 or a sell price not above the buy price.
- Apply the same `estimate_run` and system filter.
- Link: `https://uexcorp.space/trade/route?code=<code>` when `code` exists.
- Show at most 60 rows in the API reply and 40 in the page table.

## What a route estimate ignores

- Travel time, quantum fuel cost, and whether you need to refuel or repair.
- Landing and takeoff time, hangar time, and waiting for stock to refill.
- Cargo loading time and physical loading limits (container sizes, doors).
- Pirate or player danger, armistice zones and safe routes.
- Terminal fees or taxes, if any exist in game.
- Prices and stock changing while you fly. UEX data is player reported and
  can be up to 30 minutes old.
- Unreported stock or demand. A 0 means "not reported", not "none", so the
  full cargo is assumed.
- What fits in your ship beyond total SCU. Container size is not checked.
- Whether the commodity is legal to carry on that route. Restricted goods
  are marked, not blocked.

Always show the "last updated" time and say the numbers are estimates from
player reports.
