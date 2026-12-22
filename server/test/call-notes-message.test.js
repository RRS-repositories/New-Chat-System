import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatNotesMessage, transcriptText, transcriptFileName } from '../src/services/calls/notes.message.js';

// 22 Dec 2026 14:05 in London (winter: UTC).
const AT = new Date(Date.UTC(2026, 11, 22, 14, 5, 9));

test('the notes message: heading, then only the sections that have something', () => {
  const text = formatNotesMessage({
    notes: {
      summary: 'We went through the Vanquis backlog.',
      keyPoints: ['40 packs waiting'],
      decisions: [],
      actions: [{ owner: 'Priya', task: 'Send the Vanquis pack by Friday' }],
    },
    names: ['Brad Forbes', 'Priya S'],
    startedAt: AT,
  });
  assert.equal(
    text,
    [
      '**Call notes** — 22 Dec 2026 14:05 — Brad Forbes, Priya S',
      '',
      '**Summary**',
      'We went through the Vanquis backlog.',
      '',
      '**Action items**',
      '- **Priya:** Send the Vanquis pack by Friday',
      '',
      '**Key points**',
      '- 40 packs waiting',
      '',
      'The full transcript is attached.',
    ].join('\n'),
  );
});

test('no notes: says so, and points at the transcript', () => {
  const text = formatNotesMessage({ notes: null, names: ['A'], startedAt: AT });
  assert.match(
    text,
    /^\*\*Call notes\*\* — 22 Dec 2026 14:05 — A\n\nSummary not available — the transcript is attached\.$/,
  );
});

test('transcript text: one line per sentence with its London time', () => {
  assert.equal(
    transcriptText([
      { name: 'Brad', text: 'hello', at: AT.getTime() },
      { name: 'Priya', text: 'hi', at: AT.getTime() + 61_000 },
    ]),
    '[14:05:09] Brad: hello\n[14:06:10] Priya: hi\n',
  );
});

test('transcript file name', () => {
  assert.equal(transcriptFileName(AT), 'Call transcript 2026-12-22 14.05.txt');
});
