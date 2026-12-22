# Live call notes + full-screen share controls — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Meet-style live notes (browser speech-to-text → Gemma 4 summary/actions → posted at the end) in chat2 calls, and the call controls kept in full-screen share.

**Architecture:** A new in-memory side-car `call.notes.js` inside the call service, fed by a socket event from each person's call device (same check as reactions). A summariser module calls Ollama `/api/chat`. The browser reuses `Dictation` (speech recognition) with no time ceiling, runs only while Notes is on and the person is unmuted, and a `CallNotesProvider` (separate from `CallProvider`) holds the notes state. Full screen requests fullscreen on the whole call screen instead of the bare `<video>`.

**Tech Stack:** Node (Express, Socket.IO, node:test), React 18 + TypeScript (Vite), Ollama cloud HTTP.

**Spec:** `docs/superpowers/specs/2026-12-22-call-live-notes-design.md`

## Global Constraints

- No new dependencies. No database migration. Audio never leaves the browser; only text reaches the server.
- Model default `gemma4:31b`; env `OLLAMA_URL` (default `https://ollama.com`), `OLLAMA_API_KEY`, `CHAT_NOTES_MODEL`, `CHAT_CALL_NOTES=false` turns it off. Key empty ⇒ feature unavailable.
- Summary at most once per `60_000` ms per call, only when new lines arrived since the last one. One summary in flight per call.
- Caps: ≤ 10 lines per socket event, each line trimmed to ≤ 500 chars, ≤ 3,000 lines per call (further lines dropped, `full: true` reported once).
- Socket events: client→server `call_notes` `{call_id, on}`, `call_notes_lines` `{call_id, lines:[{text, at}]}`, `call_notes_sync` `{call_id}`; server→call `call_notes_state` `{call_id, on, by, by_name, since, available}`, `call_notes_line` `{call_id, user_id, user_name, text, at}`, `call_notes_update` `{call_id, notes:{summary, keyPoints, decisions, actions:[{owner, task}]}, at}`.
- A notes failure never throws into call code (every entry point try/catch + log), mirroring `call.extras.js`.
- Copy: pill `NOTES`; toast on start `Notes are on${by ? `, switched on by ${name}` : ''}. What you say while unmuted is written down.`; posted message heading `**Call notes** — {d Mon yyyy HH:MM} — {names}`; transcript file `Call transcript {yyyy-mm-dd HH.MM}.txt`.
- Follow Rules.md: one job per file, Prettier style, update `Memory.md`, `Phases.md`, `deploy/env.example`, and Rules 2.2 note.

## Review Focus

1. Notes on while someone is muted → their browser must not transcribe (test in Task 3: `transcriberRunsOnlyWhenUnmuted`).
2. Ollama down / timeout / non-JSON reply → panel keeps last good notes, call unaffected, end-of-call message still posted with transcript and "Summary not available" (Task 1 `summarise returns null on bad reply`, Task 2 `final post without summary`).
3. Person joins mid-call → sees NOTES pill and current notes (Task 2 `sync sends state to the asking device only`).
4. Lines from a socket that is not the sender's call device, or for a call they are not in → dropped (Task 2 `lines from another socket are dropped`).
5. Call ends while a summary is in flight → one message posted, not two (Task 2 `call end during summary posts once`).

---

### Task 1: Summariser (Gemma 4 via Ollama)

**Files:**
- Create: `server/src/services/calls/notes.summariser.js`
- Modify: `server/src/config/index.js` (add `notes: { enabled, ollamaUrl, ollamaKey, model, everyMs: 60_000 }`)
- Test: `server/test/call-notes-summariser.test.js`

**Interfaces:**
- Produces: `createSummariser({ url, key, model, fetchImpl = fetch, timeoutMs = 45_000 }) → { available: boolean, summarise(lines: Array<{name, text}>, previous?: Notes|null) → Promise<Notes|null> }` where `Notes = { summary: string, keyPoints: string[], decisions: string[], actions: Array<{owner: string, task: string}> }`.
- Transcript sent as `Name: text` lines, newest kept when over 60,000 chars (oldest cut, previous summary included as context). Request: `POST {url}/api/chat`, `Authorization: Bearer key`, body `{model, stream:false, format:'json', options:{temperature:0.2}, messages:[system, user]}`. Reply content parsed as JSON and normalised (strings trimmed, arrays capped at 20 items, items ≤ 300 chars, owner defaults `'Unassigned'`).

