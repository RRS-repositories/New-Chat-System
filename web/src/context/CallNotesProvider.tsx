import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { useCall } from './callContext.ts';
import { useChat } from './chatContext.ts';
import { useToast } from './ToastProvider.tsx';
import { CallNotesContext } from './callNotesContext.ts';
import { CallTranscriber } from '../services/callTranscriber.ts';
import { initialNotes, notesReducer } from '../utils/callNotes.ts';

/** After a reconnect the call is re-joined on the new connection first; catching up waits for that. */
const RESYNC_AFTER_RECONNECT_MS = 2500;

/**
 * Live call notes for this tab's call, kept apart from the call itself: whatever happens here, the
 * call's microphone, connections and sound are not touched. This person's speech is written down only
 * while the notes are on and they are not muted.
 */
export function CallNotesProvider({ socket, children }: { socket: Socket; children: ReactNode }) {
  const { call, snapshot } = useCall();
  const { user } = useChat();
  const toast = useToast();
  const [state, dispatch] = useReducer(notesReducer, initialNotes);
  const [panelOpen, setPanelOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const callId = call.phase === 'in-call' ? call.callId : null;
  const callIdRef = useRef(callId);
  callIdRef.current = callId;

  // A new call (or none): start from nothing and ask the server where the notes are.
  useEffect(() => {
    dispatch({ type: 'reset', callId });
    setPanelOpen(false);
    setProblem(null);
    if (callId) socket.emit('call_notes_sync', { call_id: callId });
  }, [callId, socket]);

  useEffect(() => {
    const onState = (payload: any) => dispatch({ type: 'state', payload });
    const onLine = (payload: any) => dispatch({ type: 'line', payload });
    const onUpdate = (payload: any) => dispatch({ type: 'update', payload });
    let resync: ReturnType<typeof setTimeout> | null = null;
    const onConnect = () => {
      if (resync) clearTimeout(resync);
      resync = setTimeout(() => {
        const id = callIdRef.current;
        if (id) socket.emit('call_notes_sync', { call_id: id });
      }, RESYNC_AFTER_RECONNECT_MS);
    };
    socket.on('call_notes_state', onState);
    socket.on('call_notes_line', onLine);
    socket.on('call_notes_update', onUpdate);
    socket.on('connect', onConnect);
    return () => {
      if (resync) clearTimeout(resync);
      socket.off('call_notes_state', onState);
      socket.off('call_notes_line', onLine);
      socket.off('call_notes_update', onUpdate);
      socket.off('connect', onConnect);
    };
  }, [socket]);

  const transcriber = useMemo(
    () =>
      new CallTranscriber(
        (lines) => {
          const id = callIdRef.current;
          if (id) socket.emit('call_notes_lines', { call_id: id, lines });
        },
        { onProblem: setProblem },
      ),
    [socket],
  );
  useEffect(() => () => transcriber.dispose(), [transcriber]);
  const transcribing = state.on && !!callId && !snapshot.muted && transcriber.supported;
  useEffect(() => {
    transcriber.setActive(transcribing);
    if (transcribing) setProblem(null);
  }, [transcriber, transcribing]);

  // Nobody is written down without being told: everyone hears when the notes start.
  const wasOn = useRef(false);
  useEffect(() => {
    if (state.on && !wasOn.current) {
      const mine = state.by === user.id;
      toast({
        text: `Notes are on${mine ? '' : state.byName ? `, switched on by ${state.byName}` : ''}. What you say while unmuted is written down.`,
      });
      if (mine) setPanelOpen(true);
    }
    wasOn.current = state.on;
  }, [state.on]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback(() => {
    const id = callIdRef.current;
    if (id) socket.emit('call_notes', { call_id: id, on: !state.on });
  }, [socket, state.on]);

  const value = useMemo(
    () => ({
      ...state,
      panelOpen,
      setPanelOpen,
      toggle,
      transcribing,
      unsupported: !transcriber.supported,
      problem,
    }),
    [state, panelOpen, toggle, transcribing, transcriber, problem],
  );
  return <CallNotesContext.Provider value={value}>{children}</CallNotesContext.Provider>;
}
