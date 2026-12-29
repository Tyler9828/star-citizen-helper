---
name: uex-api
description: "UEX API 2.0 for Star Citizen prices: base URL, Bearer token auth, the endpoints this app uses, cache times, and how to stay kind to UEX."
---

# UEX API 2.0

Checked 2026-12-29. Docs: https://uexcorp.space/api/documentation
Data comes from UEX (uexcorp.space). Prices are player reports. They are an
estimate, not an exact price.

## Base and reply shape

- Base URL: `https://api.uexcorp.uk/2.0/`
- Every reply is a JSON object with `status` and `data`.
- `status: "ok"` means `data` is a list. Anything else is an error.
- Fields can be `null`, numbers stored as text, or missing. Read every field
  with a safe helper that never throws on a bad value.
- Send a `User-Agent` header and `Accept: application/json`.

## Auth

- A free UEX app token can be sent as `Authorization: Bearer <token>`.
- The token only goes to UEX. Never send it to the browser, never log it,
  never put it in a file in git, never print it in chat.
- Local app: token comes from `data/settings.json` (gitignored) or the
  `UEX_TOKEN` environment variable, in that order.
- Website: token comes only from the Netlify environment variable
  `UEX_TOKEN` on the Star Citizen Helper site. The function sends it to
  UEX. Friends need no token.
- If UEX replies 401 or 403, the message says the token may be wrong. Do
  not include the token text in the message. If UEX replies 429, it is
  rate limiting. Wait and try again, or use the cached copy.

## Endpoints used by this app

| Resource | Endpoint | Used for |
|---|---|---|
| Commodities | `/commodities` | Names, average buy and sell, illegal flag. |
| All commodity prices | `/commodities_prices_all` | Price table and computed routes. |
| Terminals | `/terminals` | Where each terminal is, star system, place text. |
| Vehicles | `/vehicles` | Ship cargo (SCU), crew, ground vehicles. |
| Item categories | `/categories` | Category ids for Loadouts slots. |
| Items in one category | `/items?id_category=<id>` | Loadout items. UEX requires `id_category`. |
| All item prices | `/items_prices_all` | Shop and price (aUEC) per item. |
| Common routes | `/commodities_routes?id_commodity=<id>` | UEX common routes for one commodity. |

## Caching (same times in local app and site function)

| Resource | Cache time |
|---|---|
| `commodities` | 1 hour |
| `commodities_prices_all` | 30 minutes |
| `terminals` | 12 hours |
| `items_prices_all` | 12 hours |
| `vehicles` | 12 hours |
| `categories` | 24 hours |
| Items for one category | 24 hours |
| Routes for one commodity | 30 minutes |

- Local app: cache files live in `data/cache/` (gitignored).
- Website function: keep the cache in memory for the warm function. A cold
  start fetches again. Do not cache forever.
- If UEX cannot be reached, use the old cached copy and mark it stale with
  a warning that shows the fetch time. If there is no old copy, return a
  clear error with status 502.
- "Refresh data" clears the cache. Local: deletes cache files. Site: clears
  the function cache.

## Rate care

- Do not call UEX on every click. The Trading tab loads data once per page
  load and routes come from the same cached data.
- Loadouts loads item categories in parallel (at most 6 at a time in the
  local app) and caches them for a day.
- Routes are computed locally from cached prices and terminals. Only UEX
  common routes need another call, and only when one commodity is picked.
- Keep timeouts (60 seconds) and never retry in a tight loop.
- If UEX changes a field name or endpoint, check the docs and record the
  date checked.

## What not to do

- Do not guess a UEX field or a category id. Check the docs or a live reply.
- Do not claim a price is exact. Show "prices come from player reports" and
  a "last updated" time.
- Do not call UEX from the browser directly. The server or function does it.
