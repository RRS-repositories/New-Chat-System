import crypto from 'node:crypto';

const hash = (s) => crypto.createHash('sha256').update(s).digest();

/**
 * The channel reader (Nova, the Hermes bot on Telegram) arrives with its own key, not a
 * person's session. The key opens reading only — it cannot post, edit, delete or join —
 * and only the channels named in CHAT_READER_CHANNELS. No key set = the route is closed.
 * It is a different key and a different route from the bots that post (CHAT_BOT_KEY and
 * friends), so neither key can do the other's job.
 */
export function requireReaderKey({ key, max = 120, windowMs = 60_000, now = Date.now }) {
  const wanted = key ? hash(key) : null;
  let hits = [];
  return (req, res, next) => {
    if (!wanted)
      return res
        .status(503)
        .json({ success: false, code: 'reader_not_configured', message: 'Channel reading is not switched on' });
    const given = hash(String(req.headers['x-chat-reader-key'] || ''));
    if (!crypto.timingSafeEqual(given, wanted))
      return res.status(401).json({ success: false, code: 'bad_reader_key', message: 'Not a valid reader key' });
    // One caller: a plain ceiling so a looping bot cannot hammer the database.
    const t = now();
    hits = hits.filter((x) => t - x < windowMs);
    if (hits.length >= max)
      return res.status(429).json({ success: false, message: 'Slow down', retryAfterMs: windowMs - (t - hits[0]) });
    hits.push(t);
    next();
  };
}
