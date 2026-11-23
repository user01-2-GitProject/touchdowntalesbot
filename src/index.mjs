const SCHEDULES_URL = 'https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv';
const SOURCE_LABEL = 'nflverse/nflreadr schedule data';
const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
const SOURCE_ATTRIBUTION = `Data: ${SOURCE_LABEL}, maintained by Lee Sharpe. CC BY 4.0 (${LICENSE_URL}). Adapted for Touchdown Tales. Source: ${SCHEDULES_URL}.`;
const TOUCHDOWN_GIF_URL = 'https://touchdowntalesbot.9hvnht54jk.workers.dev/touchdown-reaction-loop.gif';
const KV_KEY = 'latest';
const DISPLAY_FIELDS = [
  'game_id', 'season', 'game_type', 'week', 'gameday', 'weekday', 'gametime',
  'away_team', 'away_score', 'home_team', 'home_score', 'overtime', 'location', 'stadium',
];

// Memoized Intl.DateTimeFormat instances to avoid repeated construction in hot paths.
// Intl.DateTimeFormat is expensive to create; reusing formatters significantly reduces
// overhead when formatting many dates (e.g., during schedule parsing and command handling).
const EASTERN_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const UTC_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', weekday: 'long',
});

function parseCsvRows(input) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Malformed schedule CSV: unterminated quoted field');
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''));
    if (row.some((value) => value !== '')) rows.push(row);
  }
  return rows;
}

function parseScheduleCsv(csv, season = null) {
  // The upstream release is line-oriented. Select the requested season before
  // doing the full CSV state-machine parse so the Worker stays within its CPU
  // budget when the release contains decades of games.
  if (season !== null) {
    const lines = csv.split(/\r?\n/);
    const headerLine = lines.shift() ?? '';
    const header = parseCsvRows(headerLine)[0] ?? [];
    const seasonIndex = header.indexOf('season');
    if (seasonIndex < 0) throw new Error('Schedule CSV is missing required columns');
    const marker = `,${Number(season)},`;
    const selectedLines = lines.filter((line) => {
      if (!line) return false;
      if (seasonIndex === 1) return line.includes(marker);
      let fieldStart = 0;
      for (let fieldIndex = 0; fieldIndex <= seasonIndex; fieldIndex += 1) {
        const delimiter = line.indexOf(',', fieldStart);
        const fieldEnd = delimiter < 0 ? line.length : delimiter;
        if (fieldIndex === seasonIndex) {
          return line.slice(fieldStart, fieldEnd) === String(Number(season));
        }
        fieldStart = delimiter + 1;
      }
      return false;
    });
    csv = [headerLine, ...selectedLines].join('\n');
  }

  const rows = parseCsvRows(csv);
  if (rows.length < 2) return [];
  const headers = rows[0];
  const selectedHeaders = headers.filter((header) => DISPLAY_FIELDS.includes(header));
  if (!selectedHeaders.includes('season') || !selectedHeaders.includes('game_id')) {
    throw new Error('Schedule CSV is missing required columns');
  }

  return rows.slice(1).map((values) => {
    const source = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
    const game = {};
    for (const key of selectedHeaders) {
      const value = source[key];
      if (key === 'season' || key === 'week' || key === 'overtime') {
        game[key] = value === '' ? null : Number(value);
      } else if (key === 'away_score' || key === 'home_score') {
        game[key] = value === '' ? null : Number(value);
      } else {
        game[key] = value === '' ? null : value;
      }
    }
    return game;
  }).filter((game) => season === null || game.season === Number(season));
}

function currentNflSeason(date = new Date()) {
  const year = date.getUTCFullYear();
  return date.getUTCMonth() >= 7 ? year : year - 1;
}

async function readSnapshot(kv) {
  if (!kv) return null;
  const value = await kv.get(KV_KEY);
  if (!value) return null;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function teamFilter(games, team) {
  if (!team) return games;
  const abbreviation = team.toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(abbreviation)) return null;
  return games.filter((game) => game.away_team === abbreviation || game.home_team === abbreviation);
}

function formatDate(date) {
  if (!date) return 'Date TBA';
  return date;
}

