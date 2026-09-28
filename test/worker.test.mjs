import test from 'node:test';
import assert from 'node:assert/strict';

const loaded = await import('../src/index.mjs').catch(() => ({}));
const worker = loaded.default ?? {};
const parseScheduleCsv = loaded.parseScheduleCsv;

class MemoryKV {
  constructor(entries = {}) {
    this.entries = new Map(Object.entries(entries));
  }
  async get(key) {
    return this.entries.get(key) ?? null;
  }
  async put(key, value) {
    this.entries.set(key, value);
  }
}

test('CSV parser preserves quoted commas and maps empty scores to null', () => {
  assert.equal(typeof parseScheduleCsv, 'function');
  const csv = [
    'game_id,season,game_type,week,gameday,away_team,away_score,home_team,home_score,stadium',
    '2026_01_WAS_DAL,2026,REG,1,2026-09-10,WAS,17,DAL,24,"Stadium, Arlington"',
    '2026_02_WAS_NYG,2026,REG,2,2026-09-17,WAS,,NYG,,MetLife',
  ].join('\n');
  assert.deepEqual(parseScheduleCsv(csv), [
    {
      game_id: '2026_01_WAS_DAL', season: 2026, game_type: 'REG', week: 1,
      gameday: '2026-09-10', away_team: 'WAS', away_score: 17,
      home_team: 'DAL', home_score: 24, stadium: 'Stadium, Arlington',
    },
    {
      game_id: '2026_02_WAS_NYG', season: 2026, game_type: 'REG', week: 2,
      gameday: '2026-09-17', away_team: 'WAS', away_score: null,
      home_team: 'NYG', home_score: null, stadium: 'MetLife',
    },
  ]);
});

test('Telegram /scores command returns team results without exposing a public data endpoint', async () => {
  assert.equal(typeof worker.fetch, 'function');
  const schedule = {
    season: 2026,
    fetchedAt: '2026-09-28T12:00:00.000Z',
    games: [
      { game_id: 'a', gameday: '2026-09-27', week: 3, away_team: 'NYG', away_score: 17, home_team: 'WAS', home_score: 20 },
      { game_id: 'b', gameday: '2026-10-04', week: 4, away_team: 'WAS', away_score: null, home_team: 'DAL', home_score: null },
      { game_id: 'c', gameday: '2026-09-28', week: 3, away_team: 'PHI', away_score: 21, home_team: 'NYJ', home_score: 10 },
    ],
  };
  const originalFetch = globalThis.fetch;
  let telegramRequest;
  globalThis.fetch = async (url, options) => {
    telegramRequest = { url: String(url), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request('https://bot.example/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-secret' },
      body: JSON.stringify({ message: { chat: { id: 123 }, text: '/scores WAS' } }),
    }), {
      TELEGRAM_WEBHOOK_SECRET: 'test-secret',
      TELEGRAM_BOT_TOKEN: 'test-token',
      SCHEDULES: new MemoryKV({ latest: JSON.stringify(schedule) }),
    });
    assert.equal(response.status, 200);
    assert.match(telegramRequest.url, /api\.telegram\.org\/bottest-token\/sendMessage$/);
    assert.equal(telegramRequest.body.chat_id, 123);
    assert.match(telegramRequest.body.text, /WAS — recent and upcoming/);
    assert.match(telegramRequest.body.text, /NYG 17–20 WAS/);
    assert.match(telegramRequest.body.text, /Lee Sharpe/);
    assert.match(telegramRequest.body.text, /CC BY 4\.0/);
    assert.match(telegramRequest.body.text, /creativecommons\.org\/licenses\/by\/4\.0/);
    assert.match(telegramRequest.body.text, /adapted for Touchdown Tales/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Telegram webhook rejects requests without the configured secret', async () => {
  assert.equal(typeof worker.fetch, 'function');
  const response = await worker.fetch(new Request('https://bot.example/telegram', { method: 'POST' }), {
    TELEGRAM_WEBHOOK_SECRET: 'expected-secret',
    TELEGRAM_BOT_TOKEN: 'test-token',
    SCHEDULES: new MemoryKV(),
  });
  assert.equal(response.status, 403);
});

test('scheduled refresh stores only the configured season with attribution metadata', async () => {
  assert.equal(typeof worker.scheduled, 'function');
  const csv = [
    'game_id,season,game_type,week,gameday,away_team,away_score,home_team,home_score',
    '2026_01_WAS_DAL,2026,REG,1,2026-09-10,WAS,17,DAL,24',
    '2025_01_WAS_DAL,2025,REG,1,2025-09-10,WAS,10,DAL,20',
  ].join('\n');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /nflverse-data\/releases\/download\/schedules\/games\.csv$/);
    return new Response(csv, { status: 200, headers: { 'content-type': 'text/csv' } });
  };
  const kv = new MemoryKV();
  let scheduledTask;
  try {
    worker.scheduled({}, { SCHEDULES: kv, CURRENT_NFL_SEASON: '2026' }, {
      waitUntil(promise) { scheduledTask = promise; },
    });
    await scheduledTask;
  } finally {
    globalThis.fetch = originalFetch;
  }
  const saved = JSON.parse(await kv.get('latest'));
  assert.equal(saved.season, 2026);
  assert.equal(saved.games.length, 1);
  assert.equal(saved.games[0].game_id, '2026_01_WAS_DAL');
  assert.match(saved.source, /nflverse/);
});