- [ ] Step 1: tests — `available false without key`; `posts model/format json and bearer key` (fake fetch records request; asserts `body.model === 'gemma4:31b'`, `format === 'json'`, header); `normalises reply` (input with extra fields / 25 actions → 20, missing owner → 'Unassigned'); `summarise returns null on bad reply` (non-JSON, HTTP 500, thrown fetch, timeout).
- [ ] Step 2: run `cd server && node --test test/call-notes-summariser.test.js` → FAIL (module missing).
- [ ] Step 3: implement; config reads env per Global Constraints.
- [ ] Step 4: run → PASS. Step 5: commit.

### Task 2: Notes side-car in the call service + socket events

**Files:**
- Create: `server/src/services/calls/call.notes.js`, `server/src/services/calls/notes.message.js` (formats the end message + transcript text, pure)
- Modify: `server/src/services/calls/call.service.js` (create notes with `{devices, toCall, toSocket, now, arm, disarm, summariser, onFinished}`; `forget(callId)` → `notes.finish(callId)`; `extras`-like `onLeft` untouched; expose `setNotes`, `addNoteLines`, `syncNotes`), `server/src/sockets/calls.socket.js` (relay the three events), `server/src/server.js` (pass `summariser: createSummariser(config.notes)` + `uploadsDir`)
- Test: `server/test/call-notes.test.js`, `server/test/call-notes-message.test.js`

**Interfaces:**
- Consumes: Task 1 `createSummariser`.
- Produces (call service): `setNotes({callId, userId, socketId, on})`, `addNoteLines({callId, userId, socketId, lines})`, `syncNotes({callId, userId, socketId})` — all return booleans, never throw.
- `call.notes.js`: `createCallNotes(deps) → { set, addLines, sync, finish(callId), names }`. Per call state `{ on, by, since, lines:[{userId, name, text, at}], notes, dirty, inFlight, timer, full }`. User names: taken from `listParticipants` once per call on first use (cached, refreshed when an unknown id appears).
- `finish(callId)` (call over or Notes switched off): clears timer, waits for in-flight summary, runs one final summary if lines exist, then calls `onFinished({ callId, channelId, byUserId, startedAt, lines, notes })` exactly once; state deleted.
- `onFinished` (in call.service.js): `postFiles({db, uploadsDir}, { channelId, userId: byUserId, content: formatNotesMessage(...), files:[transcriptFile] })` then `toChannel(channelId, 'new_message', ...)`; failures logged.
- `notes.message.js`: `formatNotesMessage({ notes, names, startedAt }) → string` (heading per Global Constraints, then `**Summary**`, `**Action items**` as `- Owner: task`, `**Decisions**`, `**Key points**`; empty sections left out; notes null ⇒ `Summary not available — the transcript is attached.`), `transcriptText(lines) → string` (`[HH:MM:SS] Name: text` per line), `transcriptFileName(date)`.

- [ ] Step 1: tests (fake timers, fake summariser, fake emit): `anyone in the call can switch on; everyone gets call_notes_state`; `lines from another socket are dropped`; `lines while off are dropped`; `caps: 10 per event, 500 chars, 3000 per call`; `each line is broadcast as call_notes_line`; `summary runs every 60s only when dirty, one in flight`; `sync sends state + notes + last 50 lines to the asking device only`; `switching off posts once`; `call end during summary posts once`; `final post without summary` (summariser returns null); `unavailable summariser: set refused, state.available false`; message formatting tests incl. empty sections.
- [ ] Step 2: run both test files → FAIL.
- [ ] Step 3: implement; wire into call.service.js, socket, server.js.
- [ ] Step 4: run `cd server && npm test` → all PASS (existing 400+ untouched). Step 5: commit.

### Task 3: Browser transcription

**Files:**
- Modify: `web/src/services/dictation.ts` (constructor option `maxMs = DICTATION_MAX_MS`; `Infinity` allowed)
- Create: `web/src/services/callTranscriber.ts`
- Test: `web/test/callTranscriber.test.ts`, extend `web/test/dictation.test.ts` (`maxMs Infinity keeps restarting`)

**Interfaces:**
- Produces: `class CallTranscriber { constructor(send: (lines: Array<{text:string; at:number}>) => void, opts?: { make?, now?, timers?, flushMs = 2000 }); setActive(active: boolean): void; dispose(): void; readonly supported: boolean }`. `setActive(true)` starts a `Dictation` with `maxMs: Infinity`, `setActive(false)` stops it and flushes. Final text pieces are queued with their time and flushed every `flushMs` in batches of ≤ 10; empty/whitespace pieces dropped.
- The provider calls `setActive(notesOn && inCall && !muted)`.

