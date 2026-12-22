/**
 * Live call notes, kept in memory for the life of the call (like reactions and the recording flag).
 *
 * Anyone in the call switches them on or off, and everyone in it is told: nobody is written down
 * silently. Each browser turns its own person's speech into text and sends it here from its call
 * device; every line is passed on to the call as the live transcript. At most once every `everyMs`,
 * and only when something new was said, the summariser makes notes from the transcript and the
 * call is told. When the notes are switched off or the call ends, a last summary is made and the
 * whole thing is handed to `onFinished` exactly once (it posts the notes into the conversation).
 * The hand-over waits `graceMs` first, so the sentences each browser still had queued (it sends every
 * couple of seconds) are not lost. While breakout groups are open (`isPaused`) nothing is written down:
 * the groups cannot hear each other, so they must not read each other either.
 *
 * Nothing here may break a call: every failure is logged and answered with false.
 */
export const MAX_LINES_PER_MESSAGE = 10;
export const MAX_LINE_CHARS = 500;
export const MAX_LINES_PER_CALL = 3000;
const SYNC_LINES = 50;

export function createCallNotes({
  devices,
  toCall,
  toSocket,
  now,
  arm,
  disarm,
  summariser,
  namesOf,
  onFinished,
  everyMs = 60_000,
  graceMs = 3000,
  isPaused = () => false,
  log = (what, e) => console.error(`[chat] call notes: ${what}`, e?.message || e),
}) {
  const calls = new Map(); // callId -> { on, by, since, lines, notes, dirty, inFlight, timer, full, names }
  const available = () => !!summariser?.available;

  const fromCallDevice = (callId, userId, socketId) =>
    typeof socketId === 'string' && devices.get(callId)?.get(userId) === socketId;
  /** While the notes are closing, the devices that were in the call then still count (the call may be over). */
  const fromKnownDevice = (state, callId, userId, socketId) =>
    state.closing
      ? typeof socketId === 'string' && state.lastDevices.get(userId) === socketId
      : fromCallDevice(callId, userId, socketId);

  async function nameOf(state, callId, userId) {
    if (!state.names.has(userId)) {
      try {
        state.names = await namesOf(callId);
      } catch (e) {
        log('names failed', e);
      }
    }
    return state.names.get(userId) || 'Someone';
  }

  const statePayload = (callId, state) => ({
    call_id: callId,
    on: !!state?.on && !state.closing,
    by: state?.by ?? null,
    by_name: state ? state.names.get(state.by) || '' : '',
    since: state?.since ?? null,
    available: available(),
    full: !!state?.full,
  });
  const linePayload = (callId, line) => ({
    call_id: callId,
    user_id: line.userId,
    user_name: line.name,
    text: line.text,
    at: line.at,
  });

  /** One summary for this call, never two at once. Keeps the last good notes when it fails. */
  function summarise(callId, state) {
    if (state.inFlight) return state.inFlight;
    state.dirty = false;
    const lines = state.lines.slice();
    state.inFlight = Promise.resolve()
      .then(() => summariser.summarise(lines, state.notes))
      .then((notes) => {
        if (!notes) return;
        state.notes = notes;
        if (state.on) toCall(callId, 'call_notes_update', { call_id: callId, notes, at: now() });
      })
      .catch((e) => log('summary failed', e))
      .finally(() => {
        state.inFlight = null;
      });
    return state.inFlight;
  }

  function schedule(callId, state) {
    state.timer = arm(async () => {
      if (calls.get(callId) !== state || !state.on) return;
      if (state.dirty) await summarise(callId, state);
      if (calls.get(callId) === state && state.on) schedule(callId, state);
    }, everyMs);
  }

  /**
   * The notes stop (switched off, or the call is over): everyone is told now; lines already on their
   * way are still taken for `graceMs`, then the notes are handed over.
   */
  function close(callId) {
    const state = calls.get(callId);
    if (!state || state.closing) return;
    state.on = false;
    state.closing = true;
    state.lastDevices = new Map(devices.get(callId) || []);
    disarm(state.timer);
    toCall(callId, 'call_notes_state', statePayload(callId, state));
    state.graceTimer = arm(() => finish(callId), graceMs);
  }

  /** The notes are over: one last summary, then handed over once. */
  async function finish(callId) {
    const state = calls.get(callId);
    if (!state) return;
    calls.delete(callId);
    state.on = false;
    disarm(state.timer);
    disarm(state.graceTimer);
    try {
      if (state.inFlight) await state.inFlight;
      if (!state.lines.length) return;
      if (state.dirty || !state.notes) await summarise(callId, state);
      await onFinished({
        callId,
        byUserId: state.by,
        startedAt: state.since,
        lines: state.lines,
        notes: state.notes,
      });
    } catch (e) {
      log('hand-over failed', e);
    }
  }

  return {
    /** Notes on or off, from anyone's call device. */
    async set({ callId, userId, socketId, on }) {
      try {
        if (!fromCallDevice(callId, userId, socketId)) return false;
        const current = calls.get(callId);
        if (on === true) {
          if (!available() || isPaused(callId)) return false;
          if (current?.on && !current.closing) return true;
          if (current) await finish(callId); // switched on again while the last set was closing
          const state = {
            on: true,
            by: userId,
            since: now(),
            lines: [],
            notes: null,
            dirty: false,
            inFlight: null,
            timer: null,
            full: false,
            names: new Map(),
            closing: false,
            lastDevices: new Map(),
            graceTimer: null,
          };
          calls.set(callId, state);
          await nameOf(state, callId, userId);
          if (calls.get(callId) !== state) return false;
          toCall(callId, 'call_notes_state', statePayload(callId, state));
          schedule(callId, state);
          return true;
        }
        close(callId);
        return true;
      } catch (e) {
        log('switch failed', e);
        return false;
      }
    },

    /** A few settled sentences from one person's own browser. */
    async addLines({ callId, userId, socketId, lines }) {
      try {
        const state = calls.get(callId);
        if (!state || state.full || !Array.isArray(lines)) return false;
        if (!(state.on || state.closing) || (state.on && isPaused(callId))) return false;
        if (!fromKnownDevice(state, callId, userId, socketId)) return false;
        const texts = lines
          .slice(0, MAX_LINES_PER_MESSAGE)
          .map((l) => (typeof l?.text === 'string' ? l.text.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE_CHARS) : ''))
          .filter(Boolean);
        if (!texts.length) return false;
        const name = await nameOf(state, callId, userId);
        if (calls.get(callId) !== state || !(state.on || state.closing)) return false;
        for (const text of texts) {
          if (state.lines.length >= MAX_LINES_PER_CALL) {
            state.full = true;
            toCall(callId, 'call_notes_state', statePayload(callId, state));
            break;
          }
          const line = { userId, name, text, at: now() };
          state.lines.push(line);
          state.dirty = true;
          toCall(callId, 'call_notes_line', linePayload(callId, line));
        }
        return true;
      } catch (e) {
        log('lines failed', e);
        return false;
      }
    },

    /** What a person who has just joined (or reconnected) needs, sent to their call device only. */
    async sync({ callId, userId, socketId }) {
      try {
        if (!fromCallDevice(callId, userId, socketId)) return false;
        const state = calls.get(callId);
        toSocket(socketId, 'call_notes_state', {
          ...statePayload(callId, state),
          notes: state?.notes ?? null,
          lines: (state?.lines || []).slice(-SYNC_LINES).map((line) => linePayload(callId, line)),
        });
        return true;
      } catch (e) {
        log('sync failed', e);
        return false;
      }
    },

    close,
    finish,
  };
}