test('raw score and schedule endpoints are not publicly exposed', async () => {
  assert.equal(typeof worker.fetch, 'function');
  const schedule = { season: 2026, fetchedAt: 'test', games: [] };
  for (const path of ['/scores?team=WAS', '/schedule?team=WAS']) {
    const response = await worker.fetch(new Request(`https://bot.example${path}`), {
      SCHEDULES: new MemoryKV({ latest: JSON.stringify(schedule) }),
    });
    assert.equal(response.status, 404, `${path} should not be public`);
  }
});

test('bounded response reader rejects bodies larger than its configured limit', async () => {
  assert.equal(typeof loaded.readResponseTextLimited, 'function');
  await assert.rejects(
    loaded.readResponseTextLimited(new Response(new Uint8Array([1, 2, 3, 4, 5])), 4),
    /size limit/i,
  );
});

test('schedule refresh aborts a stalled upstream request', async () => {
  assert.equal(typeof loaded.refreshSchedule, 'function');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    assert.ok(options?.signal instanceof AbortSignal, 'fetch must receive an abort signal');
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('upstream timed out')), { once: true });
    });
  };
  try {
    await assert.rejects(
      loaded.refreshSchedule({ SCHEDULES: new MemoryKV(), SCHEDULE_FETCH_TIMEOUT_MS: '5' }),
      /upstream timed out/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const mondaySnapshot = {
  season: 2026,
  fetchedAt: '2026-09-28T12:00:00.000Z',
  games: [
    { game_id: 'sunday', week: 3, gameday: '2026-09-27', weekday: 'Sunday', away_team: 'SEA', away_score: 31, home_team: 'WAS', home_score: 33 },
    { game_id: 'mnf-current', week: 3, gameday: '2026-09-28', weekday: 'Monday', away_team: 'PHI', away_score: null, home_team: 'CHI', home_score: null },
    { game_id: 'mnf-next', week: 4, gameday: '2026-10-05', weekday: 'Monday', away_team: 'ATL', away_score: null, home_team: 'NO', home_score: null },
  ],
};

test('generic /scores spotlights tonight’s Monday Night game, then the next Monday game', () => {
  assert.equal(typeof loaded.formatScores, 'function');
  const tonight = loaded.formatScores(mondaySnapshot, null, new Date('2026-09-28T12:00:00-04:00'));
  assert.match(tonight, /Monday Night Football/);
  assert.match(tonight, /PHI at CHI/);
  assert.match(tonight, /Lee Sharpe/);
  assert.match(tonight, /CC BY 4\.0/);
  assert.match(tonight, /adapted for Touchdown Tales/i);
  assert.doesNotMatch(tonight, /SEA.*WAS/);

  const nextWeek = loaded.formatScores(mondaySnapshot, null, new Date('2026-09-29T12:00:00-04:00'));
  assert.match(nextWeek, /ATL at NO/);
  assert.doesNotMatch(nextWeek, /PHI at CHI/);
});

test('/start explains the generic Monday Night spotlight and gives its team codes', async () => {
  const originalFetch = globalThis.fetch;
  let telegramRequest;
  globalThis.fetch = async (url, options) => {
    telegramRequest = { url: String(url), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    await worker.fetch(new Request('https://bot.example/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-secret' },
      body: JSON.stringify({ message: { chat: { id: 123 }, text: '/start' } }),
    }), {
      TELEGRAM_WEBHOOK_SECRET: 'test-secret',
      TELEGRAM_BOT_TOKEN: 'test-token',
      SCHEDULES: new MemoryKV({ latest: JSON.stringify(mondaySnapshot) }),
    });
    assert.match(telegramRequest.body.text, /Monday Night Football/);
    assert.match(telegramRequest.body.text, /\/scores PHI/);
    assert.match(telegramRequest.body.text, /\/scores CHI/);
    assert.match(telegramRequest.body.text, /\/hype/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('/hype sends the hosted original touchdown animation', async () => {
  const originalFetch = globalThis.fetch;
  let telegramRequest;
  globalThis.fetch = async (url, options) => {
    telegramRequest = { url: String(url), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request('https://bot.example/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-secret' },
      body: JSON.stringify({ message: { chat: { id: 123 }, text: '/hype' } }),
    }), {
      TELEGRAM_WEBHOOK_SECRET: 'test-secret',
      TELEGRAM_BOT_TOKEN: 'test-token',
      SCHEDULES: new MemoryKV(),
    });
    assert.equal(response.status, 200);
    assert.match(telegramRequest.url, /api\.telegram\.org\/bottest-token\/sendAnimation$/);
    assert.equal(telegramRequest.body.chat_id, 123);
    assert.equal(telegramRequest.body.animation, 'https://touchdowntalesbot.9hvnht54jk.workers.dev/touchdown-reaction-loop.gif');
    assert.match(telegramRequest.body.caption, /Touchdown Tales/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
