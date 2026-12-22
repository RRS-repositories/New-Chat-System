// Real-browser check of live call notes and full-screen share against the local harness, with a
// stand-in for the browser's speech recognition (headless browsers have no speech service):
//   OLLAMA_API_KEY=… NOTES_EVERY_MS=5000 node server/dev/local.mjs
//   node server/dev/e2e/browser-notes.cjs
// Two people in a real call: notes on for both, each one's words in both transcripts, nothing written
// while muted, a summary from the model, full screen keeps Mute and the people, and the notes are
// posted into the conversation with the transcript when the call ends.
const { chromium } = require('playwright-core');

const BASE = process.env.BASE || 'http://localhost:5021';
const results = [];
const errors = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', `${name} — ${String(e.message).split('\n')[0]}`]);
  }
};
const tid = (id) => `[data-testid="${id}"]`;

/** A SpeechRecognition stand-in: window.__say(text) delivers a settled sentence while it is listening. */
const FAKE_SPEECH = () => {
  window.__listening = 0;
  class FakeRecognition {
    start() {
      window.__listening++;
      window.__rec = this;
      setTimeout(() => this.onstart?.(), 0);
    }
    stop() {
      if (window.__rec === this) {
        window.__rec = null;
        window.__listening--;
      }
      setTimeout(() => this.onend?.(), 0);
    }
    abort() {
      this.stop();
    }
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  window.__say = (text) => {
    const rec = window.__rec;
    if (!rec) return false;
    rec.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    return true;
  };
};

async function person(browser, email, label) {
  const ctx = await browser.newContext({ permissions: ['microphone', 'notifications'], viewport: { width: 1280, height: 760 } });
  await ctx.addInitScript(FAKE_SPEECH);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|Permissions policy violation: camera/.test(m.text()))
      errors.push(`${label} console: ${m.text().slice(0, 200)}`);
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', 'local');
  await page.click('button[type=submit]');
  await page.waitForSelector('.sidebar-user', { timeout: 20000 });
  await page.locator('.chan-row', { hasText: 'General' }).first().click();
  await page.waitForSelector('.panel > .input-bar textarea');
  return { ctx, page, label };
}
const lineIn = (page, text) => page.locator(`${tid('call-notes-lines')} .nt-line`, { hasText: text });

