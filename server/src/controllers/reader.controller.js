import {
  allowedChannels,
  channelSummary,
  parseBefore,
  parseTime,
  pickChannel,
  readMessages,
  readThread,
} from '../services/reader.service.js';
import { wrap } from '../middleware/errors.js';

/** GET-only answers for the channel reader. `channelNames` is CHAT_READER_CHANNELS. */
export function createReaderController({ db, channelNames }) {
  const allowed = async () => (await allowedChannels(db, channelNames)).found;
  return {
    channels: wrap(async (_req, res) => {
      const { found, missing } = await allowedChannels(db, channelNames);
      res.json({ success: true, channels: await channelSummary(db, found), missing });
    }),

    messages: wrap(async (req, res) => {
      const found = await allowed();
      const { channel, q, since, until, before, limit } = req.query || {};
      const channels = channel ? [pickChannel(found, channel)] : found;
      const out = await readMessages(db, channels, {
        q,
        since: parseTime(since, 'since'),
        until: parseTime(until, 'until'),
        before: parseBefore(before),
        limit,
      });
      res.json({ success: true, ...out });
    }),

    thread: wrap(async (req, res) => {
      const found = await allowed();
      res.json({ success: true, ...(await readThread(db, found, req.params.id)) });
    }),
  };
}
