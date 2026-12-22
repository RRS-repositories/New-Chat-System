// Live notes through the real call service and socket relay: on, two people speak, the call ends,
// and the conversation gets one notes message with the transcript attached.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { attachCallSignalling } from '../src/sockets/calls.socket.js';
import { createApp } from '../src/app.js';
import { createCallService } from '../src/services/calls/call.service.js';
import { createChannel } from '../src/models/channels.model.js';
import { createTestDb } from './pg-helper.js';
import { secret, aud } from './route-helper.js';

const { db, close } = await createTestDb();
const uploadsDir = mkdtempSync(path.join(tmpdir(), 'chat-notes-'));
const events = [];
const sockets = new Map([1, 2].map((u) => [`s${u}`, u]));
const emit = {
  toChannel: (id, ev, p) => events.push({ to: 'channel', id, ev, p }),
  toUser: (id, ev, p) => events.push({ to: 'user', id, ev, p }),
  toSocket: (id, ev, p) => events.push({ to: 'socket', id, ev, p }),
  toAll() {},
  userOfSocket: (s) => sockets.get(s) ?? null,
  joinRoom() {},
  leaveRoom() {},
};
const asked = [];
const summariser = {
  available: true,
  summarise: async (lines) => {
    asked.push(lines.length);
    return {
      summary: 'Vanquis packs discussed.',
      keyPoints: [],
      decisions: [],
      actions: [{ owner: 'Ann', task: 'Send the pack by Friday' }],
    };
  },
};
const config = {
  sessionSecret: secret,
  sessionAud: aud,
  corsOrigins: [],
  requireBeta: false,
  uploadsDir,
  notes: { graceMs: 20 },
};
const calls = createCallService({ db, emit, notifier: {}, config, summariser });
const app = createApp({ config, db, emit, calls });
after(() => {
  calls.close();
  rmSync(uploadsDir, { recursive: true, force: true });
  return close();
});
const auth = (id) => `Bearer ${jwt.sign({ sub: id, aud }, secret, { expiresIn: '1h' })}`;
const post = (p, id, body = {}) => request(app).post(`/api/chat${p}`).set('Authorization', auth(id)).send(body);

/** A stand-in for one person's live connection, wired the way the real socket is. */
function connect(userId) {
  const socket = new EventEmitter();
  socket.id = `s${userId}`;
  attachCallSignalling({ socket, user: { id: userId }, calls });
  return socket;
}
const settle = () => new Promise((r) => setTimeout(r, 30));
/** Waits for the notes to be posted (a final summary, a file and a few database writes). */
async function waitFor(find, ms = 5000) {
  const started = Date.now();
  for (;;) {
    const found = find();
    if (found.length || Date.now() - started > ms) return found;
    await new Promise((r) => setTimeout(r, 25));
  }
}

test('notes on in a real call: lines go round, and the end of the call posts the notes once', async () => {
  const channel = await createChannel(db, {
    name: 'notes-1',
    displayName: 'Notes 1',
    type: 'private',
    createdBy: 1,
    memberIds: [2],
  });
  const callId = (await post(`/channels/${channel.id}/calls`, 1, { socketId: 's1' })).body.call.id;
  assert.equal((await post(`/calls/${callId}/join`, 2, { socketId: 's2' })).status, 200);
  const meg = connect(1);
  const ann = connect(2);

  // Joining (or re-joining after a reconnect) tells that device where the notes are.
  const joinSync = events.find((e) => e.ev === 'call_notes_state' && e.to === 'socket' && e.id === 's2');
  assert.equal(joinSync?.p.on, false);

  ann.emit('call_notes', { call_id: callId, on: true });
  await settle();
  const state = events.find((e) => e.ev === 'call_notes_state' && e.p.on);
  assert.equal(state.p.on, true);
  assert.equal(state.p.by, 2);

  meg.emit('call_notes_lines', { call_id: callId, lines: [{ text: 'Ann can you send the Vanquis pack' }] });
  ann.emit('call_notes_lines', { call_id: callId, lines: [{ text: 'yes by Friday' }] });
  // A line sent for Meg from Ann's connection is not Meg's: dropped.
  ann.emit('call_notes_lines', { call_id: 'not-a-call', lines: [{ text: 'x' }] });
  await settle();
  const lines = events
    .filter((e) => e.ev === 'call_notes_line' && e.id === 's1')
    .map((e) => `${e.p.user_id}:${e.p.text}`);
  assert.deepEqual(lines, ['1:Ann can you send the Vanquis pack', '2:yes by Friday']);

  // A late joiner's catch-up goes to their device only.
  meg.emit('call_notes_sync', { call_id: callId });
  await settle();
  const sync = events.findLast((e) => e.ev === 'call_notes_state');
  assert.equal(sync.to, 'socket');
  assert.equal(sync.id, 's1');
  assert.equal(sync.p.lines.length, 2);

  const mark = events.length;
  assert.equal((await post(`/calls/${callId}/leave`, 1)).status, 200);
  assert.equal((await post(`/calls/${callId}/leave`, 2)).status, 200);
  const notesMessages = () => events.slice(mark).filter((e) => e.ev === 'new_message' && e.p.message.type === 'file');
  await waitFor(notesMessages);
  await settle();
  const posted = notesMessages();
  assert.equal(posted.length, 1, 'one notes message');
  const message = posted[0].p.message;
  assert.equal(message.userId, 2);
  assert.match(message.content, /^\*\*Call notes\*\* — /);
  assert.match(message.content, /- \*\*Ann:\*\* Send the pack by Friday/);
  assert.equal(message.files.length, 1);
  assert.match(message.files[0].filename, /^Call transcript \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.txt$/);
  const { rows } = await db.query('SELECT file_path FROM chat.files WHERE message_id = $1', [message.id]);
  const transcript = readFileSync(path.join(uploadsDir, rows[0].file_path), 'utf8');
  assert.match(transcript, /\] .+: Ann can you send the Vanquis pack\n/);
  assert.match(transcript, /\] .+: yes by Friday\n/);
  assert.equal(asked.length, 1, 'one final summary');
});

test('a call without notes posts no notes message', async () => {
  const channel = await createChannel(db, {
    name: 'notes-2',
    displayName: 'Notes 2',
    type: 'private',
    createdBy: 1,
    memberIds: [2],
  });
  const callId = (await post(`/channels/${channel.id}/calls`, 1, { socketId: 's1' })).body.call.id;
  await post(`/calls/${callId}/join`, 2, { socketId: 's2' });
  const mark = events.length;
  await post(`/calls/${callId}/leave`, 1);
  await post(`/calls/${callId}/leave`, 2);
  await settle();
  assert.equal(events.slice(mark).filter((e) => e.ev === 'new_message' && e.p.message.type === 'file').length, 0);
});
