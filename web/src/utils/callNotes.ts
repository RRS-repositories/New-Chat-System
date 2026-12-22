/**
 * Live call notes as this tab knows them, built from the server's events. Pure: no socket, no screen.
 * Events for another call are ignored; only the latest lines are kept, so a long call stays light.
 */
export type CallNotes = {
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actions: Array<{ owner: string; task: string }>;
};
export type NoteLine = { userId: number; name: string; text: string; at: number };
export type NotesState = {
  callId: string | null;
  on: boolean;
  by: number | null;
  byName: string;
  available: boolean;
  full: boolean;
  notes: CallNotes | null;
  lines: NoteLine[];
};
export type NotesEvent =
  | { type: 'state'; payload: any }
  | { type: 'line'; payload: any }
  | { type: 'update'; payload: any }
  | { type: 'reset'; callId: string | null };

export const KEPT_LINES = 200;

export const initialNotes: NotesState = {
  callId: null,
  on: false,
  by: null,
  byName: '',
  available: false,
  full: false,
  notes: null,
  lines: [],
};

const toLine = (p: any): NoteLine => ({
  userId: Number(p?.user_id),
  name: String(p?.user_name || ''),
  text: String(p?.text || ''),
  at: Number(p?.at) || 0,
});

export function notesReducer(state: NotesState, event: NotesEvent): NotesState {
  if (event.type === 'reset') return { ...initialNotes, callId: event.callId };
  const p = event.payload;
  if (!p || !state.callId || p.call_id !== state.callId) return state;
  switch (event.type) {
    case 'state': {
      const on = p.on === true;
      // Switched on again later in the call: a new set of notes (the last set was posted in the conversation).
      const fresh = on && !state.on;
      return {
        ...state,
        on,
        by: p.by ?? null,
        byName: String(p.by_name || ''),
        available: p.available === true,
        full: p.full === true,
        notes: p.notes !== undefined ? p.notes : fresh ? null : state.notes,
        lines: Array.isArray(p.lines) ? p.lines.map(toLine).slice(-KEPT_LINES) : fresh ? [] : state.lines,
      };
    }
    case 'line':
      return { ...state, lines: [...state.lines, toLine(p)].slice(-KEPT_LINES) };
    case 'update':
      return p.notes ? { ...state, notes: p.notes } : state;
    default:
      return state;
  }
}
