# Star Citizen Helper team workflow

This folder is the home of the Star Citizen Helper team. It is a standalone
team for Freebuff Code. It is not part of Dev Team or any other team, and it
does not follow their rules. All rules live in this folder. The shape is
copied from the ELM Scan Tool and SPT Modding Team folders.

The project is a local Windows app and a public website for Tyler, who plays
Star Citizen on PC. It has three tabs: Trading, Loadouts and New Content.

## Roles and order

Take one role at a time. Read `agents/<name>.md`. Run the roles in this
order on your own, without the user naming each one. When one role ends,
read the next role's file and carry on in the same turn.

1. `agents/trading-analyst.md`: routes, profit per SCU and per trip, cargo
   fit, and the route math in `app/routes.py` and `netlify/functions/`.
2. `agents/loadout-specialist.md`: ship components, gear, sizes, shops and
   prices, and the Loadouts slot list.
3. `agents/patch-guide-editor.md`: keeps `content/new_content.json` current
   for each game patch, with dates and source links.
4. `agents/web-dev.md`: the page, the local server, the Netlify functions and
   the deploy files (`web/`, `app/`, `netlify/`, `netlify.toml`).
5. `agents/tester.md`: runs the checks and reports the real result.
6. `agents/reviewer.md`: an independent read of the change before it is
   called done.

For a small one-file change, go straight to the role that fits (`trading-analyst`,
`loadout-specialist`, `patch-guide-editor` or `web-dev`), then `tester`, then
`reviewer`.

Pass work between roles in the same turn. Stop only for a decision that is
only Tyler's, or for something that needs Tyler: a login, a key, a payment,
or an OK to publish, push or deploy.

## Skills

Skills live in `skills/`. Each skill is a folder with a `SKILL.md` file: a
short name and description between `---` lines, then the steps. Read the
skill before you work on that part.

| Skill | Use it for |
|---|---|
| `skills/uex-api/SKILL.md` | UEX API 2.0 endpoints, auth, caching and rate care. |
| `skills/trade-route-math/SKILL.md` | Profit, investment, cargo limits, and what a route estimate ignores. |
| `skills/star-citizen-patches/SKILL.md` | Where official patch notes live, how to read a patch, and checked Alpha 5.0 facts. |
| `skills/netlify-deploy/SKILL.md` | How this site deploys: repo, Netlify site, env var, functions. |
| `skills/ui-plain-english/SKILL.md` | Page wording and layout rules. |

## Rules

- Write simple English. Short sentences. Active voice. No jargon. No em
  dashes. Say what a term means the first time you use it.
- Only use facts checked today. Give the source link and the date checked.
  Never invent prices, patch details or ship slot sizes.
- UEX data is crowd-sourced and cached up to 30 minutes. A price is an
  estimate from player reports, not an exact price.
- Do not fake Loadouts compatibility. UEX has no per-ship slot sizes, so
  show only what UEX has: component size and class, shop and price.
- Test before saying it works. Run the real check and show the command and
  the result. If you did not run it, say so.
- Never hardcode a UEX token. Never ask for the token in chat. Never commit
  a token or a secret. On the website the token lives only in the Netlify
  environment variable `UEX_TOKEN` on the Star Citizen Helper site.
- Never touch other team folders in `D:\AI-Workspace`. Never change, rename
  or redeploy Tyler's other Netlify sites (including MW4 Loadout Generator,
  `sunny-pastelito-eceda6`) or his other GitHub repos (`elm-scan-tool`,
  `swing-trading-bot`).
- Keep `content/new_content.json` as the only data file for the New Content
  tab. It stays static and works offline.
- Keep the local start (`Start.bat`) working. The website is the main way to
  share the app now.
- Do not build an `.exe` yet. Do not install global tools without Tyler's OK.
- New Content facts go in `content/new_content.json` only.

## Checks

Run from the project folder (`D:\AI-Workspace\Star Citizen Helper`):

```
python -m unittest discover -s tests -v
python -m app.server --no-browser
```

Open the URL the server prints (default http://localhost:8765/) and check the
pages and `/api/status`.

For the website, also check:

```
node --test tests-js/
```

after you run the JS tests for parsing and route math. Then run
`npx netlify-cli dev` and open http://localhost:8888/ to test the functions
with a local `UEX_TOKEN` environment variable.

After a deploy, open the live URL, click the Trading tab and check that real
prices load. Check the page source for the token: it must not be there.
