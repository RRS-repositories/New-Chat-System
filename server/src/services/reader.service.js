/**
 * Read-only access to a fixed list of channels, for Nova (the Hermes bot on Telegram), so
 * it can answer staff questions about the CRM's automatic alerts ("what is this Credit
 * Report Lenders message about client 251607?"). Channels are named the way a person says
 * them; matching ignores case and spacing, the same as the bot that posts (bot.service).
 * Nothing here writes: no joining, no read receipts, no posting.
 */
import { squash } from './bot.service.js';

const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

const MAX_LIMIT = 200;
const DEFAULT_LIMIT = 50;
// What a reader cares about: what was said. Joins and leaves are noise.
const KINDS = `x.type IN ('message','file','system','call')`;

/** The configured names that are live channels: [{ id, name }] plus the names that matched nothing. */
export async function allowedChannels(db, names) {
  const { rows } = await db.query(
    `SELECT id, display_name, name FROM chat.channels
      WHERE archived_at IS NULL AND type IN ('public','private')`,
  );
  const found = [];
  const missing = [];
  for (const wanted of names) {
    const w = squash(wanted);
    const hit = rows.find((r) => squash(r.display_name) === w) || rows.find((r) => squash(r.name) === w);
    if (hit && !found.some((f) => f.id === hit.id)) found.push({ id: hit.id, name: hit.display_name || hit.name });
    else if (!hit) missing.push(wanted);
  }
  return { found, missing };
}

/** The one allowed channel a name refers to, or a 404 that does not say whether it exists. */
export function pickChannel(found, name) {
  const w = squash(name);
  const hit = found.find((c) => squash(c.name) === w);
  if (!hit) throw fail('not_allowed', `"${name}" is not a channel the reader may open`, 404);
  return hit;
}

export function parseLimit(v) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

export function parseTime(v, field) {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(String(v));
  if (isNaN(d.getTime())) throw fail('bad_time', `${field} must be a date/time, e.g. 2026-12-14T09:00:00Z`);
  return d.toISOString();
}

/** "2026-12-14 01:26:03.123456+00|<uuid>" — the paging cursor, microseconds intact. */
export function parseBefore(v) {
  if (!v) return null;
  const s = String(v);
  const i = s.lastIndexOf('|');
  if (i < 1) throw fail('bad_cursor', 'before must be the nextBefore value from a previous answer');
  const at = s.slice(0, i);
  const id = s.slice(i + 1);
  if (!/^[0-9a-f-]{36}$/i.test(id) || isNaN(new Date(at.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).getTime()))
    throw fail('bad_cursor', 'before must be the nextBefore value from a previous answer');
  return { at, id };
}

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const SELECT = `SELECT x.id, x.channel_id, x.created_at, x.created_at::text AS created_at_raw, x.edited_at,
                       x.type, x.content, u.full_name AS sender,
                       (SELECT count(*) FROM chat.messages t WHERE t.thread_id = x.id AND t.deleted_at IS NULL) AS reply_count,
                       COALESCE((SELECT json_agg(f.filename ORDER BY f.created_at) FROM chat.files f WHERE f.message_id = x.id), '[]'::json) AS files
                  FROM chat.messages x
                  JOIN public.users u ON u.id = x.user_id`;

const toMessage = (byId) => (r) => ({
  id: r.id,
  channel: byId.get(r.channel_id) || null,
  at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  sender: r.sender,
  text: r.content,
  ...(r.edited_at ? { edited: true } : {}),
  ...(Number(r.reply_count) ? { replies: Number(r.reply_count) } : {}),
  ...((typeof r.files === 'string' ? JSON.parse(r.files) : r.files || []).length
    ? { files: typeof r.files === 'string' ? JSON.parse(r.files) : r.files }
    : {}),
});

/**
 * Messages, newest first, from one allowed channel or all of them.
 * `q` keeps only messages containing that text (any case) — a client id, a lender, a name.
 * `since`/`until` bound the time; `before` (nextBefore of the last answer) pages further back.
 */
export async function readMessages(db, channels, { q = '', since = null, until = null, before = null, limit }) {
  const lim = parseLimit(limit);
  const params = [channels.map((c) => c.id)];
  const where = [`x.channel_id = ANY($1::uuid[])`, `x.deleted_at IS NULL`, `x.thread_id IS NULL`, KINDS];
  const text = String(q || '').trim();
  if (text) {
    if (text.length > 200) throw fail('bad_query', 'q is at most 200 characters');
    params.push(`%${escapeLike(text)}%`);
    where.push(`x.content ILIKE $${params.length}`);
  }
  if (since) {
    params.push(since);
    where.push(`x.created_at >= $${params.length}::timestamptz`);
  }
  if (until) {
    params.push(until);
    where.push(`x.created_at < $${params.length}::timestamptz`);
  }
  if (before) {
    params.push(before.at, before.id);
    where.push(`(x.created_at, x.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`);
  }
  params.push(lim + 1);
  const { rows } = await db.query(
    `${SELECT} WHERE ${where.join(' AND ')} ORDER BY x.created_at DESC, x.id DESC LIMIT $${params.length}`,
    params,
  );
  const byId = new Map(channels.map((c) => [c.id, c.name]));
  const page = rows.slice(0, lim);
  const last = page[page.length - 1];
  return {
    messages: page.map(toMessage(byId)),
    nextBefore: rows.length > lim && last ? `${last.created_at_raw}|${last.id}` : null,
  };
}

/** A message and its thread replies (staff answering an alert), oldest first. Allowed channels only. */
export async function readThread(db, channels, messageId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(messageId || ''))) throw fail('not_found', 'No such message', 404);
  const ids = channels.map((c) => c.id);
  const {
    rows: [root],
  } = await db.query(`${SELECT} WHERE x.id = $1 AND x.deleted_at IS NULL AND x.channel_id = ANY($2::uuid[])`, [
    messageId,
    ids,
  ]);
  if (!root) throw fail('not_found', 'No such message in a channel the reader may open', 404);
  const { rows: replies } = await db.query(
    `${SELECT} WHERE x.thread_id = $1 AND x.deleted_at IS NULL ORDER BY x.created_at ASC, x.id ASC LIMIT 500`,
    [root.id],
  );
  const byId = new Map(channels.map((c) => [c.id, c.name]));
  const map = toMessage(byId);
  return { message: map(root), replies: replies.map(map) };
}

/** The allowed channels with when each last had a message and how many in the last 24 hours. */
export async function channelSummary(db, channels) {
  if (!channels.length) return [];
  const { rows } = await db.query(
    `SELECT c.id,
            (SELECT max(m.created_at) FROM chat.messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL) AS last_at,
            (SELECT count(*) FROM chat.messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL
                AND m.thread_id IS NULL AND m.created_at > now() - interval '24 hours') AS last_24h
       FROM chat.channels c WHERE c.id = ANY($1::uuid[])`,
    [channels.map((c) => c.id)],
  );
  const by = new Map(rows.map((r) => [r.id, r]));
  return channels.map((c) => {
    const r = by.get(c.id) || {};
    return {
      name: c.name,
      lastMessageAt: r.last_at ? new Date(r.last_at).toISOString() : null,
      messagesLast24h: Number(r.last_24h || 0),
    };
  });
}
