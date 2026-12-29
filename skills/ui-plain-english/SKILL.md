---
name: ui-plain-english
description: "Page wording and layout rules for Star Citizen Helper: plain English, short sentences, no jargon, the dark cockpit look, and what the interface must always tell the player."
---

# UI and plain English

Checked 2026-12-29.

## Words

- Write simple English. Short sentences. Active voice.
- No jargon and no em dashes. Say what a term means the first time you use
  it. Example: "aUEC (the money in the game)".
- Use the same name for the same thing everywhere. Examples: "run cost",
  "run profit", "profit per SCU", "profit per trip", "cargo (SCU)".
- Keep button labels short and active. Example: "Refresh data", "Save
  token", "Open the Trading tab".
- Errors say what went wrong and what to do next. Example: "Could not
  reach UEX. Check your internet connection."

## What the page must always say

- Prices come from player reports on UEX. They are crowd-sourced and can
  be up to 30 minutes old.
- Show a "last updated" time: when prices were fetched, and the newest
  price report in the data.
- Do not call a price exact. A route is an estimate.
- UEX does not list slot sizes for each ship. The Loadouts tab does not
  guess what fits. Check the ship loadout screen in game before you buy.
- "0" in UEX stock or demand means "not reported", not "none".
- A dash means there is no price in UEX yet. "Not listed" means UEX has no
  size for the item.

## Look and layout

- Keep the dark cockpit theme: dark background, strong headings, big
  readable labels, green for profit, amber for warnings.
- Keep the 3 tabs: Trading, Loadouts, New Content.
- One main idea per card. Tables for lists of prices and items.
- No CDN, no web fonts, no build step. Works with plain files.
- The page must work on a phone for friends: tables scroll sideways inside
  their card, and the tab bar stays reachable.
- Buttons that do nothing on the website (the local Settings box) are
  hidden on the website instead of shown broken.

## Website wording

- Friends do not need a token. Do not show them token instructions.
- The top pill on the website says the data comes from UEX, not "token
  saved on this PC".
- The local app keeps its Settings box for Tyler's own token.

## Checks before you finish

- Read every new string aloud. If it sounds like a manual, shorten it.
- Check there are no em dashes.
- Check the page in a browser and look at the console.
