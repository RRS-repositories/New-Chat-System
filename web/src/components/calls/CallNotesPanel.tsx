import { useEffect, useRef } from 'react';
import { NotebookPen, X } from 'lucide-react';
import { useCallNotes } from '../../context/callNotesContext.ts';
import { formatClock } from '../../utils/format.ts';

/** Within this many pixels of the bottom, the transcript follows new lines; further up, it stays put. */
const FOLLOW_PX = 40;

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section className="nt-sec">
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The call's live notes: the summary, action items, decisions and key points (made by the model about
 * once a minute), and the live transcript under them.
 */
export function CallNotesPanel() {
  const notes = useCallNotes();
  const scroller = useRef<HTMLDivElement | null>(null);
  const following = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [notes.lines.length]);
  if (!notes.panelOpen) return null;
  const n = notes.notes;
  const status = notes.on
    ? notes.paused
      ? 'Paused while breakout groups are open: nothing is written down until everyone is back.'
      : notes.unsupported
        ? 'Your browser cannot write down speech (use Chrome or Edge). Everyone else’s speech is still written down.'
        : notes.problem
          ? notes.problem
          : notes.transcribing
            ? 'Writing down what you say. Mute to pause.'
            : 'You are muted: nothing you say is written down.'
    : 'Notes are off. The notes so far were posted in the conversation.';
  return (
    <aside className="ntpanel" aria-label="Call notes" data-testid="call-notes-panel">
      <div className="bo-h">
        <NotebookPen size={16} aria-hidden="true" />
        <h2>Call notes</h2>
        <button
          className="c-ic bo-x"
          aria-label="Close the notes"
          title="Close"
          onClick={() => notes.setPanelOpen(false)}
        >
          <X size={16} />
        </button>
      </div>
      <p className="bo-note" role="status" data-testid="call-notes-status">
        {status}
        {notes.full && ' The transcript is full: nothing more is added.'}
      </p>
      <div className="nt-body">
        {n ? (
          <>
            {n.summary && (
              <section className="nt-sec">
                <h3>Summary</h3>
                <p>{n.summary}</p>
              </section>
            )}
            {n.actions.length > 0 && (
              <section className="nt-sec">
                <h3>Action items</h3>
                <ul data-testid="call-notes-actions">
                  {n.actions.map((a, i) => (
                    <li key={i}>
                      <b>{a.owner}:</b> {a.task}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <List title="Decisions" items={n.decisions} />
            <List title="Key points" items={n.keyPoints} />
          </>
        ) : (
          <p className="nt-wait">The summary appears here about a minute after people start talking.</p>
        )}
        <section className="nt-sec nt-live">
          <h3>Live transcript</h3>
          <div
            className="nt-lines"
            ref={scroller}
            data-testid="call-notes-lines"
            onScroll={(e) => {
              const el = e.currentTarget;
              following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_PX;
            }}
          >
            {notes.lines.length === 0 && <p className="nt-wait">Nothing said yet.</p>}
            {notes.lines.map((line, i) => (
              <p key={i} className="nt-line">
                <time>{formatClock(new Date(line.at).toISOString())}</time> <b>{line.name}</b> {line.text}
              </p>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}
