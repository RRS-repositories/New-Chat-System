/**
 * Posts finished call notes into the call's conversation: the notes as the message, the full
 * transcript attached as a text file. The message is from the person who switched the notes on, or
 * from the person who started the call when that person is not in the conversation (added from outside).
 */
import { getCall, participantNames } from '../../models/calls.model.js';
import { isMember } from '../../models/channels.model.js';
import { postFiles } from '../files/upload.service.js';
import { formatNotesMessage, transcriptFileName, transcriptText } from './notes.message.js';

export async function postCallNotes({ db, uploadsDir, toChannel }, { callId, byUserId, startedAt, lines, notes }) {
  const call = await getCall(db, callId);
  if (!call) return null;
  const started = new Date(startedAt);
  const buffer = Buffer.from(transcriptText(lines), 'utf8');
  const message = await postFiles(
    { db, uploadsDir },
    {
      channelId: call.channelId,
      userId: (await isMember(db, call.channelId, byUserId)) ? byUserId : call.initiatedBy,
      content: formatNotesMessage({ notes, names: await participantNames(db, callId), startedAt: started }),
      files: [{ originalname: transcriptFileName(started), mimetype: 'text/plain', buffer, size: buffer.length }],
    },
  );
  toChannel(call.channelId, 'new_message', { message, channel_id: call.channelId });
  return message;
}
