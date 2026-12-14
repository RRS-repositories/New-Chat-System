// Nova's read-only channel access: a key, GET only, and only the listed channels.
// Run: node --test test/reader.test.js
//
// No database: a stand-in `db` answers the queries, so these check the gate, the
// channel list and the query shape, not Postgres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/index.js';

const KEY = 'test-reader-key-0123456789';
const BOT_KEY = 'test-bot-key-0123456789';
const MSG = '11111111-1111-1111-1111-111111111111';
const SECRET_MSG = '22222222-2222-2222-2222-222222222222';

const dist = mkdtempSync(join(tmpdir(), 'chat-ui-reader-'));
mkdirSync(join(dist, 'assets'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Chat</title>');

const CHANNELS = [
  { id: 'c-crl', display_name: 'Credit Report Lenders', name: 'credit-report-lenders', type: 'private' },
  { id: 'c-esc', display_name: 'ESCALATION', name: 'escalation-email', type: 'private' },
  { id: 'c-hr', display_name: 'HR PRIVATE', name: 'hr-private', type: 'private' },
];

const row = (id, channel_id, content, extra = {}) => ({
  id,
  channel_id,
  created_at: new Date('2026-12-14T01:26:00Z'),
  created_at_raw: '2026-12-14 01:26:00.123456+00',
  edited_at: null,
  type: 'message',
  content,
  sender: 'Sarah B.',
  reply_count: '0',
  files: [],
  ...extra,
});

function makeDb({ rows = [] } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/FROM chat\.channels/.test(sql) && /archived_at IS NULL/.test(sql))
        return { rows: CHANNELS, rowCount: CHANNELS.length };
      if (/max\(m\.created_at\)/.test(sql))
        return { rows: params[0].map((id) => ({ id, last_at: new Date('2026-12-14T01:26:00Z'), last_24h: '3' })) };
      if (/WHERE x\.id = \$1/.test(sql)) {
        const allowed = params[1];
        if (params[0] === MSG && allowed.includes('c-crl'))
          return { rows: [row(MSG, 'c-crl', "Credit report: can't review client 251607", { reply_count: '1' })] };
        return { rows: [] };
      }
      if (/WHERE x\.thread_id = \$1/.test(sql))
        return { rows: [row('r-1', 'c-crl', 'Done by hand', { sender: 'Jo' })] };
      if (/FROM chat\.messages x/.test(sql)) return { rows };
      return { rows: [], rowCount: 0 };
    },
  };
}

function makeApp(db, env = {}) {
  const config = {
    ...loadConfig({
      DB_HOST: 'h',
      DB_NAME: 'n',
      DB_USER: 'u',
      DB_PASSWORD: 'p',
      SESSION_JWT_SECRET: 'x'.repeat(40),
      CHAT_BOT_KEY: BOT_KEY,
      CHAT_BOT_USER_ID: '486',
      CHAT_READER_KEY: KEY,
      CHAT_READER_CHANNELS: 'Credit Report Lenders, ESCALATION, Does Not Exist',
      ...env,
    }),
    uiDist: dist,
  };
  return createApp({ config, db, emit: { toChannel() {}, toUser() {} }, notifier: null });
}

const get = (db, path, env, key = KEY) => request(makeApp(db, env)).get(path).set('x-chat-reader-key', key);

// --- the key ------------------------------------------------------------

test('no key is refused', async () => {
  const res = await request(makeApp(makeDb())).get('/api/chat/reader/channels');
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'bad_reader_key');
});

test('the posting bot key does not open the reader', async () => {
  const res = await get(makeDb(), '/api/chat/reader/channels', {}, BOT_KEY);
  assert.equal(res.status, 401);
});

test('the reader key does not open posting', async () => {
  const res = await request(makeApp(makeDb()))
    .post('/api/chat/bot/post')
    .set('x-chat-bot-key', KEY)
    .send({ channel: 'ESCALATION', text: 'hi' });
  assert.equal(res.status, 401);
});

test('with no key configured the route is closed', async () => {
  const res = await get(makeDb(), '/api/chat/reader/channels', { CHAT_READER_KEY: '' });
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'reader_not_configured');
});

test('with no channels configured the route is closed', async () => {
  const res = await get(makeDb(), '/api/chat/reader/channels', { CHAT_READER_CHANNELS: '' });
  assert.equal(res.status, 503);
});

