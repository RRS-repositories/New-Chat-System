import { createContext, useContext } from 'react';
import type { NotesState } from '../utils/callNotes.ts';

export type CallNotesCtx = NotesState & {
  /** The notes panel is open on this screen. */
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  /** Switch the notes on or off for the whole call. */
  toggle: () => void;
  /** This browser is turning this person's speech into text right now. */
  transcribing: boolean;
  /** Breakout groups are open: nothing is written down until everyone is back. */
  paused: boolean;
  /** This browser cannot turn speech into text (Firefox). */
  unsupported: boolean;
  /** The browser's last problem with listening, if any. */
  problem: string | null;
};

export const CallNotesContext = createContext<CallNotesCtx | null>(null);

export function useCallNotes(): CallNotesCtx {
  const ctx = useContext(CallNotesContext);
  if (!ctx) throw new Error('useCallNotes must be used inside <CallNotesProvider>');
  return ctx;
}
