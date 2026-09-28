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

The schedule snapshot is from the public nflverse game/schedule release. The dataset's own documentation says schedule data is refreshed during the season; this Worker checks it every five minutes. That cadence does not guarantee the upstream file itself changed, and the data may not provide in-progress live scores. Check reuse/redistribution rights before public launch or monetization; repository metadata alone does not settle rights to underlying NFL data.
