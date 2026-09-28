---
title: TouchdownTalesBot Profile and Launch Copy
project: TouchdownTalesBot
status: draft
created: 2026-09-28
---

# TouchdownTalesBot Profile and Launch Copy

**Status:** prepared for review; not applied in BotFather and not published.

## Telegram profile

- **Display name:** `Touchdown Tales`
- **Description** (274 characters; Telegram limit 512 [12]):

  > Monday Night Football spotlight, NFL schedules, posted final scores, and a touchdown GIF. Try /scores for the featured matchup or /scores TEAM for a team view. Scores are posted results—not live play-by-play. Independent fan project; not affiliated with the NFL or any team.

- **About** (94 characters; Telegram limit 120 [12]):

  > Monday Night spotlight, NFL scores & schedules, plus a touchdown GIF. Independent fan project.

Telegram's BotFather profile commands are `/setname`, `/setdescription`, `/setabouttext`, `/setuserpic`, and `/setcommands`.[12] A profile name/description does not guarantee discoverability; users can open the username link directly, and bots cannot initiate a conversation.[14]

## Apply the profile in BotFather

In Telegram, open `@BotFather`, send each command below, select `@touchdowntalesbot` when prompted, and paste the matching text from the sections below:

1. `/setname`
2. `/setdescription`
3. `/setabouttext`
4. `/setuserpic` — upload `assets/touchdown-tales-avatar-candidate.jpg`
5. `/setcommands` — paste the command list after the `/hype` feature is deployed

No token or other credential is needed for these BotFather flows. Bot usernames can be opened directly via a `t.me/<username>` link; Telegram does not promise search ranking.[14]

## Command menu

Paste this list into BotFather's `/setcommands` flow after the `/hype` feature is deployed.[12]

```text
start - Monday Night spotlight and bot info
help - Show commands and score notes
scores - Monday Night matchup or team scores
schedule - Team schedule (add a team code)
hype - Show the touchdown celebration GIF
```

The bot's code accepts these commands; Telegram displays command suggestions/menu entries once the list is set.[12][13]

## Profile image

Use the original 512×512 JPG draft at `assets/touchdown-tales-avatar-candidate.jpg` with BotFather's `/setuserpic` flow.[12][13] It uses generic football/story imagery and does not use NFL or team marks.

## Telegram-first launch announcement — HOLD

Do not publish until written data-rights clearance is in hand.[2][7]

> Monday Night Football spotlight, NFL schedules, posted final scores, and a touchdown GIF—all in Telegram. Meet Touchdown Tales: https://t.me/touchdowntalesbot. Send /hype for the celebration loop. Independent fan project; not affiliated with the NFL or any team. Scores are posted results, not live play-by-play.

## Public data-rights gate

- The nflverse-data repository identifies CC BY 4.0, but its license grants only rights the licensor has authority to grant.[1][2]
- The schedule reference says these records are maintained by Lee Sharpe.[5]
- nflreadr says NFL data belong to their respective owners and are governed by those owners' terms.[7]
- These sources do not provide blanket clearance for this bot's public redistribution.[2][7]
- Before a public launch, get written confirmation from the relevant dataset maintainer/rights holder or switch to a feed whose terms expressly allow this use.[2][7]

### Rights inquiry draft — not sent

> Hello — I’m building a free, general-interest Telegram bot, @touchdowntalesbot, that shows NFL schedules and posted final scores. Its prototype reads schedule/final-score fields from the nflverse schedule release.[5] The bot caches the current season and refreshes periodically. May we publicly redistribute those fields through the bot, and if so, what attribution and reuse limits apply? Does permission cover public non-commercial use only, or also future ads/monetization? If nflverse cannot grant the underlying rights, could you point me to the relevant rights holder or a data feed whose terms allow this use? We will not use NFL/team logos or imply affiliation.

This request is only a draft. Do not post it publicly or send it to a maintainer without Jimmy's approval.

## Sources

[1] https://github.com/nflverse/nflverse-data
[2] https://raw.githubusercontent.com/nflverse/nflverse-data/main/LICENSE.md
[5] https://nflreadr.nflverse.com/reference/load_schedules.html
[7] https://nflreadr.nflverse.com/index.html
[12] https://core.telegram.org/bots/features
[13] https://core.telegram.org/bots/api
[14] https://core.telegram.org/bots
