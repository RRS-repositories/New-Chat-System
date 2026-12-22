// Live call notes: anyone in the call switches them on; each person's own text comes in from their
// call device only; a summary is made at most once a minute on new speech; when the notes are switched
// off or the call ends, the notes are handed over exactly once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCallNotes, MAX_LINES_PER_CALL, MAX_LINE_CHARS } from '../src/services/calls/call.notes.js';

const tick = () => new Promise((r) => setImmediate(r));

function setup({
  paused = () => false,
  available = true,
  summary = async () => ({ summary: 'S', keyPoints: [], decisions: [], actions: [] }),
} = {}) {
  const sent = [];
  const finished = [];
  const timers = [];
  let clock = 1_000;
  const devices = new Map([
    [
      'k1',
      new Map([
        [1, 's1'],
        [2, 's2'],
      ]),
    ],
  ]);
  const summarised = [];
  const notes = createCallNotes({
    devices,
    toCall: (callId, event, payload) => sent.push({ to: `call:${callId}`, event, payload }),
    toSocket: (socketId, event, payload) => sent.push({ to: socketId, event, payload }),
    now: () => clock,
    arm: (fn, ms) => {
      const t = { fn, ms, live: true };
      timers.push(t);
      return t;
    },
    disarm: (t) => {
      if (t) t.live = false;
    },
    summariser: {
      available,
      summarise: async (lines, previous) => {
        summarised.push({ lines: lines.map((l) => l.text), previous });
        return summary(lines, previous);
      },
    },
    namesOf: async () =>
      new Map([
        [1, 'Meg Ryan'],
        [2, 'Ann Lee'],
      ]),
    onFinished: async (record) => finished.push(record),
    everyMs: 60_000,
    graceMs: 3000,
    isPaused: paused,
  });
  const runTimer = async () => {
    const live = timers.filter((t) => t.live);
    for (const t of live) {
      t.live = false;
      await t.fn();
    }
    await tick();
  };
  return { notes, sent, finished, summarised, timers, runTimer, advance: (ms) => (clock += ms) };
}

const events = (sent, name) => sent.filter((s) => s.event === name);

test('anyone in the call can switch notes on; everyone in the call is told', async () => {
  const { notes, sent } = setup();
  assert.equal(await notes.set({ callId: 'k1', userId: 2, socketId: 's2', on: true }), true);
  const [state] = events(sent, 'call_notes_state');
  assert.equal(state.to, 'call:k1');
  assert.deepEqual(
    { on: state.payload.on, by: state.payload.by, by_name: state.payload.by_name, available: state.payload.available },
    { on: true, by: 2, by_name: 'Ann Lee', available: true },
  );
  // Switching on again changes nothing and tells nobody.
  assert.equal(await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true }), true);
  assert.equal(events(sent, 'call_notes_state').length, 1);
});

test('a request from another socket or another call is dropped', async () => {
  const { notes, sent } = setup();
  assert.equal(await notes.set({ callId: 'k1', userId: 2, socketId: 's9', on: true }), false);
  assert.equal(await notes.set({ callId: 'k2', userId: 2, socketId: 's2', on: true }), false);
  await notes.set({ callId: 'k1', userId: 2, socketId: 's2', on: true });
  assert.equal(await notes.addLines({ callId: 'k1', userId: 1, socketId: 's2', lines: [{ text: 'hi' }] }), false);
  assert.equal(events(sent, 'call_notes_line').length, 0);
});

test('lines while notes are off are dropped', async () => {
  const { notes, sent } = setup();
  assert.equal(await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'hello' }] }), false);
  assert.equal(sent.length, 0);
});

test('each line is told to the call with the speaker name', async () => {
  const { notes, sent } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  assert.equal(
    await notes.addLines({
      callId: 'k1',
      userId: 2,
      socketId: 's2',
      lines: [{ text: '  send the pack  ' }, { text: '   ' }],
    }),
    true,
  );
  const lines = events(sent, 'call_notes_line');
  assert.equal(lines.length, 1);
  assert.deepEqual(
    { user_id: lines[0].payload.user_id, user_name: lines[0].payload.user_name, text: lines[0].payload.text },
    { user_id: 2, user_name: 'Ann Lee', text: 'send the pack' },
  );
});

