# Live call notes + full-screen share controls — design

Date: 22 Dec 2026. Asked for by the owner (Brad).

## Why

Staff hold voice calls in chat2. Nobody wants to take notes, and actions agreed on a call get lost.
The owner wants what Google Meet's "Take notes for me" does: while the call runs, a summary, key
points and action items build up on screen, and the notes are kept afterwards.
Separately, in full-screen share there is no mute button and no list of who is in the call: people
have to leave full screen to mute.

## Goals

1. **Live notes in a call.** Anyone in the call can switch Notes on or off. While on:
   - everyone sees a "NOTES" pill and is told (toast) who switched it on — never silent;
   - each person's own speech is turned into text in their own browser and shown to the call as a
     live transcript, labelled with their name;
   - about once a minute (only when there is new speech) the server asks **Gemma 4**
     (`gemma4:31b` on the CRM's Ollama account) for a summary, key points, decisions and action items
     (owner + task), and everyone's notes panel updates;
   - when Notes is switched off or the call ends, a final summary is made and posted into the
     conversation as a message, with the full transcript attached as a text file.
2. **Full-screen share keeps the call controls.** "Full screen" fills the monitor with the whole
   call screen, not the bare video: the shared screen large, the strip of people (with mute
   icons), and the dock (mute/unmute, share, leave…). Escape or the same button returns.

## Non-goals

- No camera video (Rules 2.3). Recording already exists (S9) and is not changed.
- No server-side audio: audio stays browser to browser (Rules 2.4). Only text reaches the server.
- No new database tables: notes live in memory for the life of the call (like reactions, hands and
  the recording flag), and the end result is an ordinary message + file.
- The separate pop-out window is unchanged.

## Anti-goals (a failure even if it "works")

- Anything that can break or slow a call: notes are a side-car. A failed transcription or summary
  never touches the peer connections, the microphone or the call state.
- Transcribing someone without everyone knowing. Muted people are never transcribed.
- Heavy load on crm-prod (3 cores, already load 5-8).

## Approach (chosen)

Speech-to-text in each browser with the browser's own recognition (`services/dictation.ts` already
uses it for voice typing; free, nothing on our server), text lines sent over the existing call
socket (same checks as reactions: only from the sender's own call device), summaries by Gemma 4 on
Ollama cloud. Rejected: a server bot recording mixed audio (needs media through our server, breaks
Rule 2.4, heavy CPU); one "recorder" browser transcribing everyone (single point of failure, no
reliable speaker names).

## Server load

Per call with Notes on: a few short text events per speaker per minute, one HTTPS request to Ollama
per minute (≈1 s, measured 0.7 s), memory capped per call (transcript ≤ 3,000 lines × 500 chars).
No CPU-heavy work on the box.

## Limits / risks (the owner should know)

- Browser recognition works in Chrome and Edge (staff browsers); Firefox has none — a Firefox user's
  speech is not transcribed (they are told).
- Speakers instead of a headset can make one person's browser also pick up others' voices.
- Gemma 4 runs on the same Ollama account as the CRM's AI workers; heavy use counts towards its
  weekly limit. Summaries are made at most once a minute per call and only on new speech.
- "No paid services" (Rules 2.2): the owner chose Gemma 4 on the existing Ollama account on
  22 Dec 2026; Rules.md is updated to record it.

## Switches

- `OLLAMA_URL`, `OLLAMA_API_KEY` (same values as the CRM), `CHAT_NOTES_MODEL` (default `gemma4:31b`).
  Key missing = the Notes button is not offered.
- `CHAT_CALL_NOTES=false` turns the feature off.
