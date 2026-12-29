# Star Citizen Helper

This folder is the home of Star Citizen Helper, for Freebuff Code. It is a
standalone project, not part of Dev Team or any other team.

The app helps Tyler who plays Star Citizen on PC. It has three tabs:
Trading (live UEX prices, routes, cargo, run cost and profit), Loadouts
(ship components and gear with prices and shops), and New Content (a plain
checklist guide to Alpha 5.0 in `content/new_content.json`).

It runs two ways:

- Local: `Start.bat` starts `app/server.py` at http://localhost:8765/.
- Website: static files in `web/` plus Netlify Functions in `netlify/`,
  set up by `netlify.toml`. Friends open the site with no token.

## Rules

Read `TEAM.md` first. It holds the team rules, roles and skills. All project
rules live in this folder.

- Team rules: `TEAM.md`
- Roles: `agents/`
- Skills: `skills/` (one folder per skill, with `SKILL.md` inside)
- Local Python app: `app/`
- Page files: `web/`
- Website functions: `netlify/functions/`
- New Content data: `content/new_content.json`
- Tests: `tests/` and `tests-js/`
- Status notes: `PLAN.md` and `README.md`

## Short version of the rules

- Plain English. Short sentences. No jargon. No em dashes.
- Facts need a source and a date checked. Never invent prices, patch details
  or ship slot sizes. UEX data is a crowd-sourced estimate.
- UEX token: never in a file, git, the front end or chat. Local: `data/settings.json`
  or the `UEX_TOKEN` environment variable. Website: only the Netlify
  environment variable `UEX_TOKEN` on this site.
- Never touch other folders in `D:\AI-Workspace` or other Netlify sites or
  GitHub repos.
- Run the checks before saying it works.
