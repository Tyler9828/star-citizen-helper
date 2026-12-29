---
name: star-citizen-patches
description: "Where official Star Citizen patch notes live, how to read a patch, and checked Alpha 5.0 facts with source links and dates."
---

# Star Citizen patches

Checked 2026-12-29.

## Where official patch notes live

- RSI Comm-Link, Patch Notes: https://robertsspaceindustries.com/en/comm-link/Patch-Notes
  The Alpha 5.0 patch notes are at
  https://robertsspaceindustries.com/en/comm-link/Patch-Notes/21486-Star-Citizen-Alpha-50
- Spectrum release notes and discussion:
  https://robertsspaceindustries.com/spectrum/community/SC/forum/190048/thread/star-citizen-alpha-5-0-live-release-notes
- RSI Comm-Link announcements and Q&A:
  - Alpha 5.0 New Horizons: https://robertsspaceindustries.com/spectrum/community/SC/forum/1/thread/alpha-5-0-new-horizons
  - Q&A: https://robertsspaceindustries.com/en/comm-link/engineering/21483-Q-A-Alpha-50-New-Features-Content
  - Nyx I guide: https://robertsspaceindustries.com/en/comm-link/transmission/21475-Travelers-Guide-To-The-Galaxy-Nyx-I
- Community summaries (use only for details the official notes leave out,
  and label them community):
  - https://timesaver.gg/blog/star-citizen-nyx-1-guide
  - https://scnews.sth2die4.com/2026/12/back-for-the-holidays-everything-that-changed-in-alpha-5-0
  - https://www.onlynuts.at/en/news/star-citizen-alpha-5-0-live-patchnotes-zu-build-13459838-6ed88e43
- Star Citizen Wiki: https://starcitizen.tools

## How to read a patch

1. Open the official patch notes for the LIVE build.
2. Write down: build number, live date, hotfix numbers and dates, wipe
   status, starting aUEC, new ships and vehicles, and changed systems.
3. Check the Spectrum release notes thread for corrections and known issues.
4. Use community guides only for details the official notes do not give
   (payouts, routes, tips). Mark them as community and give the date.
5. If sources disagree, say so in the guide and trust the official notes.
6. Put the facts in `content/new_content.json` only. Add the link and the
   date checked. Update `checked_on` to today.
7. Do not copy long text. Write short, plain sentences.

## Checked Alpha 5.0 facts (from content/new_content.json, checked 2026-12-28)

- Patch: Alpha 5.0 "New Horizons", now on LIVE servers.
- Soft launch 18 Dec 2026. Official launch 22 Dec 2026.
- Build 5.0.0-LIVE. Hotfix 13486822 went live on 23 Dec 2026.
- No wipe. Long term persistence was kept. Starting aUEC 20,000.
- Nyx I is the first planet built with Genesis (Planet Tech v5), in the
  Nyx system. It has Guild Halls and a surface mining rework.
- Guild Halls on Nyx I have Career Contract Boards for three guilds:
  Interstellar Transport Guild, United Resource Workers and Mercenary
  Guild. Guild reputation is a separate ladder from faction reputation.
- New ships and vehicles: Origin M60 light fighter, Anvil HM6 Auxilia,
  Greycat MFC, MISC Pelican, MISC Raptor.
- Also new: Starmap contract tracking, inventory and loot changes, ship
  combat rebalance, VR update, Arena Commander update.

## Rules

- Never invent patch details. If it is not in a source with a date, leave
  it out.
- New Content stays static and offline. No live calls from that tab.
- Ticks are saved in the browser only.
- When a new patch goes LIVE, update only `content/new_content.json`.
  Update the `patch`, `title`, dates, facts, links and sources.
- UEX has no per-ship slot sizes. Do not put a slot size claim in the guide
  unless an official source says it.
