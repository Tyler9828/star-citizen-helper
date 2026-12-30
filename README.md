# Star Citizen Helper

A small app for Tyler, who plays Star Citizen on PC. It puts trading,
loadouts and a plain guide to the current update in one place, in the
browser.

It runs two ways:

- **Website** (the main way, to share with friends): static page in `web/`
  and Netlify Functions in `netlify/`. Friends open the link and need no
  token. The UEX token lives on the server in the Netlify environment
  variable `UEX_TOKEN`.
- **Local app** (`Start.bat`): Python server on `http://localhost:8765/`.
  Works with no internet from the local cache.

- **Trading**: live commodity prices, where to buy and sell, a route finder
  ranked by profit per SCU or profit per trip, a ship cargo (SCU) picker,
  and run cost/profit estimates.
- **Loadouts**: ship components and gear, with shop and price in aUEC.
- **New Content**: a checklist guide to Alpha 5.0 "New Horizons", saved in
  the folder, so it works with no internet.

Prices come from player reports on UEX (uexcorp.space). They are
crowd-sourced and can be up to 30 minutes old.

## Start the local app

Double-click `Start.bat` in this folder.

A black window opens, then your browser opens at http://localhost:8765/.
Keep the black window open while you use the app. Close it (or press Ctrl+C)
to stop the app.

You can also start it by hand:

```
cd "D:\AI-Workspace\Star Citizen Helper"
python -m app.server
```

Needs Python 3.12 or newer (3.14.5 is installed on this PC). No other
packages are needed.

Local token: the app works without a token, but UEX can slow down or block
heavy use. A free token avoids that. In the local app click **Settings**,
paste your free token from https://uexcorp.space/api/apps and click **Save
token**. It is saved only on this PC in `data\settings.json` (gitignored),
or you can set the `UEX_TOKEN` environment variable.

## Website

- Static files: `web/` (`index.html`, `style.css`, `app.js`).
- Function: `netlify/functions/api.mjs`, with helper code in `netlify/lib/`.
  It answers `/api/...` and calls UEX with the `UEX_TOKEN` environment
  variable on the Netlify site.
- `netlify.toml` sets the publish folder and functions folder.
- UEX replies are cached inside the function, with the same cache times as
  the local app.
- On the website the Settings box is hidden. Friends need no token.
- Pushing to `main` in the GitHub repo deploys the site by itself.
- Deploy details and live link: see `PLAN.md` and `skills/netlify-deploy/SKILL.md`.

## Ads and site settings

All site settings are in one file: `web/config.js`.

- To turn on ads, apply to Google AdSense for this site, then paste your
  publisher ID in `web/config.js` -> `adsPublisherId` as
  `ca-pub-1234567890123456`. That one edit turns on the 3 responsive ad
  spots: a banner under the header, one below the results in each tab, and
  one above the footer.
- `adsEnabled` is the main on/off switch. `adSlots` holds optional numeric
  ad unit slot IDs (leave `""` to use one responsive unit). `contactEmail`
  is shown on the About page.
- With the publisher ID empty: no Google scripts load and no ad boxes show.
- Ads run on the public website only, never on the local app, and only
  after the visitor clicks Accept on the cookie notice.
- Also paste the same number without `ca-` in `web/ads.txt` in place of
  `pub-XXXXXXXXXXXXXXXX` when AdSense approves the site.
- Pages: `web/about.html`, `web/privacy.html`. Files: `web/ads.txt`,
  `web/robots.txt`, `web/sitemap.xml`.

## What the 3 tabs do

### Trading

- Pick your ship to set the cargo size in SCU, or type the SCU by hand.
- Type a budget in aUEC (0 means no limit) and pick a star system if you
  want routes inside one system only.
- **Best routes** ranks buy-to-sell matches by profit per trip or profit per
  SCU. It shows the run cost and the run profit for your cargo and budget.
  Stock and demand are used when players have reported them.
- Pick one **commodity** to also load **UEX common routes** for that
  commodity, with a link to open the route on UEX.
- **Commodity prices** lists every commodity with the best buy terminal and
  the best sell terminal.

### Loadouts

- Pick a ship to see its cargo and crew from UEX.
- Pick a slot: shields, power plants, coolers, quantum drives, ship guns,
  missiles, turrets, or gear such as helmets, armor, undersuits, backpacks
  and personal weapons.
- Filter by component size and search by name or maker.

Important: UEX does not list slot sizes for each ship. The app does not
guess what fits your ship. Check the ship loadout screen in game before you
buy a part. UEX also has no separate thruster category yet, so thrusters
are not shown.

### New Content

- A plain checklist guide to Alpha 5.0 for a returning player.
- Tick each step as you go. Ticks are saved in this browser only.
- Works with no internet in the local app. The guide is one file:
  `content/new_content.json`.

## Update the guide for the next patch

Edit `content/new_content.json` only. Change the patch name, dates, facts,
links and sources. Keep the same structure: `patch`, `title`, `sections`,
`ships`, `links`, `sources`.

## Tests

Python tests (no token, no internet):

```
cd "D:\AI-Workspace\Star Citizen Helper"
python -m unittest discover -s tests -v
```

JS tests for the website function and math (no token, no internet):

```
node --test tests-js/
```

## Files

| Path | What it is |
|---|---|
| `Start.bat` | One-click start of the local app. |
| `app/` | Local Python server, UEX client, parsing, routes, content loader. |
| `web/` | The page: `index.html`, `style.css`, `app.js`, plus `config.js` (site settings), `ads.js` (ads and consent), `about.html`, `privacy.html`, `ads.txt`, `robots.txt`, `sitemap.xml`. |
| `netlify.toml` | Netlify site config for the website. |
| `netlify/functions/api.mjs` | Netlify Function: UEX proxy and JSON API. |
| `netlify/lib/` | JS port of UEX client, parsing and route math. |
| `content/new_content.json` | The New Content guide. Edit this for a new patch. |
| `tests/` | Python unit tests and sample UEX JSON. |
| `tests-js/` | JS unit tests for the website code. |
| `data/` | Local token and cache. Not in git. |
| `TEAM.md` | Team rules, roles and skills. |
| `agents/` | Role files for the team. |
| `skills/` | Skills, one folder per skill with `SKILL.md`. |
| `PLAN.md` | Plan, status and known rough edges. |

## Status and limits

- A trade route is an estimate. Prices, stock and demand change in game.
- This app is not affiliated with Cloud Imperium Games or UEX.