(async () => {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: !process.env.HEADED,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-select-desktop-capture-source=Entire screen',
    ],
  });
  const meg = await person(browser, 'm@x', 'Meg');
  const ann = await person(browser, 'a@x', 'Ann');

  await step('in a call, Take notes is offered; switching it on tells both people', async () => {
    await meg.page.click(tid('call-start'));
    await ann.page.waitForSelector(tid('incoming-call'), { timeout: 15000 });
    await ann.page.click(tid('incoming-accept'));
    for (const p of [meg, ann]) await p.page.waitForSelector(`${tid('call-participant')} >> nth=1`, { timeout: 15000 });
    await meg.page.click(tid('call-notes'));
    for (const p of [meg, ann]) await p.page.waitForSelector(tid('call-notes-pill'), { timeout: 8000 });
    await ann.page.getByText('switched on by Meg', { exact: false }).first().waitFor({ timeout: 8000 });
    await meg.page.waitForSelector(tid('call-notes-panel')); // opened for the person who switched it on
    if ((await meg.page.locator(tid('call-notes')).getAttribute('aria-label')) !== 'Stop notes')
      throw new Error('the button does not offer to stop the notes');
  });

  await step('each person’s own words appear in both transcripts with their name', async () => {
    await ann.page.click(tid('call-notes-pill'));
    await ann.page.waitForSelector(tid('call-notes-panel'));
    await meg.page.waitForFunction(() => window.__listening === 1, null, { timeout: 8000 });
    await ann.page.waitForFunction(() => window.__listening === 1, null, { timeout: 8000 });
    await meg.page.evaluate(() => window.__say('Ann can you send the Vanquis pack to the client by Friday'));
    await ann.page.evaluate(() => window.__say('Yes I will send the Vanquis pack by Friday afternoon'));
    for (const p of [meg, ann]) {
      await lineIn(p.page, 'Vanquis pack to the client by Friday').locator('b', { hasText: 'Meg' }).waitFor({ timeout: 8000 });
      await lineIn(p.page, 'by Friday afternoon').locator('b', { hasText: 'Ann' }).waitFor({ timeout: 8000 });
    }
  });

  await step('muted: nothing is listened to or written down; unmuted: it carries on', async () => {
    await ann.page.click(tid('call-mute'));
    await ann.page.waitForFunction(() => window.__listening === 0, null, { timeout: 8000 });
    if (await ann.page.evaluate(() => window.__say('secret words while muted'))) throw new Error('still listening while muted');
    await ann.page.getByText('You are muted', { exact: false }).waitFor({ timeout: 5000 });
    await ann.page.click(tid('call-mute'));
    await ann.page.waitForFunction(() => window.__listening === 1, null, { timeout: 8000 });
    await meg.page.waitForTimeout(2500);
    if (await lineIn(meg.page, 'secret words').count()) throw new Error('words said while muted were written down');
  });

  await step('the model’s summary and action items appear in the panel', async () => {
    await meg.page.waitForSelector(`${tid('call-notes-actions')} li`, { timeout: 45000 });
    const text = await meg.page.locator(tid('call-notes-panel')).innerText();
    if (!/Ann/i.test(text) || !/Vanquis/i.test(text)) throw new Error(`summary does not mention Ann/Vanquis: ${text.slice(0, 200)}`);
  });

  await step('full screen fills the monitor with the call screen: shared screen, people and Mute stay in view', async () => {
    await ann.page.click(tid('call-share'));
    await meg.page.waitForSelector(tid('call-remote-screen'), { timeout: 15000 });
    await meg.page.click(tid('call-screen-full'));
    await meg.page.waitForFunction(() => document.fullscreenElement?.classList.contains('callov'), null, { timeout: 5000 });
    await meg.page.waitForSelector('.callov.is-full');
    for (const id of ['call-mute', 'call-leave', 'call-remote-screen']) {
      if (!(await meg.page.locator(tid(id)).first().isVisible())) throw new Error(`${id} is not visible in full screen`);
    }
    if ((await meg.page.locator(`.c-strip ${tid('call-participant')}`).count()) !== 2) throw new Error('the people strip is missing');
    await meg.page.click(tid('call-mute'));
    await meg.page.locator(`.c-strip ${tid('call-participant')} [aria-label="muted"]`).first().waitFor({ timeout: 5000 });
    await meg.page.click(tid('call-mute'));
    if ((await meg.page.locator(tid('call-screen-full')).getAttribute('aria-label')) !== 'Exit full screen')
      throw new Error('the button does not offer to exit full screen');
    await meg.page.click(tid('call-screen-full'));
    await meg.page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
    await ann.page.click(tid('call-share'));
  });

  await step('the call ends: the notes and the transcript file are posted in the conversation once', async () => {
    await meg.page.click(tid('call-leave'));
    await ann.page.click(tid('call-leave')); // a channel call goes on while anyone is in it
    await ann.page.waitForSelector(tid('call-panel'), { state: 'detached', timeout: 15000 });
    const notes = meg.page.locator('.msg', { hasText: 'Call notes' });
    await notes.first().waitFor({ timeout: 45000 });
    await meg.page.waitForTimeout(1500);
    if ((await notes.count()) !== 1) throw new Error(`${await notes.count()} notes messages`);
    const text = await notes.first().innerText();
    if (!/Action items/.test(text)) throw new Error('no action items in the message');
    if (!/Call transcript .*\.txt/.test(text)) throw new Error('no transcript file in the message');
    await ann.page.locator('.msg', { hasText: 'Call notes' }).first().waitFor({ timeout: 10000 });
  });

  for (const [s, n] of results) console.log(`${s}  ${n}`);
  if (errors.length) console.log('Browser errors:\n  ' + errors.join('\n  '));
  await browser.close();
  process.exit(results.some(([s]) => s === 'FAIL') || errors.length ? 1 : 0);
})();