test('there is no way to write through the reader', async () => {
  for (const method of ['post', 'patch', 'delete', 'put']) {
    const res = await request(makeApp(makeDb()))
      [method](`/api/chat/reader/messages/${MSG}/thread`)
      .set('x-chat-reader-key', KEY)
      .send({ text: 'x' });
    assert.notEqual(res.status, 200, method);
  }
});

// --- which channels -----------------------------------------------------

test('lists only the configured channels, and says which names matched nothing', async () => {
  const res = await get(makeDb(), '/api/chat/reader/channels');
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.channels.map((c) => c.name),
    ['Credit Report Lenders', 'ESCALATION'],
  );
  assert.equal(res.body.channels[0].messagesLast24h, 3);
  assert.deepEqual(res.body.missing, ['Does Not Exist']);
});

test('a channel not on the list is refused, even though it exists', async () => {
  const res = await get(makeDb(), '/api/chat/reader/messages?channel=HR%20PRIVATE');
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'not_allowed');
});

test('a channel name may be written any sensible way', async () => {
  for (const name of ['credit report lenders', 'CREDIT-REPORT-LENDERS', 'Credit_Report_Lenders']) {
    const db = makeDb();
    const res = await get(db, `/api/chat/reader/messages?channel=${encodeURIComponent(name)}`);
    assert.equal(res.status, 200, name);
    assert.deepEqual(db.calls.at(-1).params[0], ['c-crl']);
  }
});

test('with no channel, reads across every allowed channel and none other', async () => {
  const db = makeDb();
  const res = await get(db, '/api/chat/reader/messages?q=251607');
  assert.equal(res.status, 200);
  const last = db.calls.at(-1);
  assert.deepEqual(last.params[0], ['c-crl', 'c-esc']);
  assert.equal(last.params[1], '%251607%');
  assert.match(last.sql, /ILIKE/);
});

// --- what comes back ----------------------------------------------------

test('messages come back with channel, sender and text, newest first, with a cursor when more remain', async () => {
  const rows = [
    row('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'c-crl', 'one'),
    row('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'c-esc', 'two'),
  ];
  const res = await get(makeDb({ rows }), '/api/chat/reader/messages?limit=1');
  assert.equal(res.status, 200);
  assert.equal(res.body.messages.length, 1);
  assert.equal(res.body.messages[0].channel, 'Credit Report Lenders');
  assert.equal(res.body.messages[0].sender, 'Sarah B.');
  assert.equal(res.body.messages[0].text, 'one');
  assert.equal(res.body.nextBefore, '2026-12-14 01:26:00.123456+00|aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
});

test('the cursor and times are used, and a bad one is refused', async () => {
  const db = makeDb();
  const before = encodeURIComponent('2026-12-14 01:26:00.123456+00|aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  const ok = await get(db, `/api/chat/reader/messages?since=2026-12-13&before=${before}`);
  assert.equal(ok.status, 200);
  assert.match(db.calls.at(-1).sql, /created_at >= /);
  assert.match(db.calls.at(-1).sql, /\(x\.created_at, x\.id\) </);
  assert.equal((await get(makeDb(), '/api/chat/reader/messages?before=junk')).status, 400);
  assert.equal((await get(makeDb(), '/api/chat/reader/messages?since=yesterday-ish')).status, 400);
});

test('the limit is capped', async () => {
  const db = makeDb();
  await get(db, '/api/chat/reader/messages?limit=100000');
  assert.equal(db.calls.at(-1).params.at(-1), 201);
});

test('% and _ in the search are literal', async () => {
  const db = makeDb();
  await get(db, '/api/chat/reader/messages?q=' + encodeURIComponent('50%_off'));
  assert.equal(db.calls.at(-1).params[1], '%50\\%\\_off%');
});

// --- threads --------------------------------------------------------------

test('a thread in an allowed channel comes back with its replies', async () => {
  const res = await get(makeDb(), `/api/chat/reader/messages/${MSG}/thread`);
  assert.equal(res.status, 200);
  assert.equal(res.body.message.replies, 1);
  assert.equal(res.body.replies[0].text, 'Done by hand');
});

test('a thread outside the allowed channels is not found', async () => {
  const res = await get(makeDb(), `/api/chat/reader/messages/${SECRET_MSG}/thread`);
  assert.equal(res.status, 404);
});

// --- the ceiling ------------------------------------------------------------

test('a looping caller is slowed down', async () => {
  const app = makeApp(makeDb());
  let last;
  for (let i = 0; i < 121; i++)
    last = await request(app).get('/api/chat/reader/channels').set('x-chat-reader-key', KEY);
  assert.equal(last.status, 429);
});