function easternDate(date) {
  const parts = EASTERN_DATE_FORMATTER.formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function mondayGames(games) {
  return games.filter((game) => {
    if (game.weekday) return game.weekday.toLowerCase() === 'monday';
    if (!game.gameday) return false;
    return UTC_WEEKDAY_FORMATTER.format(new Date(`${game.gameday}T12:00:00Z`)).toLowerCase() === 'monday';
  });
}

function selectMondayNightGames(games, now = new Date()) {
  const today = easternDate(now);
  const mondaySchedule = mondayGames(games);

  // Single pass: categorize Monday games into current, upcoming, and completed.
  // This replaces 5 separate filter/sort passes with one loop and up to two sorts.
  const currentDateGames = [];
  const upcomingGames = [];
  const completedGames = [];

  for (const game of mondaySchedule) {
    if (game.gameday === today) {
      currentDateGames.push(game);
    } else if (game.gameday > today) {
      upcomingGames.push(game);
    } else if (game.away_score !== null && game.home_score !== null) {
      completedGames.push(game);
    }
  }

  if (currentDateGames.length) return currentDateGames;

  if (upcomingGames.length) {
    upcomingGames.sort((a, b) => a.gameday.localeCompare(b.gameday));
    const nextDate = upcomingGames[0].gameday;
    return mondaySchedule.filter((game) => game.gameday === nextDate);
  }

  if (completedGames.length) {
    completedGames.sort((a, b) => b.gameday.localeCompare(a.gameday));
    const recentDate = completedGames[0].gameday;
    return mondaySchedule.filter((game) => game.gameday === recentDate);
  }

  return [];
}

function formatMondayNight(snapshot, now = new Date()) {
  const games = selectMondayNightGames(snapshot.games ?? [], now);
  if (!games.length) return 'No Monday Night Football matchup is listed in the current schedule.';

  const today = easternDate(now);
  const date = games[0].gameday;
  const heading = date === today
    ? 'Monday Night Football'
    : date > today ? 'Next Monday Night Football' : 'Most recent Monday Night Football';
  const lines = [`${heading} — ${formatDate(date)}`];
  for (const game of games) {
    if (game.away_score !== null && game.home_score !== null) {
      lines.push(`Final: ${game.away_team} ${game.away_score}–${game.home_score} ${game.home_team}`);
    } else {
      lines.push(`${game.away_team} at ${game.home_team}`);
    }
  }
  const first = games[0];
  lines.push('', `Team view: /scores ${first.away_team} or /scores ${first.home_team}.`);
  lines.push('', `${SOURCE_ATTRIBUTION} Last refreshed ${snapshot.fetchedAt ?? 'unknown'} UTC. Scores are posted results, not live play-by-play.`);
  return lines.join('\n');
}

function formatHelp(snapshot, now = new Date()) {
  const games = snapshot ? selectMondayNightGames(snapshot.games ?? [], now) : [];
  const teamExamples = games.length
    ? `For a team view, try /scores ${games[0].away_team} or /scores ${games[0].home_team}.`
    : 'For a team view, try /scores WAS (replace WAS with any team code).';
  return `Touchdown Tales spotlights Monday Night Football. Try /scores for the featured matchup. ${teamExamples} Want a touchdown GIF? Try /hype. Scores are posted results, not live play-by-play.`;
}

function formatScores(snapshot, team, now = new Date()) {
  if (!team) return formatMondayNight(snapshot, now);
  const games = teamFilter(snapshot.games ?? [], team);
  if (!games) return 'Use a 2–3 letter NFL team code, for example /scores WAS.';
  const today = easternDate(now);

  // Single pass: categorize into completed and upcoming, then sort each once.
  // Replaces two separate filter+sort passes with one loop and two sorts.
  const completed = [];
  const upcoming = [];

  for (const game of games) {
    const hasScore = game.away_score !== null && game.home_score !== null;
    if (hasScore && game.gameday <= today) {
      completed.push(game);
    } else if (!hasScore && game.gameday >= today) {
      upcoming.push(game);
    }
  }

  completed.sort((a, b) => `${b.gameday}${String(b.week).padStart(2, '0')}`.localeCompare(`${a.gameday}${String(a.week).padStart(2, '0')}`));
  const recentCompleted = completed.slice(-4).reverse();

  upcoming.sort((a, b) => `${a.gameday}${String(a.week).padStart(2, '0')}`.localeCompare(`${b.gameday}${String(b.week).padStart(2, '0')}`));
  const nextUpcoming = upcoming.slice(0, 4);

  const lines = [`${team.toUpperCase()} — recent and upcoming`];
  if (recentCompleted.length) {
    lines.push('', 'Final scores:');
    for (const game of recentCompleted) {
      lines.push(`${formatDate(game.gameday)} · ${game.away_team} ${game.away_score}–${game.home_score} ${game.home_team}`);
    }
  }
  if (nextUpcoming.length) {
    lines.push('', 'Upcoming:');
    for (const game of nextUpcoming) {
      lines.push(`${formatDate(game.gameday)} · ${game.away_team} at ${game.home_team}`);
    }
  }
  if (!recentCompleted.length && !nextUpcoming.length) lines.push('', 'No matching games found in the current schedule.');
  lines.push('', `${SOURCE_ATTRIBUTION} Last refreshed ${snapshot.fetchedAt ?? 'unknown'} UTC. Scores are posted results, not live play-by-play.`);
  return lines.join('\n');
}

async function readResponseTextLimited(response, maxBytes = 5 * 1024 * 1024) {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength && Number(declaredLength) > maxBytes) {
    try { await response.body?.cancel(); } catch { /* already closed */ }
    throw new Error(`Upstream schedule response exceeds size limit (${maxBytes} bytes)`);
  }
  if (!response.body) throw new Error('Upstream schedule response has no body');

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(`Upstream schedule response exceeds size limit (${maxBytes} bytes)`);
      }
      chunks.push(value);
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* already closed */ }
    throw error;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function refreshSchedule(env) {
  if (!env.SCHEDULES) throw new Error('SCHEDULES KV binding is not configured');
  const configuredTimeout = Number(env.SCHEDULE_FETCH_TIMEOUT_MS) || 10000;
  const timeoutMs = Math.min(30000, Math.max(1, configuredTimeout));
  const response = await fetch(SCHEDULES_URL, {
    headers: { accept: 'text/csv' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`nflverse schedule download failed: HTTP ${response.status}`);
  const season = Number(env.CURRENT_NFL_SEASON) || currentNflSeason();
  const csv = await readResponseTextLimited(response);
  const games = parseScheduleCsv(csv, season);
  if (!games.length) throw new Error(`No games found for NFL season ${season}`);
  const snapshot = {
    season,
    fetchedAt: new Date().toISOString(),
    source: SOURCE_LABEL,
    sourceUrl: SCHEDULES_URL,
    games,
  };
  await env.SCHEDULES.put(KV_KEY, JSON.stringify(snapshot), { expirationTtl: 14 * 24 * 60 * 60 });
  return snapshot;
}

async function sendTelegramMessage(env, chatId, text) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!response.ok) throw new Error(`Telegram sendMessage failed: HTTP ${response.status}`);
}

