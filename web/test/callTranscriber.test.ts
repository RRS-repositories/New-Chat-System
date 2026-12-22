// Live call notes in the browser: this person's own speech, only while notes are on and they are
// unmuted; settled sentences sent in small batches; guesses never sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CallTranscriber } from '../src/services/callTranscriber.ts';
import { Dictation, type Recognition } from '../src/services/dictation.ts';

class FakeRecognition implements Recognition {
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onresult: ((e: { resultIndex?: number; results: ArrayLike<any> }) => void) | null = null;
  onerror: ((e: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  running = false;
  start() {
    this.running = true;
    this.onstart?.();
  }
  stop() {
    this.running = false;
    this.onend?.();
  }
  abort() {}
  say(...parts: Array<[string, boolean]>) {
    this.onresult?.({
      resultIndex: 0,
      results: parts.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })),
    });
  }
}

function harness() {
  const made: FakeRecognition[] = [];
  const sent: Array<Array<{ text: string; at: number }>> = [];
  const problems: string[] = [];
  const pending: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  let t = 100;
  const tr = new CallTranscriber((lines) => sent.push(lines), {
    make: () => {
      const r = new FakeRecognition();
      made.push(r);
      return r;
    },
    now: () => t,
    timers: {
      setTimeout: (fn: () => void, ms: number) => {
        const h = { fn, ms, live: true };
        pending.push(h);
        return h;
      },
      clearTimeout: (h: any) => {
        if (h) h.live = false;
      },
    },
    onProblem: (m) => problems.push(m),
  });
  const flush = () => {
    for (const h of pending.splice(0)) if (h.live) h.fn();
  };
  return { tr, made, sent, problems, flush, pending, advance: (ms: number) => (t += ms) };
}

test('transcriberRunsOnlyWhenUnmuted: active starts listening, inactive stops it and sends nothing more', () => {
  const h = harness();
  h.tr.setActive(true);
  assert.equal(h.made.length, 1);
  assert.equal(h.made[0].running, true);
  assert.equal(h.made[0].lang, 'en-GB');
  h.tr.setActive(false); // muted
  assert.equal(h.made[0].running, false);
  h.made[0].say(['words while muted', true]); // a late result from the old session
  h.flush();
  assert.deepEqual(h.sent, []);
  h.tr.setActive(true); // unmuted again: a fresh session
  assert.equal(h.made.length, 2);
});

test('settled sentences are sent every 2 seconds, at most 10 at a time; guesses never', () => {
  const h = harness();
  h.tr.setActive(true);
  h.made[0].say(['hello team', true], ['and the', false]);
  assert.equal(h.pending.at(-1)!.ms, 2000);
  h.flush();
  assert.deepEqual(h.sent, [[{ text: 'hello team', at: 100 }]]);
  for (let i = 0; i < 12; i++) h.made[0].say([`s${i}`, true]);
  h.flush();
  assert.equal(h.sent[1].length, 10);
  h.flush();
  assert.equal(h.sent[2].length, 2);
});

test('blank sentences are dropped', () => {
  const h = harness();
  h.tr.setActive(true);
  h.made[0].say(['   ', true]);
  h.flush();
  assert.deepEqual(h.sent, []);
});

test('what was said just before muting is still sent', () => {
  const h = harness();
  h.tr.setActive(true);
  h.made[0].say(['last words', true]);
  h.tr.setActive(false);
  assert.deepEqual(h.sent, [[{ text: 'last words', at: 100 }]]);
});

test('setActive with the same value does nothing', () => {
  const h = harness();
  h.tr.setActive(true);
  h.tr.setActive(true);
  assert.equal(h.made.length, 1);
});

test('a browser problem is reported and listening is tried again a little later while still active', () => {
  const h = harness();
  h.tr.setActive(true);
  h.made[0].onerror?.({ error: 'network' });
  h.made[0].stop();
  assert.equal(h.problems.length, 1);
  h.flush(); // the retry
  assert.equal(h.made.length, 2);
  h.tr.setActive(false);
  h.made[1].onerror?.({ error: 'network' });
  h.flush();
  assert.equal(h.made.length, 2, 'no retry once inactive');
});

test('microphone refused: reported, not retried', () => {
  const h = harness();
  h.tr.setActive(true);
  h.made[0].onerror?.({ error: 'not-allowed' });
  h.made[0].stop();
  h.flush();
  assert.equal(h.made.length, 1);
  assert.match(h.problems[0], /Microphone/);
});

test('unsupported browser: supported is false and nothing throws', () => {
  const tr = new CallTranscriber(() => {}, { make: null });
  assert.equal(tr.supported, false);
  assert.doesNotThrow(() => tr.setActive(true));
  tr.dispose();
});

test('voice typing in the message box comes first: notes listening steps aside, then carries on', () => {
  const h = harness();
  h.tr.setActive(true);
  assert.equal(h.made[0].running, true);
  // The composer starts voice typing (a foreground Dictation).
  const composerRecs: FakeRecognition[] = [];
  const composer = new Dictation(
    { onText: () => {}, onListening: () => {}, onProblem: () => {} },
    {
      make: () => {
        const r = new FakeRecognition();
        composerRecs.push(r);
        return r;
      },
    },
  );
  composer.start();
  assert.equal(h.made[0].running, false, 'notes listening stopped for voice typing');
  composer.stop();
  assert.equal(h.made.length, 2, 'notes listening started again');
  assert.equal(h.made[1].running, true);
  h.tr.dispose();
});
