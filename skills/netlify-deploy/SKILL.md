---
name: netlify-deploy
description: "How the Star Citizen Helper website deploys: the GitHub repo, the separate Netlify site, the UEX_TOKEN environment variable, Netlify Functions and the check after deploy."
---

# Deploy Star Citizen Helper to Netlify

Checked 2026-12-29.

## What the site is

- `web/` is the static page. Netlify publishes this folder.
- `netlify/functions/api.mjs` is one Netlify Function (Node) that answers
  every `/api/...` call and proxies UEX.
- The function caches UEX replies in memory so the page stays fast and
  UEX gets fewer calls.
- The browser calls the same `/api/...` paths as the local app. It never
  sees the token.
- `content/new_content.json` is bundled into the function for
  `/api/newcontent`. It is the same file the local app reads.

## Repo and site (keep these separate from other projects)

- GitHub repo: `Tyler9828/star-citizen-helper`, branch `main`.
- Netlify site: "star-citizen-helper" (the site name may get a short suffix
  from Netlify if the name is taken).
- Never touch `Tyler9828/elm-scan-tool`, `Tyler9828/swing-trading-bot`, or
  Tyler's other Netlify sites, including MW4 Loadout Generator
  (`sunny-pastelito-eceda6`).
- The Netlify login and the GitHub login are stored on Tyler-PC. Use them;
  do not ask for passwords.
- A push to `main` deploys by itself once the site is linked to the repo.
  If the link needs a click, Tyler opens the site, then
  Site configuration > Build and deploy > Link repository, picks
  `Tyler9828/star-citizen-helper` and branch `main`.

## Environment variable

- Name: `UEX_TOKEN`. Set it on the new site only. Scope: all deploy
  contexts or production.
- Value: Tyler's free UEX app token. It must not be in any file in the
  repo, in git, in the front end or in chat.
- Never print the value in command output, logs or a reply.
- After the site is linked and redeployed, `/api/status` must show
  `has_token: true` and must not include the token itself.

## Files

- `netlify.toml`: publish folder `web`, functions folder `netlify/functions`,
  bundler `esbuild`.
- `netlify/functions/api.mjs`: the function (Functions v2 shape, handles
  `/api/*`).
- `netlify/lib/*.mjs`: JS port of `app/parse.py`, `app/routes.py` and
  `app/uex.py` (same shapes, same cache times).

## Deploy steps

1. Run the checks first: Python tests, JS tests, local server, local
   `npx netlify-cli dev`.
2. Commit only the site and team files. Check `git status`: `data/`,
   `.env`, `settings.json` and cache files must not be staged.
3. Push `main` to `Tyler9828/star-citizen-helper`.
4. If the site is not linked to the repo yet, deploy once with
   `npx netlify-cli deploy --prod` from the project folder, or link the
   repo in the Netlify page and push again.
5. Set `UEX_TOKEN` on the new site, then redeploy if needed.
6. Check the live URL:
   - `curl -s https://<site>/api/status` shows `has_token: true` and no
     token value.
   - `curl -s https://<site>/api/trading/data` returns commodities with
     real prices.
   - Open the page in a browser: pages load, Trading shows prices, Loadouts
     and New Content open, and the console has no errors.
   - View the page source: no token, no `UEX_TOKEN` value.
7. Write the live link in the final reply and say what still needs a click.

## Local command notes

- `npx --yes netlify-cli@latest status` shows the signed-in user.
- `npx netlify-cli sites:list` lists sites. Confirm you use only the new
  site ID.
- `npx netlify-cli dev` runs the page and functions at
  http://localhost:8888/ for a local check. Set `UEX_TOKEN` in the shell
  first.

## Local app stays

`Start.bat` and `python -m app.server` keep working with no internet. Do
not break the local server when you change the page or the function.