async function sendTelegramAnimation(env, chatId) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendAnimation`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      animation: TOUCHDOWN_GIF_URL,
      caption: 'Touchdown Tales touchdown celebration! Try /scores for the Monday Night spotlight.',
    }),
  });
  if (!response.ok) throw new Error(`Telegram sendAnimation failed: HTTP ${response.status}`);
}

async function handleTelegram(request, env) {
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN) {
    return jsonResponse({ error: 'Telegram webhook secrets are not configured' }, 503);
  }
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400);
  }
  const message = update.message;
  const chatId = message?.chat?.id;
  const text = message?.text?.trim();
  if (!chatId || !text) return jsonResponse({ ok: true, ignored: true });

  const command = text.match(/^\/(start|help|scores|schedule|hype)(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z]{2,3}))?\s*$/i);
  if (command?.[1].toLowerCase() === 'hype') {
    await sendTelegramAnimation(env, chatId);
    return jsonResponse({ ok: true });
  }
  const snapshot = await readSnapshot(env.SCHEDULES);
  let reply;
  if (!command || command[1].toLowerCase() === 'start' || command[1].toLowerCase() === 'help') {
    reply = formatHelp(snapshot);
  } else {
    reply = snapshot
      ? formatScores(snapshot, command[2] ?? null)
      : 'Schedule data is not loaded yet. Please try again shortly.';
  }
  await sendTelegramMessage(env, chatId, reply);
  return jsonResponse({ ok: true });
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') {
      const snapshot = await readSnapshot(env.SCHEDULES);
      return jsonResponse({ status: 'ok', scheduleLoaded: Boolean(snapshot), season: snapshot?.season ?? null });
    }
    if (request.method === 'POST' && url.pathname === '/telegram') return handleTelegram(request, env);
    return jsonResponse({ error: 'Not found' }, 404);
  },
  scheduled(_event, env, context) {
    context.waitUntil(refreshSchedule(env));
  },
};

export { currentNflSeason, formatScores, parseScheduleCsv, readResponseTextLimited, refreshSchedule };
export default worker;
