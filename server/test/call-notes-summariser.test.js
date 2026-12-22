import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSummariser } from '../src/services/calls/notes.summariser.js';

const LINES = [
  { name: 'Brad', text: 'Priya can you send the Vanquis pack by Friday' },
  { name: 'Priya', text: 'yes will do' },
];

function fakeFetch(reply, { status = 200 } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (reply instanceof Error) throw reply;
    return {
      ok: status < 400,
      status,
      json: async () => (typeof reply === 'string' ? { message: { content: reply } } : reply),
    };
  };
  fn.calls = calls;
  return fn;
}

test('available false without key', async () => {
  const s = createSummariser({ url: 'https://ollama.com', key: '', model: 'gemma4:31b', fetchImpl: fakeFetch('{}') });
  assert.equal(s.available, false);
  assert.equal(await s.summarise(LINES), null);
});

test('posts model, json format and bearer key', async () => {
  const fetchImpl = fakeFetch(JSON.stringify({ summary: 'ok', keyPoints: [], decisions: [], actions: [] }));
  const s = createSummariser({ url: 'https://ollama.com/', key: 'k1', model: 'gemma4:31b', fetchImpl });
  assert.equal(s.available, true);
  await s.summarise(LINES);
  const [call] = fetchImpl.calls;
  assert.equal(call.url, 'https://ollama.com/api/chat');
  assert.equal(call.init.headers.Authorization, 'Bearer k1');
  assert.equal(call.body.model, 'gemma4:31b');
  assert.equal(call.body.format, 'json');
  assert.equal(call.body.stream, false);
  assert.match(call.body.messages.at(-1).content, /Brad: Priya can you send the Vanquis pack by Friday/);
});

test('previous notes are given as context', async () => {
  const fetchImpl = fakeFetch(JSON.stringify({ summary: 'ok' }));
  const s = createSummariser({ url: 'u', key: 'k', model: 'm', fetchImpl });
  await s.summarise(LINES, { summary: 'Earlier we agreed X', keyPoints: [], decisions: [], actions: [] });
  assert.match(fetchImpl.calls[0].body.messages.at(-1).content, /Earlier we agreed X/);
});

test('a very long transcript keeps the newest lines', async () => {
  const fetchImpl = fakeFetch(JSON.stringify({ summary: 'ok' }));
  const s = createSummariser({ url: 'u', key: 'k', model: 'm', fetchImpl });
  const many = Array.from({ length: 400 }, (_, i) => ({ name: 'A', text: `line ${i} `.padEnd(400, 'x') }));
  await s.summarise(many);
  const sent = fetchImpl.calls[0].body.messages.at(-1).content;
  assert.ok(sent.length < 70_000);
  assert.match(sent, /line 399 /);
  assert.doesNotMatch(sent, /line 0 /);
});

test('normalises the reply', async () => {
  const actions = Array.from({ length: 25 }, (_, i) => ({ task: ` task ${i} `, owner: i === 0 ? '' : 'Priya' }));
  const s = createSummariser({
    url: 'u',
    key: 'k',
    model: 'm',
    fetchImpl: fakeFetch(JSON.stringify({ summary: '  S  ', keyPoints: ['a', 5, ''], actions, extra: 1 })),
  });
  const notes = await s.summarise(LINES);
  assert.deepEqual(Object.keys(notes).sort(), ['actions', 'decisions', 'keyPoints', 'summary']);
  assert.equal(notes.summary, 'S');
  assert.deepEqual(notes.keyPoints, ['a', '5']);
  assert.deepEqual(notes.decisions, []);
  assert.equal(notes.actions.length, 20);
  assert.deepEqual(notes.actions[0], { owner: 'Unassigned', task: 'task 0' });
});

test('summarise returns null on a bad reply', async () => {
  for (const fetchImpl of [
    fakeFetch('not json at all'),
    fakeFetch({ error: 'boom' }, { status: 500 }),
    fakeFetch(new Error('network down')),
    fakeFetch(JSON.stringify(['an array'])),
  ]) {
    const s = createSummariser({ url: 'u', key: 'k', model: 'm', fetchImpl });
    assert.equal(await s.summarise(LINES), null);
  }
});

test('summarise returns null after the time limit', async () => {
  const fetchImpl = (_url, init) =>
    new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const s = createSummariser({ url: 'u', key: 'k', model: 'm', fetchImpl, timeoutMs: 20 });
  assert.equal(await s.summarise(LINES), null);
});

test('no lines: nothing is asked', async () => {
  const fetchImpl = fakeFetch('{}');
  const s = createSummariser({ url: 'u', key: 'k', model: 'm', fetchImpl });
  assert.equal(await s.summarise([]), null);
  assert.equal(fetchImpl.calls.length, 0);
});
