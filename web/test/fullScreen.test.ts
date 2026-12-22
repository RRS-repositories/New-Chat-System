import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFullScreen, toggleFullScreen } from '../src/utils/fullScreen.ts';

function fakes() {
  const seen: string[] = [];
  const doc = {
    fullscreenElement: null as unknown,
    exitFullscreen: async () => {
      seen.push('exit');
      doc.fullscreenElement = null;
    },
  };
  const callScreen = {
    requestFullscreen: async () => {
      seen.push('call screen');
      doc.fullscreenElement = callScreen;
    },
  };
  return { doc, callScreen, seen };
}

test('full screen targets the call screen, not the video', async () => {
  const { doc, callScreen, seen } = fakes();
  toggleFullScreen(callScreen, doc);
  await Promise.resolve();
  assert.deepEqual(seen, ['call screen']);
  assert.equal(isFullScreen(callScreen, doc), true);
});

test('pressed again (or anything else is full screen): leaves full screen', async () => {
  const { doc, callScreen, seen } = fakes();
  doc.fullscreenElement = {}; // e.g. the video was made full screen some other way
  toggleFullScreen(callScreen, doc);
  await Promise.resolve();
  assert.deepEqual(seen, ['exit']);
  assert.equal(isFullScreen(callScreen, doc), false);
});

test('a refused request is swallowed; no call screen: nothing happens', async () => {
  const doc = { fullscreenElement: null };
  assert.doesNotThrow(() => toggleFullScreen({ requestFullscreen: () => Promise.reject(new Error('no')) }, doc));
  assert.doesNotThrow(() => toggleFullScreen(null, doc));
  assert.equal(isFullScreen(null, doc), false);
});
