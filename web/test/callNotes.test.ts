import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialNotes, KEPT_LINES, notesReducer, type NotesState } from '../src/utils/callNotes.ts';

const inCall = (): NotesState => notesReducer(initialNotes, { type: 'reset', callId: 'k1' });
const NOTES = { summary: 'S', keyPoints: [], decisions: [], actions: [{ owner: 'Ann', task: 'Send it' }] };
const line = (text: string, call_id = 'k1') => ({
  type: 'line' as const,
  payload: { call_id, user_id: 2, user_name: 'Ann', text, at: 5 },
});

test('ignores events for another call, or before a call', () => {
  const s = inCall();
  assert.equal(notesReducer(s, line('x', 'k2')), s);
  assert.equal(notesReducer(initialNotes, line('x')), initialNotes);
});

test('state on: who switched it on, and whether notes can be taken', () => {
  const s = notesReducer(inCall(), {
    type: 'state',
    payload: { call_id: 'k1', on: true, by: 2, by_name: 'Ann Lee', available: true },
  });
  assert.deepEqual([s.on, s.by, s.byName, s.available], [true, 2, 'Ann Lee', true]);
});

test('a sync carries the notes and the latest lines', () => {
  const s = notesReducer(inCall(), {
    type: 'state',
    payload: {
      call_id: 'k1',
      on: true,
      by: 1,
      available: true,
      notes: NOTES,
      lines: [{ call_id: 'k1', user_id: 1, user_name: 'Meg', text: 'hi', at: 3 }],
    },
  });
  assert.deepEqual(s.notes, NOTES);
  assert.deepEqual(s.lines, [{ userId: 1, name: 'Meg', text: 'hi', at: 3 }]);
});

test('keeps only the latest lines', () => {
  let s = inCall();
  for (let i = 0; i < KEPT_LINES + 5; i++) s = notesReducer(s, line(`t${i}`));
  assert.equal(s.lines.length, KEPT_LINES);
  assert.equal(s.lines[0].text, 't5');
});

test('update replaces the notes; an empty update is ignored', () => {
  let s = notesReducer(inCall(), { type: 'update', payload: { call_id: 'k1', notes: NOTES } });
  assert.deepEqual(s.notes, NOTES);
  s = notesReducer(s, { type: 'update', payload: { call_id: 'k1', notes: null } });
  assert.deepEqual(s.notes, NOTES);
});

test('switched off: the notes stay on screen; switched on again: a fresh set', () => {
  let s = notesReducer(inCall(), { type: 'state', payload: { call_id: 'k1', on: true, available: true } });
  s = notesReducer(s, line('a'));
  s = notesReducer(s, { type: 'update', payload: { call_id: 'k1', notes: NOTES } });
  s = notesReducer(s, { type: 'state', payload: { call_id: 'k1', on: false, available: true } });
  assert.equal(s.on, false);
  assert.deepEqual(s.notes, NOTES);
  assert.equal(s.lines.length, 1);
  s = notesReducer(s, { type: 'state', payload: { call_id: 'k1', on: true, available: true } });
  assert.equal(s.notes, null);
  assert.deepEqual(s.lines, []);
});

test('reset for a new call clears everything', () => {
  let s = notesReducer(inCall(), line('a'));
  s = notesReducer(s, { type: 'reset', callId: 'k2' });
  assert.deepEqual(s, { ...initialNotes, callId: 'k2' });
});
