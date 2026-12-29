# Star Citizen Helper: plan and status

Last updated: 2026-12-29. For Tyler, on Tyler-PC (Windows).
Live game checked: Star Citizen Alpha 5.0 "New Horizons" (18 Dec 2026 soft
launch, 22 Dec 2026 official launch, build 5.0.0-LIVE, hotfix 13486822 on
23 Dec 2026, no wipe, starting aUEC 20,000).

## Goal

One local app for Tyler that combines trading and loadouts, uses live UEX
prices, and has a built-in New Content tab with a plain guide to Alpha 5.0.

## Done (first version 0.1.0)

- [x] New top-level folder `D:\AI-Workspace\Star Citizen Helper`, standalone.
- [x] Local Python server (standard library only) and one-file start with
      `Start.bat`. Opens the browser at http://localhost (port 8765, or the
      next free port).
- [x] UEX API 2.0 client with local cache (`data/cache/`), stale-cache
      fallback when offline, and token storage in `data/settings.json`
      (gitignored) with `UEX_TOKEN` env fallback.
- [x] Settings box in the app to paste, save and remove the UEX token.
      The token is never sent back to the browser and never logged.
- [x] Trading tab:
      - commodity price table with best buy and best sell terminals;
      - route finder using computed buy-to-sell matches from
        `/commodities_prices_all` plus `/terminals`;
      - UEX `/commodities_routes` common routes when one commodity is picked;
      - ship cargo (SCU) picker, budget, star system filter;
      - rank by profit per SCU or profit per trip;
      - run cost and run profit, stock and demand caps, budget cap.
- [x] Loadouts tab: slots for shields, power plants, coolers, quantum drives,
      ship guns, missiles, turrets, helmets, torso/arms/legs armor,
      undersuits, backpacks and personal weapons. Prices and shops come from
      `/items` + `/items_prices_all`. Clear note that UEX has no per-ship
      slot sizes, so the app does not guess compatibility.
- [x] New Content tab: checklist guide to Alpha 5.0, saved in
      `content/new_content.json`. Ticks are saved in the browser only.
      Sources and check date are shown.
- [x] Dark cockpit theme, big labels, plain English.
- [x] Tests for parsing, route math, token storage and the content file,
      using sample UEX JSON. No token needed.
- [x] `AGENTS.md`, `README.md`, this file, `.gitignore`, `requirements.txt`.

## Checks run on 2026-12-29

- `python -m unittest discover -s tests -v`: 54 tests, OK. No token used.
- Started the server with `python -m app.server --no-browser` on a cold cache
  and checked `/`, `/style.css`, `/app.js`, `/api/status`,
  `/api/trading/data`, `/api/trading/routes`, `/api/loadouts/data` and
  `/api/newcontent` without a token, against live UEX. All returned 200.
  Cold load: trading about 1s, loadouts about 3s (14 slots, 203 ships).
  Unknown paths and `/../app/server.py` returned 404.
- Started through `Start.bat --no-browser --port 8799` from cmd: served 200.
- Looked at the app in the local browser: Trading, Loadouts, New Content and
  the Settings box loaded with no console errors. Ticked one New Content
  step (progress saved in localStorage) and reset it. Picked Agricium and
  saw computed routes and the UEX common routes table.
- Not checked: a real UEX token, and every filter or click path.

## Not done yet (later, only when Tyler asks)

- `.exe` wrapper. Use PyInstaller in a local `.venv`, or keep `Start.bat`.
- Tyler to make his free UEX token at https://uexcorp.space/api/apps and
  save it in the app's Settings box.
- Possible next features: remember last cargo/budget, limit routes by
  container size, per-ship slot sizes if UEX ever publishes them, more
  New Content patches.

## Known rough edges

- UEX has no thruster category in `/categories` yet, so thrusters are not in
  the Loadouts tab.
- UEX `/items` lists many paint and skin variants. The item search helps,
  but some slots (helmets, personal weapons) are long lists.
- The first Loadouts load makes about 12 UEX requests and can take a few
  seconds. After that it is cached for a day.
- Routes only know stock and demand when players have reported them (0 in
  UEX means "not reported").
- A price route is an estimate. Prices and stock in game can differ.
- New Content facts for community sources (contract payouts, ship notes) are
  from guides checked on 2026-12-28. The in-game board and RSI patch notes
  are the final word.
