/**
 * Turns a call's transcript into notes (summary, key points, decisions, action items) with a model
 * on Ollama (Gemma 4 by default, chosen by the owner on 22 Dec 2026). Only text is sent, never audio.
 *
 * Any failure (no key, network, time limit, a reply that is not the expected JSON) gives null:
 * the caller keeps the last good notes and the call carries on.
 */
const MAX_TRANSCRIPT_CHARS = 60_000;
const MAX_ITEMS = 20;
const MAX_ITEM_CHARS = 300;
const MAX_SUMMARY_CHARS = 2000;

const SYSTEM_PROMPT = `You take notes for a work call at a UK claims company.
You get the transcript so far, one line per spoken sentence as "Name: words", and sometimes the notes made earlier in the call.
Speech-to-text makes mistakes: read through them. Only write what was actually said. Do not invent names, dates or numbers.
Reply with JSON only, in exactly this shape:
{"summary": "3-6 plain sentences on what the call is about and where it got to",
 "keyPoints": ["short point", ...],
 "decisions": ["something that was agreed", ...],
 "actions": [{"owner": "the person who will do it, or Unassigned", "task": "what they will do, with any deadline said"}, ...]}
Use empty lists when there is nothing. Write in British English.`;

const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const list = (v) =>
  (Array.isArray(v) ? v : [])
    .map((x) => text(x, MAX_ITEM_CHARS))
    .filter(Boolean)
    .slice(0, MAX_ITEMS);

/** The model's reply in the one shape the rest of the chat uses, or null when it is not notes at all. */
export function normaliseNotes(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const actions = (Array.isArray(raw.actions) ? raw.actions : [])
    .map((a) => ({ owner: text(a?.owner, 80) || 'Unassigned', task: text(a?.task, MAX_ITEM_CHARS) }))
    .filter((a) => a.task)
    .slice(0, MAX_ITEMS);
  return {
    summary: text(raw.summary, MAX_SUMMARY_CHARS),
    keyPoints: list(raw.keyPoints),
    decisions: list(raw.decisions),
    actions,
  };
}

/** "Name: words" lines, newest kept when the whole is too long for one request. */
function transcriptOf(lines) {
  const out = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = `${lines[i].name}: ${lines[i].text}`;
    if (size + line.length + 1 > MAX_TRANSCRIPT_CHARS) break;
    out.push(line);
    size += line.length + 1;
  }
  return out.reverse().join('\n');
}

export function createSummariser({ url, key, model, fetchImpl = fetch, timeoutMs = 45_000 }) {
  const endpoint = `${String(url || '').replace(/\/+$/, '')}/api/chat`;
  const available = !!key && !!model;

  async function summarise(lines, previous = null) {
    if (!available || !lines?.length) return null;
    const earlier = previous?.summary ? `Notes made earlier in the call:\n${JSON.stringify(previous)}\n\n` : '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          options: { temperature: 0.2 },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `${earlier}Transcript so far:\n${transcriptOf(lines)}` },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
      const body = await res.json();
      return normaliseNotes(JSON.parse(body?.message?.content ?? ''));
    } catch (e) {
      console.error('[chat] call notes: summary failed', e?.message || e);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return { available, summarise };
}