test('caps: 10 lines per message, 500 characters a line, a limit per call', async () => {
  const { notes, sent } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  const twelve = Array.from({ length: 12 }, (_, i) => ({ text: `l${i}` }));
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: twelve });
  assert.equal(events(sent, 'call_notes_line').length, 10);
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'x'.repeat(900) }] });
  assert.equal(events(sent, 'call_notes_line').at(-1).payload.text.length, MAX_LINE_CHARS);
  // Fill the call up: the rest is dropped, and the call is told once.
  for (let i = 0; i < MAX_LINES_PER_CALL / 10; i++)
    await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: twelve });
  assert.equal(events(sent, 'call_notes_line').length, MAX_LINES_PER_CALL);
  assert.equal(events(sent, 'call_notes_state').filter((s) => s.payload.full).length, 1);
  assert.equal(await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: twelve }), false);
});

test('not a list of lines: dropped', async () => {
  const { notes } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  for (const lines of [null, 'text', 5, [{ text: 7 }], [null]])
    assert.equal(await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines }), false);
});

test('a summary is made once a minute, only on new speech, and told to the call', async () => {
  const { notes, sent, summarised, timers, runTimer } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  assert.equal(timers.filter((t) => t.live).length, 1);
  assert.equal(timers[0].ms, 60_000);
  await runTimer(); // nothing said yet: no summary
  assert.equal(summarised.length, 0);
  await notes.addLines({ callId: 'k1', userId: 2, socketId: 's2', lines: [{ text: 'send the pack' }] });
  await runTimer();
  assert.equal(summarised.length, 1);
  assert.deepEqual(summarised[0].lines, ['send the pack']);
  const [update] = events(sent, 'call_notes_update');
  assert.equal(update.to, 'call:k1');
  assert.equal(update.payload.notes.summary, 'S');
  await runTimer(); // nothing new: no second summary
  assert.equal(summarised.length, 1);
  // The next summary is given the notes made before.
  await notes.addLines({ callId: 'k1', userId: 2, socketId: 's2', lines: [{ text: 'by Friday' }] });
  await runTimer();
  assert.equal(summarised[1].previous.summary, 'S');
});

test('a failed summary keeps the last good notes', async () => {
  let fail = false;
  const { notes, sent, runTimer } = setup({
    summary: async () => (fail ? null : { summary: 'good', keyPoints: [], decisions: [], actions: [] }),
  });
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'a' }] });
  await runTimer();
  fail = true;
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'b' }] });
  await runTimer();
  assert.equal(events(sent, 'call_notes_update').length, 1);
  await notes.sync({ callId: 'k1', userId: 2, socketId: 's2' });
  assert.equal(events(sent, 'call_notes_state').at(-1).payload.notes.summary, 'good');
});

test('sync sends the state, notes and the latest lines to the asking device only', async () => {
  const { notes, sent } = setup();
  assert.equal(await notes.sync({ callId: 'k1', userId: 2, socketId: 's2' }), true);
  assert.deepEqual(
    { to: sent[0].to, on: sent[0].payload.on, available: sent[0].payload.available },
    { to: 's2', on: false, available: true },
  );
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  for (let i = 0; i < 7; i++)
    await notes.addLines({
      callId: 'k1',
      userId: 1,
      socketId: 's1',
      lines: Array.from({ length: 10 }, () => ({ text: `t${i}` })),
    });
  await notes.sync({ callId: 'k1', userId: 2, socketId: 's2' });
  const last = sent.at(-1);
  assert.equal(last.to, 's2');
  assert.equal(last.payload.on, true);
  assert.equal(last.payload.lines.length, 50);
  assert.equal(await notes.sync({ callId: 'k1', userId: 2, socketId: 's1' }), false);
});

test('switching off hands the notes over once, with a final summary', async () => {
  const { notes, sent, finished, summarised, timers, runTimer } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 2, socketId: 's2', lines: [{ text: 'send the pack' }] });
  assert.equal(await notes.set({ callId: 'k1', userId: 2, socketId: 's2', on: false }), true);
  assert.equal(events(sent, 'call_notes_state').at(-1).payload.on, false);
  assert.equal(finished.length, 0, 'waits for lines still on their way');
  await runTimer();
  assert.equal(summarised.length, 1);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].callId, 'k1');
  assert.equal(finished[0].byUserId, 1);
  assert.equal(finished[0].lines[0].name, 'Ann Lee');
  assert.equal(finished[0].notes.summary, 'S');
  assert.equal(timers.filter((t) => t.live).length, 0);
  // Off again, or the call ending now: nothing more is handed over.
  await notes.set({ callId: 'k1', userId: 2, socketId: 's2', on: false });
  await notes.finish('k1');
  assert.equal(finished.length, 1);
});

