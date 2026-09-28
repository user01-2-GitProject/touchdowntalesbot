# Touchdown Tales Bot

Cloudflare Workers backend for `@touchdowntalesbot`. The current MVP accepts a Telegram webhook and serves NFL schedule/final-score data from a scheduled nflverse refresh.

## Current scope

- Public Worker route: `GET /health`; Telegram uses `POST /telegram` with Telegram's secret-token header. Direct HTTP `GET /scores` and `GET /schedule` are intentionally disabled; score data is returned only through Telegram commands.
- A five-minute Cloudflare Cron Trigger downloads the nflverse game/schedule release and stores the current NFL season in Workers KV. The refresh aborts after 10 seconds by default and rejects responses over 5 MiB.
- Telegram commands: `/start`, `/help`, `/scores`, `/scores WAS`, `/schedule WAS`, and `/hype` (sends the original touchdown animation). Unqualified `/scores` spotlights today's Monday Night Football game, or the next scheduled Monday-night matchup; add a team code for that team's results and schedule. `/start` and `/help` show the featured matchup's team codes as examples.
- Static asset route: `GET /touchdown-reaction-loop.gif` serves the original generic reaction GIF; the avatar draft stays outside the public asset directory.
- Scores are posted results, not live play-by-play. The source may lag; the bot includes its last-refresh time and attribution.
- Team stories/fact briefs are not wired in yet.

## Local development

```sh
npm install
npm test
npm run dev
```

## Cloudflare setup

The Worker and `SCHEDULES` KV namespace are configured in `wrangler.toml`. Cloudflare credentials are handled by Wrangler; never commit tokens or `.dev.vars`.

Set these Worker secrets from a secure terminal or Cloudflare dashboard:

- `TELEGRAM_BOT_TOKEN` — token from BotFather.
- `TELEGRAM_WEBHOOK_SECRET` — a random secret used to authenticate Telegram webhook requests.

Then deploy:

```sh
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npm run deploy
```

Configure Telegram's `setWebhook` method privately with the deployed URL ending in `/telegram` and the same `TELEGRAM_WEBHOOK_SECRET`. Do not put the bot token in GitHub, source files, logs, or chat messages.

## Data-source note

The schedule snapshot comes from the [nflverse schedule release](https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv), refreshed every five minutes; that does not guarantee the upstream file itself changed or provide live play-by-play. The repository is marked [CC BY 4.0](https://github.com/nflverse/nflverse-data/blob/main/LICENSE.md); `/scores` replies credit Lee Sharpe via nflverse/nflreadr, identify/link the license, link the source release, and disclose that Touchdown Tales adapts the data. [nflreadr's general terms](https://nflreadr.nflverse.com/index.html#terms-of-use) separately say NFL data belong to their respective owners and are governed by those owners' terms. Jimmy chose to proceed under the repository license with attribution; this is not a legal opinion about every underlying rights issue. Do not imply NFL/team affiliation, and do not reuse NFL/team logos.