- [ ] Step 1: tests with a fake recognition: `transcriberRunsOnlyWhenUnmuted` (setActive false → recognition stopped, no further sends); `finals batched every 2s, max 10`; `interim text never sent`; `unsupported browser: supported false, no throw`.
- [ ] Step 2: `cd web && node --experimental-strip-types --test test/callTranscriber.test.ts test/dictation.test.ts` → FAIL.
- [ ] Step 3: implement. Step 4: PASS. Step 5: commit.

### Task 4: Notes state + UI

**Files:**
- Create: `web/src/context/CallNotesProvider.tsx` (+ `useCallNotes()`), `web/src/components/calls/CallNotesPanel.tsx`, `web/src/utils/callNotes.ts` (pure reducer for the socket events)
- Modify: `web/src/App.tsx` (wrap `<CallScreen />` area in `<CallNotesProvider socket={socket}>` inside `CallProvider`), `web/src/components/calls/CallScreen.tsx` (NOTES pill next to REC, panel toggle, toast), `web/src/components/calls/CallDock.tsx` (optional `notes?: { on: boolean; onToggle: () => void; allowed: boolean }` button, icon `NotebookPen`, label `Notes`), `web/src/styles/calls.css`
- Test: `web/test/callNotes.test.ts`

**Interfaces:**
- Consumes: Task 3 `CallTranscriber`; socket events from Global Constraints; `useCall()` → `call.callId`, `call.phase`, `snapshot.muted`.
- Produces: `useCallNotes() → { on, by, byName, available, notes: Notes|null, lines: Line[] (last 200), panelOpen, setPanelOpen, toggle(), transcribing: boolean, unsupported: boolean }`.
- `utils/callNotes.ts`: `notesReducer(state, event)` handling `state | line | update | reset`; keeps ≤ 200 lines; ignores events for another call id.
- On `phase === 'in-call'` with a new callId: emit `call_notes_sync`. On call end: reset.
- Panel (right side of stage, closable): Summary, Action items (owner bold), Decisions, Key points, then "Live transcript" (newest at bottom, auto-scroll only when already at bottom). When `unsupported`: line `Your browser cannot transcribe speech (use Chrome or Edge). Others' speech is still written down.`

- [ ] Step 1: reducer tests: `ignores other call`; `keeps last 200 lines`; `update replaces notes`; `state off keeps notes visible until reset`.
- [ ] Step 2: FAIL. Step 3: implement provider, panel, dock button, pill, toast, CSS (dark stage tokens).
- [ ] Step 4: `cd web && npm test && npm run build` → PASS and type-check clean. Step 5: commit.

### Task 5: Full-screen share keeps the controls

**Files:**
- Modify: `web/src/components/calls/RemoteScreen.tsx` (prop `onFullScreen?: () => void`; button and double-click call it, falling back to the video's own fullscreen when absent; icon switches to `Minimize` while `document.fullscreenElement` is set), `web/src/components/calls/CallScreen.tsx` (ref on the `.callov` section; `toggleFullScreen()` = `section.requestFullscreen()` / `document.exitFullscreen()`; track `fullscreenchange` → class `is-full`), `web/src/styles/calls.css` (`.callov.is-full`: hide `.c-top`/`.c-notes`, stage fills height, `.c-strip` stays as a row of people with mute icons, dock stays visible)
- Test: extend `web/test/callScreen.test.ts` (`fullscreen targets the call screen, not the video`) — if the existing test style cannot render components, put the decision in a pure helper `fullScreenTarget(section, video)` in `web/src/utils/fullScreen.ts` and test that.

- [ ] Step 1: failing test. Step 2: FAIL. Step 3: implement. Step 4: PASS + build.
- [ ] Step 5: Browser check on the local test server (`node server/dev/local.mjs`, two tabs): share a screen, Full screen → dock with Mute visible and works, people strip visible, Escape returns; Notes on → pill + toast in both tabs; lines appear; summary appears (with real key) ; end call → message + transcript file in the conversation. Run existing `server/dev/e2e/browser-calls.cjs` to prove calls unchanged.
- [ ] Step 6: docs — `Memory.md` entry, `Phases.md` row, `deploy/env.example` (OLLAMA_URL, OLLAMA_API_KEY, CHAT_NOTES_MODEL, CHAT_CALL_NOTES), Rules.md 2.2 note. Commit, push branch, open PR (owner merges).