test('notes switched on with nothing said: nothing is handed over', async () => {
  const { notes, finished } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.finish('k1');
  assert.equal(finished.length, 0);
});

test('the call ending during a summary hands the notes over once', async () => {
  let release;
  const slow = new Promise((r) => (release = r));
  let calls = 0;
  const { notes, finished, runTimer } = setup({
    summary: async () => {
      calls++;
      if (calls === 1) await slow;
      return { summary: `S${calls}`, keyPoints: [], decisions: [], actions: [] };
    },
  });
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'a' }] });
  const running = runTimer();
  const ending = notes.finish('k1');
  const endingAgain = notes.finish('k1');
  release();
  await Promise.all([running, ending, endingAgain]);
  assert.equal(finished.length, 1);
});

test('the final hand-over carries null notes when the summary fails', async () => {
  const { notes, finished } = setup({ summary: async () => null });
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'a' }] });
  await notes.finish('k1');
  assert.equal(finished.length, 1);
  assert.equal(finished[0].notes, null);
  assert.equal(finished[0].lines.length, 1);
});

test('no model available: switching on is refused and sync says so', async () => {
  const { notes, sent } = setup({ available: false });
  assert.equal(await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true }), false);
  await notes.sync({ callId: 'k1', userId: 1, socketId: 's1' });
  assert.equal(sent.at(-1).payload.available, false);
});

test('a failing hand-over is logged and never thrown', async () => {
  const { notes } = setup();
  const n = createCallNotes({
    devices: new Map([['k1', new Map([[1, 's1']])]]),
    toCall: () => {},
    toSocket: () => {},
    now: () => 0,
    arm: () => null,
    disarm: () => {},
    summariser: { available: true, summarise: async () => null },
    namesOf: async () => new Map(),
    onFinished: async () => {
      throw new Error('db down');
    },
    log: () => {},
  });
  void notes;
  await n.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await n.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'a' }] });
  await assert.doesNotReject(n.finish('k1'));
});

test('lines still on their way after the notes stop are kept, then the notes are handed over', async () => {
  const { notes, finished, runTimer } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'first' }] });
  notes.close('k1'); // e.g. the call ended
  assert.equal(
    await notes.addLines({ callId: 'k1', userId: 2, socketId: 's2', lines: [{ text: 'last words' }] }),
    true,
  );
  assert.equal(await notes.addLines({ callId: 'k1', userId: 2, socketId: 's9', lines: [{ text: 'x' }] }), false);
  await runTimer();
  assert.equal(finished.length, 1);
  assert.deepEqual(
    finished[0].lines.map((l) => l.text),
    ['first', 'last words'],
  );
});

test('switched on again while the last notes were closing: those are handed over, a new set starts', async () => {
  const { notes, finished, sent } = setup();
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  await notes.addLines({ callId: 'k1', userId: 1, socketId: 's1', lines: [{ text: 'a' }] });
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: false });
  assert.equal(await notes.set({ callId: 'k1', userId: 2, socketId: 's2', on: true }), true);
  assert.equal(finished.length, 1);
  assert.equal(events(sent, 'call_notes_state').at(-1).payload.on, true);
});

test('while breakout groups are open nothing is written down, and notes cannot be switched on', async () => {
  let groupsOpen = false;
  const { notes, sent } = setup({ paused: () => groupsOpen });
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true });
  groupsOpen = true;
  assert.equal(
    await notes.addLines({ callId: 'k1', userId: 2, socketId: 's2', lines: [{ text: 'group talk' }] }),
    false,
  );
  assert.equal(events(sent, 'call_notes_line').length, 0);
  await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: false });
  assert.equal(await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true }), false);
  groupsOpen = false;
  assert.equal(await notes.set({ callId: 'k1', userId: 1, socketId: 's1', on: true }), true);
});
