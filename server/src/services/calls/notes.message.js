/**
 * What live call notes leave behind in the conversation: a message with the notes, and the full
 * transcript as a text file. Pure: no database, no clock. Times are shown on London time.
 */
const ZONE = 'Europe/London';

function parts(date) {
  const get = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, ...options }).format(date);
  const time = get({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const [hh, mm, ss] = time.split(':');
  const day = get({ day: 'numeric' });
  const month = get({ month: 'short' });
  const year = get({ year: 'numeric' });
  const monthNumber = get({ month: '2-digit' });
  return { hh, mm, ss, day, month, year, monthNumber, dayPadded: day.padStart(2, '0') };
}

const section = (title, items) => (items.length ? [`**${title}**`, ...items, ''] : []);

/** The message posted when the notes end. Empty sections are left out. */
export function formatNotesMessage({ notes, names, startedAt }) {
  const p = parts(startedAt);
  const heading = `**Call notes** — ${p.day} ${p.month} ${p.year} ${p.hh}:${p.mm} — ${names.filter(Boolean).join(', ')}`;
  if (!notes) return `${heading}\n\nSummary not available — the transcript is attached.`;
  return [
    heading,
    '',
    ...section('Summary', notes.summary ? [notes.summary] : []),
    ...section(
      'Action items',
      notes.actions.map((a) => `- **${a.owner}:** ${a.task}`),
    ),
    ...section(
      'Decisions',
      notes.decisions.map((d) => `- ${d}`),
    ),
    ...section(
      'Key points',
      notes.keyPoints.map((k) => `- ${k}`),
    ),
    'The full transcript is attached.',
  ].join('\n');
}

/** "[14:05:09] Brad: hello" per line. */
export function transcriptText(lines) {
  return lines
    .map((line) => {
      const p = parts(new Date(line.at));
      return `[${p.hh}:${p.mm}:${p.ss}] ${line.name}: ${line.text}\n`;
    })
    .join('');
}

/** "Call transcript 2026-12-22 14.05.txt" */
export function transcriptFileName(date) {
  const p = parts(date);
  return `Call transcript ${p.year}-${p.monthNumber}-${p.dayPadded} ${p.hh}.${p.mm}.txt`;
}
