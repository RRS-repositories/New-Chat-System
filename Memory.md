# Memory

The running record of this project. **Read this first in every new session**, then `Phases.md`.
Update it after every piece of finished work. Newest entries go at the top of the log.

---

## Where we are right now

| Item | State |
|---|---|
| **Current phase** | **Phase 9 — the new design and call features from the owner's `Updates/` file**: all ten sections built, then **deployed to chat2 on 5 Oct 2026, 16:56** on the owner's word ("push on prod"). Waiting for the owner to try it on chat2 and on real phones. Before it: Phase 8 (the CRM's automatic messages) needs his decisions; Phase 4 has one step left; Phase 6 waits for the router rules. |
| **Waiting to be deployed** | Nothing. chat2 runs commit `2fbcf4d` (deployed 6 Oct 2026, 15:00). All seven database files are applied. The Set password button works once CRM pull request #734 is merged and deployed. |
| **This repository** | Holds the whole chat system, in the folder structure from `Architecture.md`. All tests pass from here. |
| **Live site (chat2)** | Runs from `/opt/chat` (this repository) since 1 Oct 2026. Deploy with `/opt/chat/deploy/deploy.sh`. The old `chat-server/` and `chat-ui/` folders are still in `/opt/crm` until the CRM clean-up is finished; nothing uses them. |

## Where things are

### Server (`server/`)

| Folder | What is in it |
|---|---|
| `main.js` | Starts the server. |
| `src/app.js`, `src/server.js` | Wire the pieces together (which routes exist, in what order). |
| `src/config/` | Reads the environment settings. The only place that does. |
| `src/routes/` | One file per area. Each line maps an address to a controller. No logic. |
| `src/controllers/` | One file per area. Reads the request, calls services or models, sends the reply. |
| `src/services/` | The rules: who may post, who may share a channel, access changes, calls, notifications, presence, digest, file storage, sign-in forwarding, session check. |
| `src/models/` | Every database query. One file per table or topic. **No query lives anywhere else.** |
| `src/middleware/` | Sign-in check, Management-only check, the one error handler, rate limits. |
| `src/sockets/` | Live events: presence, typing, read receipts, call signalling. |
| `src/utils/` | Small pure helpers: ids, file names, validators, mention parsing, message cleaning. |
| `migrations/` | The four database files for the `chat` schema, and `apply.mjs`, which applies them (dry run unless `--commit`). |
| `test/` | Automated tests. |
| `dev/local.mjs`, `dev/e2e/` | The local test server and the end-to-end and browser checks. |

### Deploy (`deploy/`)

| File | What it is |
|---|---|
| `deploy.sh` | The deploy script for the server. Pulls `main`, does only what the change needs, checks the chat answers. |
| `ecosystem.config.cjs` | The pm2 settings for the `chat-server` process. |
| `SERVER.md` | Where everything is on the server, how to deploy, how to apply database changes, how to install on a new server. |
| `rehearse.sh` | Tests `deploy.sh` and `make-env.sh` on a developer PC with stand-ins for pm2, npm and curl. |
| `env.example` | Every setting name the chat reads. No values. |
| `make-env.sh` | Builds the chat's own settings file on the server from the CRM's. |

### Web app (`web/src/`)

| Folder | What is in it |
|---|---|
| `main.tsx`, `App.tsx` | Start-up, sign-in gate, the list of pages. |
| `pages/` | Whole screens: sign-in, chat, admin people, one person's access, restrictions, direct-message redirect. |
| `components/` | Reusable pieces, grouped by area: `layout/`, `channel/`, `messages/`, `dialogs/`, `calls/`, `admin/`, `common/`. |
| `context/` | Shared state: chat (`ChatProvider`, `chatContext`, `chatReducer`), calls (`CallProvider`, `callContext`, `callState`), sign-out. |
| `hooks/` | Reusable screen logic. `hooks/actions/` holds the chat actions, grouped: channels, reading, writing, people. |
| `services/` | **Every call to the server**: `chatApi`, `callApi`, `authApi`, `apiClient`, `socket`, `push`, plus `callManager` (the browser-to-browser call engine), `media`, `session`. |
| `utils/` | Pure helpers: formatting, mentions, notification rules, presence, access, sound. |
| `types/` | Shared TypeScript types. |
| `config/` | Constants and the app's addresses (`routes.ts`). |
| `styles/` | CSS, one file per area. `tokens.css` holds every colour and size. `theme.css` is applied last. |

**Rule kept everywhere:** screens and hooks never call the server directly. They go through `services/`.

## How to run and test (on the developer's PC)

```
# one-time setup
cd server && npm ci
cd ../web && npm ci && npm run build

# automated tests
cd server && npm test                    # 368 tests
cd web && npm test && npx tsc --noEmit   # 107 tests + type check

# local chat in a browser
node server/dev/local.mjs                # http://localhost:5021
# sign in as m@x (Management), a@x, b@x, c@x, dee@x, eli@x or fay@x — password: local

# end-to-end checks (start the local chat first; restart it between scripts for a clean database)
node server/dev/e2e/api-smoke.mjs        # 13 checks
node server/dev/e2e/browser-notify.cjs   # 10 checks
node server/dev/e2e/browser-calls.cjs    # 14 checks
node server/dev/e2e/browser-polish.cjs   # 5 checks
node server/dev/e2e/browser-admin.cjs    # 7 checks
node server/dev/e2e/browser-host.cjs     # 16 checks: search, own-screen preview, call host controls
node server/dev/e2e/browser-features.cjs # 12 checks: links, formatting, channel rename/leave/archive
node server/dev/e2e/browser-pill.cjs     # 8 checks: dragging the minimised call pill
node server/dev/e2e/browser-viewer.cjs   # 8 checks: the picture viewer (fit, zoom, download)
node server/dev/e2e/browser-voice.cjs    # 12 checks: dictation and voice notes in the composer
node server/dev/e2e/browser-delete.cjs   # 4 checks: only the named people (Meg here) see and can use Delete channel
node server/dev/e2e/browser-real-share.cjs  # a call sharing the PC's real screen (opens a window)

# Speed with heavy data (start the local chat with SEED_HEAVY=1 first; loading takes about 20 seconds):
#   SEED_HEAVY=1 node server/dev/local.mjs
node server/dev/e2e/browser-perf.cjs     # 31 measurements, each with a limit

# the deploy script, rehearsed with stand-ins (nothing real is installed or restarted)
bash deploy/rehearse.sh                  # 51 checks

# formatting (settings in .prettierrc.json; run from the repository root)
npx prettier@3 --write "server/**/*.{js,mjs,cjs}" "web/src/**/*.{ts,tsx,css}" "web/test/**/*.ts"
```

The browser checks use the Microsoft Edge already installed on the PC.

## Decisions the owner has made

| Date | Decision |
|---|---|
| 30 Sep 2026 | Chat lives only on chat2. Not inside the CRM until the owner says it is finished. The CRM keeps Mattermost. |
| 30 Sep 2026 | No paid services. Self-hosted or free only. |
| 30 Sep 2026 | Test locally before anything goes to the server. |
| 30 Sep 2026 | Calls must be minimal, lightweight and decentralised. |
| 30 Sep 2026 | Keep the working process light; no long multi-agent pipelines. |
| 1 Oct 2026 | No camera video. |
| 1 Oct 2026 | CRM mount, Mattermost history import and phone install: later, on the owner's word. |
| 1 Oct 2026 | The chat gets its own repository (this one), run by `rules.txt`. |
| 1 Oct 2026 | Project documents approved. Phase order approved (reshape before the three new items). |
| 1 Oct 2026 | The GitHub repository stays public. |
| 1 Oct 2026 | The chat gets its own separate settings file on the server (not a link to the CRM's). |
| 1 Oct 2026 | Call host controls: a disconnected person can join back freely; a person the host removed sends a join request that the host accepts or refuses. |
| 1 Oct 2026 | Work in this repository goes straight to `main`: no branch, no pull request. Only the owner and the developer work here. Other repositories are unchanged. **Replaced 26 Oct 2026**, see below. |
| 26 Oct 2026 | Branch → pull request → **the owner merges** → the developer deploys `main`. No more pushing straight to `main`. |
| 1 Oct 2026 | **The chat must stay lightweight and lag-free**, however long the channels get and however large the files. Measure with heavy data before saying something is fast. |
| 1 Oct 2026 | To add: calls from outside the office, the CRM's automatic messages, clickable links, channel housekeeping, simple formatting. **Not** to add: "seen" marks, a mute-everyone button or host handover, an audit screen, Mattermost history import, install as an app, dark mode. |
| 5 Oct 2026 | **The `Updates/` file is the plan**: build all ten sections exactly as written. This reverses two choices of 1 Oct: dark mode is now wanted, and so is a stand-in host. Deploys restart the chat and end live calls, so the owner deploys off-hours; the developer does not deploy this by itself. |
| 3 Nov 2026 | **Only two people may delete a channel for good**: the owner (Brad Forbes) and Priyanshu Srivastava. Named by user id in `CHAT_CHANNEL_DELETERS` on the server, not by role. Everyone else, Management and IT included, archives. (After seven channels were deleted in one morning and had to be restored from the nightly backup.) |

## Blockers

- (Cleared 6 Oct 2026) Router port forwarding for calls from outside the office: 3478 UDP+TCP and 49160–51200 UDP to 192.168.1.58 are in place and proven.

## Things to know before changing code

- **Sign-in depends on the CRM.** The server forwards the email and password to the CRM and trusts its token. The shared secret and database settings come from an environment file, never from this repository.
- **`users.role` is a special database type.** Compare it with text only after casting (`u.role::text`). Forgetting this breaks every request on the real database. The tests use the same type, so they catch it.
- **The permission "Team chat (beta)"** is defined in the CRM's own database files, not here. Chat only reads it.
- **Calls are held in the server's memory** as well as the database. Run only one server process.
- **A call belongs to one browser tab per person.** Requests carry that tab's connection id.
- **The GitHub repository is public.** Anyone can read the code and these documents. Nothing secret is in it, and it must stay that way.
- **The chat has its own settings file on the server** (`/opt/chat/.env`, made by `deploy/make-env.sh`). The database settings and `SESSION_JWT_SECRET` in it must stay the same as the CRM's. See `deploy/SERVER.md`.
- **The `Tasks/` folder is not in git** (the repository is public and the notes there can describe security gaps). It lives only on the developer's PC.
- **A web-only deploy does not restart the chat**, so calls are not cut. A server-code deploy restarts it (a few seconds).
- **The CRM's `deploy.sh --all` restarts every pm2 process, chat included.**
- **Sign-in for a request goes through `sessionUser`** (`services/session.service.js`), not `loadSessionUser` directly: it applies the IP restriction and removes the list before the person is passed on.
- **A new allowed upload type needs a content check** in `utils/fileSignature.js`; a test fails if the two lists differ.
- **Deleting a channel is final and the files go at once.** Messages come back from the nightly database dump (`/data/backups`, 02:15; recipe in the log, 3 Nov 2026); attachments do not, because `/data/chat-uploads` is not backed up. Who may delete is the id list `CHAT_CHANNEL_DELETERS` in `/opt/chat/.env`; a change needs `pm2 restart chat-server`.
- **Tests build small apps from the route files** (`createXRoutes({ db, emit, … })`). Keep that factory shape: routes take their dependencies as arguments.
- **Dependencies added, with reasons:**
  - `playwright-core` (server, development only) — drives the real-browser checks using the installed Edge. No browser download.
  - Prettier is run with `npx` and is not installed in the project.

## Files that are still long, and why

These were left whole on purpose. Splitting them would mean passing a lot of shared state around, which is harder to follow than one focused file.

| File | Lines | Why it stays in one piece |
|---|---|---|
| `web/src/services/callManager.ts` | ~725 | One class that runs the browser-to-browser connections. Covered by 21 unit tests and the browser call checks. |
| `server/src/services/calls/call.service.js` | ~521 | The call lifecycle on the server, built around one set of timers and locks. Covered by the call service tests. |
| `web/src/context/chatReducer.ts` | ~467 | One pure function: every way the chat state can change. |
| `web/src/context/CallProvider.tsx` | ~394 | Start, join and leave share the same handful of working values. |

## Known small issues (also listed in `Phases.md`)

- Accepting the same call in two tabs at once can make both drop out.
- Signing out during a call is tidied up by the server after 10 seconds, not at once.
- A new restriction does not remove two people from a private channel they already share.
- `addRestriction` in `models/restrictions.model.js` still checks its own input. Moving those checks into `services/access.service.js` would complete the split.

---

## Log

### 22 Dec 2026 — Phase 11: live call notes and full-screen share controls (built, not deployed)
- **What the owner sees:** a **Take notes** button in the call dock. Anyone in the call can press it; everyone gets a NOTES pill and a message saying who switched it on. A notes panel (left of the stage) shows the summary, action items, decisions and key points, made by **Gemma 4** about once a minute, and the live transcript with names. When notes stop or the call ends, the notes are posted in the conversation with the full transcript attached as a text file.
- **Privacy:** each browser writes down only its own person, and only while they are unmuted. Audio never leaves the browser; only text reaches the server. Firefox cannot do speech-to-text (those people are told; others are still written down).
- **Full screen:** the Full screen button now fills the monitor with the whole call screen, so Mute, Leave, the other controls and the strip of people (with their mute icons) stay in view. Esc or the same button returns.
- **Load:** a few short text messages a minute per speaker and one request to Ollama a minute per call with notes on (about 1 second each); memory capped per call (3,000 lines). Nothing heavy runs on the server.
- **Where:** server `services/calls/call.notes.js` (in-memory notes, socket events `call_notes`, `call_notes_lines`, `call_notes_sync`), `notes.summariser.js` (Ollama), `notes.message.js` + `notes.post.js` (the posted message and transcript), wired in `call.service.js`, `sockets/calls.socket.js`, `server.js`, `config/index.js`. Web: `services/callTranscriber.ts` (reuses `Dictation`, which gained a `maxMs` option), `context/CallNotesProvider.tsx` + `callNotesContext.ts`, `utils/callNotes.ts`, `components/calls/CallNotesPanel.tsx`, `utils/fullScreen.ts`, changes in `CallScreen.tsx`, `CallDock.tsx`, `RemoteScreen.tsx`, `App.tsx`, `styles/calls.css`.
- **Settings:** `OLLAMA_URL`, `OLLAMA_API_KEY` (same as the CRM), `CHAT_NOTES_MODEL` (default `gemma4:31b`), `CHAT_CALL_NOTES=false` turns it off. No key = no button. No database change. No new library.
- **Checked:** server tests 584/584, web tests 304/304, type check and build clean; new browser check `server/dev/e2e/browser-notes.cjs` 6/6 against real Gemma 4 (start with `OLLAMA_API_KEY=… NOTES_EVERY_MS=5000 node server/dev/local.mjs`); existing browser checks calls 17/17, call screen 11/11, recording 4/4, host 16/16. Not tested: real speech recognition (headless browsers have none; a stand-in was used) and real phones.
- **After review (same day):** notes pause while breakout groups are open (groups never read each other); sentences still on their way when notes stop or the call ends are kept for 3 s before posting; after a reconnect the server sends the notes state to the re-joined device; the notes message is posted as the call's starter when the person who switched notes on is not in the conversation; full screen ends when the share ends; voice typing in the message box takes priority over notes listening (the browser can only listen once). A hook placed after an early return crashed the call screen in the browser checks and was moved before release: always run the call browser checks after touching `CallScreen.tsx`. Re-checked: server 587/587, web 305/305, browser checks notes, calls 17/17, call screen 11/11, breakouts 7/7, voice 12/12, recording 4/4, host 16/16.
- **Rules.md 2.2** records the owner's exception for Gemma 4 on the existing Ollama account. Ollama usage counts towards the same weekly limit as the CRM's AI workers.


### 17 Nov 2026 — Debt Agent posts as itself
The CRM's Debt Agent (debt group handoffs and the 8pm report) posted through Sarah's key, so staff read
its messages as Sarah's. A third bot in requireBotKey: CHAT_DEBT_AGENT_KEY / CHAT_DEBT_AGENT_USER_ID (CRM user
"Debt Agent"), no buttons. Off until both are set. Tests in bot-post.test.js (+4).

### 16 Nov 2026 — Phase 10: Eleanor COMP, the compliance bot (built, not deployed)
The CRM's Compliance Manager needs its own bot with buttons. `requireBotKey` now takes a list of bots
(Sarah: `CHAT_BOT_KEY` / `CHAT_BOT_USER_ID`; Eleanor: `CHAT_ELEANOR_KEY` / `CHAT_ELEANOR_USER_ID`) and the key
used decides who posts. Only Eleanor may send `actions` ([{ label, action, ref }], action accept / reject /
show_me / confirm, ref `F12` or `T5`, at most six; `cleanActions` in `bot.service.js`); they are stored as
`metadata.kind = 'bot_actions'` and drawn by `BotActions.tsx`. A press (`POST /api/chat/messages/:id/action`)
and a message typed into a DM with Eleanor (500 characters at most) go to the CRM's
`/api/compliance/chat/event`, signed with `COMPLIANCE_CHAT_WEBHOOK_SECRET` (`crmEvents.service.js`,
`eleanor.service.js`). A reply never holds up the send. Everything is off until those settings are set.
Tests `eleanor-bot.test.js` (+15).

### 6 Nov 2026 — a pasted table no longer swallows the words around it
The owner pasted a note (a sentence, a claims table, a warning under it) and only the table was sent. The paste
handler took the clipboard's HTML, kept its first `<table>` and dropped everything else. Now `tablesInText`
(`utils/tablePaste.ts`) works from the plain text: each block of two or more tab-separated lines becomes a Markdown
table, every other line stays word for word, and a blank line is put either side of a table that sits right
against a sentence so the parser still draws it as a table. A paste that is nothing but a table behaves as before.
Checked in Edge with the owner's note dispatched as a real paste event (both flavours). Tests `tablePaste.test.ts`
(+3). Web only.

### 4 Nov 2026 — emoji in message text drawn big
After the picker change the owner sent a screenshot of a 👍 posted as a message: "its still very small". That is
message text, drawn at 14 px like words. Now `emojiOnlyCount` (`utils/emojiText.ts`, grapheme-based) marks a message
that is only emoji: one to three at 44 px, four to eight at 30 px (`msg-text.jumbo[.many]` in `Message.tsx`); nine or
more stay ordinary. An emoji among words is wrapped by `RichText.tsx` in `span.emo` at 1.3× (18 px). Checked in Edge:
a lone 👍, three 🎉, six 👍, a family/flag/skin-tone line, and words with 👏 🚀. Tests `emojiText.test.ts`. Web only.

### 4 Nov 2026 — bigger emoji, and more of them
The owner: "make the EMOJI's double its size cant see, and add some more". The picker (`EmojiPicker.tsx`, used for
reactions and the composer) now shows 76 emoji from `utils/emojiSet.ts` (the twelve usual ones first, then faces,
hands, things, marks) at 38 px in 58 px round buttons, six to a row, scrolling inside a 340 px box; on a phone it
takes 92 % of the width. The reaction chips under a message went from 13 px to 20 px, since those were the emoji
nobody could make out. Checked in a real Edge at desktop and phone width (screenshots, not kept). Test
`emojiSet.test.ts`: each one once, each a single emoji, the usual ones first. Web-only: a deploy does not restart the
chat.

### 3 Nov 2026 — code files can be shared
The owner asked why a `.jsx` file could not be sent. Code was never on the allowed list (the 23 Oct note kept
scripts out). Now `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.tsx` and `.css` are allowed as plain text, handled like a
web page: content checked for binary bytes, stored under their own text types, always downloaded as plain bytes with
`attachment`, never served as code. The name decides the type for these (`CODE_BY_EXTENSION` in the upload service),
because browsers label them inconsistently (`.ts` even comes as an MPEG video stream). `.ps1`, `.bat`, `.sh`, `.exe`
stay refused. Tests: server files (five names and labels, the download headers, a program wearing `.js`), web files.
Pull request opened for the owner; the owner was told that Windows runs a double-clicked `.js`.

### 3 Nov 2026 — eight channels deleted and restored; delete is now for two named people
The owner saw far fewer channels than before. `chat.audit_log` had the answer: Prinal Reddy (Management) used the
permanent delete on seven private channels between 08:56 and 10:11 (SALES, PAYMENTS DEPT, DEBT, SALES TRAINING,
OFFERS, ESCALATION EMAIL, ClientPortalEscalations), and Priyanshu Srivastava had deleted FOS TEAM 1 the evening
before. On the owner's word all eight were restored from the nightly dumps: a safety `pg_dump` first, the dump loaded
into a scratch database (`cat dump | sudo -u postgres pg_restore -n chat --section=pre-data --section=data`: the
postgres user cannot read `/var/backups`, and `-n chat` does not create the schema), the rows for those channel ids
copied into a staging schema in the live database, then one transaction put back channels, members, blocks, 17,390
messages (threads linked after the insert; `content_search` is generated, never in a column list), mentions,
reactions, calls and an audit row `channel.restore`. Lost for good: 385 attached files (deleted from disk at once,
and the uploads folder is not backed up) and whatever was posted between 02:15 and the deletion; a message that had a
file keeps its words plus "📎 <names> (file lost when the channel was deleted, 3 Nov 2026)". Open tabs had to reload
to rejoin the rooms. The owner then renamed ESCALATION EMAIL to ESCALATION (done directly, as the app's rename does:
shown name only, audit `channel.rename`). **Code:** permanent delete is no longer a role. `CHAT_CHANNEL_DELETERS`
(user ids) names who may; `canDeleteChannels` (channels service) is the one check, `DELETE /channels/:id` refuses
everyone else with "Only the people the owner named can delete a channel. Archive it instead.", `GET /users/me`
carries `canDeleteChannels`, and the web asks it once per sign-in (ChatProvider) and shows the Delete button only on
a yes. Management and IT keep everything else. The server needs the line `CHAT_CHANNEL_DELETERS=470,68` in
`/opt/chat/.env` (the owner and Priyanshu Srivastava) when this is deployed. Tests: config, housekeeping (a Sales
person on the list deletes; a Management person off it is refused), web helper. Pull request opened for the owner.

### 2 Nov 2026 — the private-channel refusal names the people
The owner could not add Soham Jambhe to #DEBT: "Some of these people cannot share a private channel", with no word
on who or why. Cause, found in the database: Jerusha Nair set `all` restrictions between Soham and about twenty agents
on 12–26 Oct 2026, and one of them (Shiksha Kathy Naidoo) is in #DEBT. On the owner's word Soham was added directly
(`chat.channel_members`, with an audit row); the restriction with Shiksha stands, so the two now share that one channel
(the documented known gap). Code: `blockedPairDetails` in the restrictions model returns names, who set it and when;
`shareRefusal` in the channels service turns the offending pairs into the message (two pairs shown, the rest counted,
"You and …" for the person asking, the old sentence when names are unknown, "Management can lift this under Admin →
Restrictions" at the end). Tests updated. Pull request opened for the owner to merge.

### 2 Nov 2026 — dictation and voice notes in the composer
The owner asked for two buttons just left of Emoji: speech to text, and a voice recorder, "very good, tested and
reverse engineered". **Dictation** uses the browser's own SpeechRecognition (`services/dictation.ts`; Chrome, Edge,
Safari; Firefox has none and the button is shown off with the reason). Pure text rules in `utils/speechText.ts`: results
split into settled and guessed words, spoken marks ("full stop", "comma", "question mark", "exclamation mark", "new
line", "new paragraph"), typist spacing, a capital after a sentence, and the dictated span kept as a range so typed text
around it stays. The browser ends recognition after a silence or about a minute: it is restarted at once while wanted,
ceiling ten minutes. Hidden under 480 px (phone keyboards dictate). Note for the owner: the sound goes to the browser
maker's speech service (Google for Chrome, Microsoft for Edge), not through our server; nothing is paid for.
**Voice notes** record the microphone with MediaRecorder (`services/voiceNote.ts`: Opus/WebM, M4A on Safari, 32 kbit/s,
ten-minute ceiling, a Web Audio analyser for the live level), driven by `hooks/useVoiceNote.ts` (asking → recording →
preview → sending; discard at any point lets the microphone go, also while the permission prompt is up) and drawn by
`components/messages/VoiceNoteBar.tsx` (red dot, clock, nine sound bars moved from a requestAnimationFrame loop, Stop,
Discard, Send; Escape discards). Sent through the ordinary upload with the typed text as caption; the card says "Voice
note" (`fileKind`). Nothing changed on the server. Tests: 30 new unit tests (speechText, dictation against a stand-in
recognition, voiceNote against stand-in microphone and recorder) and `browser-voice.cjs` (12 checks in a real Edge; the
recognition is a stand-in put in the page because a fake microphone cannot be understood, the voice note is recorded for
real from Edge's fake microphone, which beeps once a second, and played back by the other person). Two things learned:
Node's strip-types mode refuses TypeScript parameter properties in tests, and a regex written through a shell heredoc
loses its backslashes (write such files with the editor, not a heredoc). Pull request opened for the owner to merge.

### 2 Nov 2026 — "Something went wrong" when creating a channel whose name exists
The owner could not create "ADMIN TRAINING": the log showed the unique `(workspace_id, name)` constraint on
`chat.channels` refusing the slug `admin-training`, which an earlier channel (live or archived; archived rows kept
their slug) still held, and the raw database error came out as a 500 "Something went wrong". Now `createChannel`
looks the slug up first: held by an archived channel, the archived row is renamed to `<slug>--archived-<8 chars of
its id>` (display name kept; nobody sees archived rows) and the new channel takes the name; held by a live channel,
409 `name_taken` with a message saying where it is (public: Browse channels; private: choose another name; or you
are already in it). A clash the look-up missed (two creates at the same moment) is caught on the insert and answered
the same way. The web dialog already shows the server's message. Tests: stub (repo-channels), real app on PGlite
(routes-channel-housekeeping). Pull request opened for the owner to merge.

### 30 Oct 2026 — HTML files can be sent
The owner asked for HTML files to be allowed as attachments. Added `text/html` to the allowlist in
`server/src/services/files/storage.js`, to the content checks (text: no binary bytes) and to the name-to-type map for
browsers that send a page untyped (`.html`, `.htm`); the web app accepts both endings and calls them "Web page". The one
safety point: a page served from the chat's own address would run its scripts with the chat's sign-in token in reach, so
the download route serves `text/html` as `application/octet-stream`, the way it already does SVG (`NEVER_INLINE` in
`server/src/controllers/files.controller.js`). The web app never shows a page in place; the card offers the download.
Tests and docs updated. Pull request opened for the owner to merge.

### 29 Oct 2026 — messages up to 20,000 characters
The owner said 4,000 characters a message was too few and asked for 20,000. One constant, `MAX_MESSAGE_LENGTH` in
`server/src/utils/sanitize.js`, is the whole limit: the web app has no count of its own and shows the server's "Message
is over 20000 characters" if a message is longer. The JSON body limit in `server/src/app.js` goes from 64 KB to 256 KB
with it, because 20,000 characters of a non-Latin script is about 60 KB before JSON escaping and would otherwise have
been refused with an unhelpful error. The `messages.content` column is TEXT, so the database needs nothing. The
Mattermost import cuts at the same constant. Tests, IMPLEMENTATION.md and the limits table updated. Pull request
opened for the owner to merge.

### 29 Oct 2026 — files up to 50 MB
The owner asked what the file limit was (20 MB, 5 files a message) and first said "take it to 50GB". Three facts
against that: Cloudflare, which chat2 is behind, takes at most 100 MB in one request on any plan short of Enterprise
(bigger needs chunked uploads, a new system); the server holds each upload in memory (23 GB in the box, shared with
about sixty processes); the data disk has 604 GB free. Offered 50 MB today, 100 MB streamed to disk (a day), or
multi-gigabyte with chunking (days, planned first); he chose **50 MB**. Changed: `MAX_FILE_BYTES` in
`web/src/utils/files.ts` and `server/src/services/files/storage.js`, the two messages, the recording limit text (a
recording now runs to about 200 minutes), tests, docs. **On the server, not in the repository:** nginx's
`client_max_body_size` for the chat2 site goes from 25M to 60M at deploy time, or uploads over 25 MB are refused
before they reach the chat. Still 5 files a message. Pull request opened for the owner to merge.

### 28 Oct 2026 — the whiteboard gets text, a highlighter, shapes, redo and tool keys
The owner, with a screenshot of a board in a call: "add more things here, text, pencil likewise, for better user
benefits and use case". The host now has eight tools in a row on the left of the bar: pen, highlighter (wide,
see-through, drawn over ink), eraser, text, line, arrow, rectangle, ellipse; eight colours (blue, yellow and red
added) and the three thicknesses; undo, **redo** and clear; the hand and the zoom as before. Text: click where the
words go, type in a box in the colour and size they will have, Enter keeps them (Shift + Enter for a new line, Escape
cancels, or click elsewhere). Shapes are dragged out corner to corner with a live outline, then sent whole. A letter
picks a tool (P H E T L A R O, V for the hand), Ctrl+Z takes back, Ctrl+Y or Ctrl+Shift+Z puts back; never while
typing. Only the host draws, as before; watchers' screens show every kind. The wire format is the same `stroke` with
two new optional fields, `kind` and `text`; the server accepts only the seven kinds, two corners for a shape, one point
and 1–500 characters for text, and lets no more points be added to a shape or text; old clients ignore nothing they
know. Where: `web/src/utils/boardTools.ts` (kinds, text sizes and cleaning, box and arrow-head geometry, the tool keys —
pure, tested), `services/whiteboard.ts` (`addShape`, `addText`, `redoMine`, `canRedo`; the pen's `eraser` flag became a
`tool`), `components/calls/WhiteboardView.tsx` (`drawStroke` for every kind, a second canvas for the shape being
dragged, the text box), `server/src/services/calls/call.board.js` (`KINDS`, `cleanText`). Checked: web 251 (13 new),
server 525 (3 new), type check and build clean, `browser-board.cjs` 12 of 12 in Edge (three new: text seen by everyone,
rectangle and arrow with undo and redo, the tool keys and Ctrl+Z). Pull request opened for the owner to merge.

### 27 Oct 2026 — the picture viewer: opens whole, zooms, downloads
The owner, with two screenshots: a picture opened in the viewer "gets zoomed a lot" (a tall screenshot ran off the
bottom of the window), and he wants a Download button on pictures. Cause: the 23 Oct enlargement (up to three times)
was capped against the window's width only, never its height. Now a picture opens WHOLE: a big one is shrunk to fit
the window both ways; a small one is enlarged to read, but at most twice and never past the window. From there:
+ and − buttons, the mouse wheel, the + and − keys, a percentage that resets on press, and a double-click to actual
size and back; zoomed past the window, it scrolls instead of being cut off. Download is in the viewer's toolbar and in
the corner of the preview in the feed (shows on hover; always on touch screens). Where: `web/src/utils/viewer.ts`
(`openingScale`, `zoomed`, `toggledScale` — pure, tested), `components/messages/Lightbox.tsx`, `FileAttachment.tsx`,
`messages.css`. Checked: web tests 238, type check and build clean, new `browser-viewer.cjs` 8 of 8 in Edge (a tall
picture fits, zoom in/out/reset/double-click, scrolling, Download from the viewer and from the feed save under the
file's name). Pull request opened for the owner to merge.


### 26 Oct 2026 — the minimised call pill can be dragged anywhere
The owner, with a screenshot: the small call pill in the bottom-right corner sat on top of the message box's Send
button, and he wants to put it wherever he likes. Press anywhere on the pill except its buttons and drag (mouse or
finger); it goes where it is let go, never past the edge of the window (8 px margin), is pulled back in when the
window shrinks, and the spot is remembered in the browser (`chat.callPill`) so it comes back there next time. A
small grip mark on its left shows it can be moved. Until someone moves it, it sits in the corner as before.
Where: `web/src/utils/pillPosition.ts` (clamp, threshold, remember — pure, tested), `web/src/hooks/useDraggablePill.ts`
(pointer events with capture, so the drag survives the pointer leaving the pill), four lines in `CallScreen.tsx`,
`.mini` in `calls.css`. Checked: 6 new web tests (233 in all), type check and build clean, new browser check
`browser-pill.cjs` 8 of 8 in Edge (drag, Send button clear, buttons still click, edges, resize, remembered, leave),
`browser-callscreen.cjs` still 11 of 11. First pushed straight to `main` (ea28a97) under the old rule, then reverted (c0b59e6) and reopened as a pull request at the owner's request: from now on he merges, then the developer deploys.

### 13 Oct 2026 — Documents: every file in one place
The owner asked for "a document button where all documents sent is seen at a single place". New `GET /api/chat/files`
(`listAllFilesForUser`) returns every file from the channels the asker is a MEMBER of, newest first, paged on
`(created_at, id)` so two uploads in the same moment cannot hide each other, with an optional name search passed as a
parameter. Membership is enforced inside the query — there is no single channel to check first, and without it that one
endpoint would hand every file in the firm to anybody signed in; a test reintroduces the bug to prove the guard.
A direct message is labelled "Direct message", never the other person's name. The screen is `DocumentsPanel.tsx`,
opened from a Documents button beside Search in the sidebar, sharing the search panel's shell so it looks the same.
11 server tests, 529 in total, web type check and build clean.

SEARCH ALREADY EXISTED and was not rebuilt: sidebar button, or Ctrl K / ⌘K (`SearchPanel.tsx`, Phases 5 and 7).


### 12 Oct 2026 — Phase 8 step 2: the CRM now sends its automatic messages to both systems
All 22 senders in the CRM are wired, about 150 call sites, across five pull requests (#989, #990, #995,
#996, #997, #998). Each sender gained one line rather than each call site being rewritten; the email worker's
31 inline posts changed by a single token (`fetch` → `fetchWebhookAndMirror`). `lib/chat-mirror.js` maps each
Mattermost channel — by id, by name, or by the name of the webhook setting when a sender names no channel at
all — onto the twelve departments; an unmapped channel sends NOTHING rather than guessing. Cards are rendered
to text. CommonJS callers go through `lib/chat-mirror.cjs`, shell jobs through `scripts/chat-post.sh`. In every
sender the mirror comes BEFORE the "is Mattermost configured" check, so it survives Mattermost being switched
off; there is a test per sender, each verified by putting the bug back.

Deployed to /opt/crm (f6cbade8) on 12 Oct and switched on: `CHAT_MIRROR_ENABLED=true`, key matching
`/opt/chat/.env`. Automatic messages now arrive in Mattermost AND in chat2 as **Sarah Bot** (user 520, an
account with no usable password). Nothing was taken away from Mattermost.

NOT DONE, and Mattermost cannot be switched off until it is: sign-in, presence sync and the FOS hub bridge
still depend on Mattermost. The survey always listed those as a separate job from the messages.

Next: step 3 — compare the two systems channel by channel for a week, then stop the Mattermost half.


### 12 Oct 2026 — the web app could not build: a prop that was never declared
`main.tsx` has passed a `note` to `LoginPage` since `6b80071` (embedded mode), but `LoginPage` never declared it,
so `tsc --noEmit` failed and `deploy.sh` stopped before building. It went unnoticed because the deploy before it
changed only CSS and took the lighter path. `LoginPage` now takes `note?: string` and shows it in place of the
standing line, which is what the embedded sign-in was meant to say all along. Same commit as the missing
stylesheet.


### 12 Oct 2026 — Phase 8 step 1: a way in for the CRM's automatic messages
The owner: "move automated messages in chat 2". Step 1 of the Phase 8 plan is built: `POST /api/chat/bot/post`,
outside the session gate, with its own key in `x-chat-bot-key` (`CHAT_BOT_KEY`) and its own account
(`CHAT_BOT_USER_ID`). It takes a channel **by name** — not an id, since ids change and the CRM's ~150 call sites
can only sensibly carry a name — matched ignoring case, spaces, hyphens and underscores, or an `email` for a direct
message. A card becomes text (bold title, body, fields as lines); this chat has no coloured attachments and
inventing one would mean a screen change for 13 call sites. A name that matches nothing is refused, never
re-pointed at another channel. `GET /api/chat/bot/target` checks a name without posting. Unset key or unset
account = the route answers 503, so it is closed until switched on. 16 tests; both guards checked by
reintroducing the bug. Nothing in the CRM calls it yet — that is step 2.


### 12 Oct 2026 — chat2 was serving no styling at all
The owner sent a screenshot of chat2 as bare unstyled HTML. Cause: `web/src/styles/index.css` had the
`.embed-wait` rule **above** its eleven `@import` lines, added by `6b80071` (embedded mode). CSS ignores an
`@import` that comes after a style rule, so every stylesheet was dropped at build time and the bundle fell to
2,147 bytes — only the font faces. The rule now sits below the imports, with a note saying why. The built
stylesheet goes back to 74,741 bytes. Nothing else changed. Deployed.


### 23 Oct 2026 — Management and IT delete anyone's message
The owner: "let Management and IT can delete anyone's message". The server already let Management (not IT) and channel owners/admins; now Management and IT everywhere, and the ⋯ menu shows "Delete their message" to a moderator with a confirmation. Deployed.

### 23 Oct 2026 — .env and other text files can be shared
The owner pasted ".env: this file type is not allowed". Settings, log and data files (.env, .log, .ini, .cfg, .conf, .toml, .sql, .yml, .json, .xml) are now allowed as plain text, with the no-binary check; scripts and programs stay refused. Deployed.

### 23 Oct 2026 — pictures shown too small
The owner: "many times image is not visible", with a screenshot of the viewer showing a tiny picture. Reproduced locally: a big picture fills the viewer, but a small one (a cropped screenshot) was shown at its natural size, unreadable; the feed preview was 200 px. Now: small pictures are scaled up in the viewer (up to three times, never past the window), previews are up to 420 px (thumbnails made at 480 px from now on), and a failed fetch says so. Deployed.

### 22 Oct 2026 — short names everywhere; no email on the person card
The owner: show only the first name and the initial of the second ("Sayed Mohammad" = "Sayed M.") and remove the email display. First done on the call tiles; he said "i still see full names", so it now applies everywhere a person is shown in the chat (messages, sidebar, titles, person card, replies, pins, search hits, members, files, typing, calls). Pickers, Admin pages and mentions keep full names so people can still be told apart. The email line added to the person card on 15 Oct is gone. The browser checks that looked for "Ann Agent" in displayed text now look for "Ann A.". Deployed.

### 19 Oct 2026 — who is the host
The owner could not tell who the host was while a screen was shared: the " · host" tag sat after the name and long names cut it off. Now a crown badge on the host's tile and "Host: Name" in the header line. Deployed.

### 16 Oct 2026 — copy a message
The owner asked for a copy button on a message. The ⋯ menu now appears on every message (it was only on your own) with "Copy text"; Edit and Delete stay for your own. Deployed.

### 16 Oct 2026 — people in other apps showed Offline; newest direct message on top
The owner: people who keep the chat open but work in VS Code, Office or Outlook show Offline after a while, and a new direct message does not move its sender to the top of Direct messages. Found: the online snapshot listed away people only under `away` and the web app counted only `online` as connected, so every minute's refresh turned Away into Offline (fixed on both sides); on top of that Chromium freezes background tabs, so the page now holds a Web Lock, and the Socket.IO ping timeout is 60 s. Direct messages are now always newest first (no hand-arranging in that section). Deployed.

### 16 Oct 2026 — Markdown uploads; times on the reader's own clock
The owner could not attach a `.md` file ("this file type is not allowed"); `.md` is now allowed in the web list and on the server, with the type taken from the name when a Windows browser sends none (the no-binary-bytes content check still applies). He also said people in other countries are confused by UK times: all times and dates in the web app now follow the device's own time zone, with the zone named on the message-time tooltip. Deployed.

### 15 Oct 2026 — email on the person card
The owner asked for the email address on the person card. It is a plain line directly under the role (he said "simple": not a link). The people list already carried the email. Deploy: the first commit's browser check lived under server/, which made deploy.sh restart the chat; the script now ignores server/dev and server/test when deciding on a restart, so a web-only change can go out during a call.

### 15 Oct 2026 — a choice of ringtones, and a volume
The owner asked for a better ringtone or a page to pick one; of five synthesised tones he kept only the classic and supplied three recorded rings from his Downloads (freesound/Pixabay, royalty-free). Settings now has a dropdown of three (Classic phone + two recordings, normalised loud in `web/public/sounds/`; the rotary one was dropped on his word the same morning), a Play button, and a Ring volume slider, full by default; chosen per device. Deployed.

### 15 Oct 2026 — sidebar filter box; mark a whole section read
The owner asked for a search bar on the left panel for people and channels, and a mark-as-read for Channels, Favourites or Direct messages as a whole. Done: a filter box under the brand (type to narrow, Enter opens the best match), and a ✓✓ on each section header while it has unread rows. Deployed.

### 15 Oct 2026 — minimise while calling
The owner: the caller is stuck on the "Calling…" screen until they cancel or the other side answers. A Minimise button on that screen now drops it to the small call bar (which says "Calling…"), so the caller can carry on chatting while it rings. Deployed.

### 15 Oct 2026 — calls reach people in another tab or app; louder ring; microphone asked up front
The owner: people in another tab or another app do not get the call box, and the ring is too quiet. Done: the ring is a loud telephone ring (two tones, two bursts every 2 s, near full volume — the old two beeps at gain 0.08 were inaudible); a ring not being looked at shows a notification with Accept / Decline that stays until answered, from the page's service worker or from the server's push, and the buttons act on the call (even when the chat tab was closed: it opens the channel and answers); the missed-call push closes it. Like notifications, the microphone is now asked for once up front (MicNudge) so accepting never stalls on a prompt. Deployed.

### 14 Oct 2026 — a channel tick puts the person in
The owner blocked Pearl from all channels, ticked two, and did not see her in them: a tick only lifted the block. Now ticking a channel on a person's page puts them straight into it (and tells them and the channel); the column is "In the channel". Deployed.

### 14 Oct 2026 — online status, loosened
The owner: people who are online often show as offline; keep some looseness. Three changes on the chat: the server keeps a person online for 60 s after their last connection closes (was 5 s), so blips, lid-closes and reloads do not flicker them offline; the browser re-reads the online list every minute and whenever the tab is looked at again or the network comes back (and reconnects a dead connection then); away comes after 10 min, not 5. The fourth and biggest cause is the CRM: Chat 2 lived only on the Chat 2 page, so anyone using the chat through the CRM went offline the moment they opened another CRM page. CRM pull request: the Chat 2 frame stays mounted (hidden) on every CRM page, so presence, the waiting count and calls carry on. Deployed (chat) / awaiting merge (CRM).

### 14 Oct 2026 — call shortcuts
The owner asked for shortcuts in calls, e.g. Ctrl+D = mute. Done: Ctrl+D mute/unmute (with a toast), Ctrl+Shift+S share/stop, Ctrl+Shift+H raise/lower hand; shown in the buttons' hover hints; deliberately no shortcut for leaving. Deployed.

### 14 Oct 2026 — sending a message goes to the newest
The owner: when scrolled up and you send a message, you should land on the newest message. Done: every send scrolls the feed to the bottom (and out of far-back history). Deployed.

### 14 Oct 2026 — "Microphone access is needed" inside the CRM (Priyanshu's recording)
Priyanshu could not dial from Chat 2 inside the CRM; on cellular (chat2 opened directly) it worked. Cause: the CRM's `Permissions-Policy: microphone=(self)` denies the microphone to the chat2 frame however the iframe's `allow` is set (proven in a headless browser: self-only → mic false in a cross-origin frame; naming the frame's origin → true). Fix is in the CRM (CRM pull request: microphone, display-capture and autoplay delegated to chat2.rowanroseclaims.co.uk); the Sales CRM would need the same. Also: a cross-origin frame can never ask for notification permission, so inside the CRM the nudge now says to open chat2 in its own tab once and press Allow.

### 14 Oct 2026 — Chat 2 blocked for people on www.
The CRM is served on crm., rowanroseclaims.co.uk AND www.rowanroseclaims.co.uk (plus the office addresses 192.168.1.58 / .59). Chat2's frame-ancestors named only the first two (and the Sales CRM), so anyone on www. saw Chrome's blocked-frame page in Chat 2 (26 blocked loads in the morning). All the CRM's addresses are allowed now. Deployed.

### 13 Oct 2026 — frozen or blank shared screens in big calls
A colleague reported shared screens freezing or going blank in calls. Not reproducible from here, but the cause is structural: a mesh call sends one uncapped 30 fps copy of the screen to every viewer (12 copies at ~2.5 Mbps in a 13-person call), which saturates the sharer's upload; packet loss then freezes or blanks viewers. Done: capture capped at 1080p / 15 fps with the text-sharp hint; each copy capped by a shared 6 Mbps budget (250 kbps–1.5 Mbps a copy, recomputed as people join or leave); viewers see "Picture paused — waiting for X's connection" when no frame arrives for 4 s. The mesh remains the limit past ~15 people: an SFU is the next step if it recurs. Deployed.

### 12 Oct 2026 — Remove a member; allow or block per channel
The owner asked for a Remove button on channel members and for channels on a person's access page. Channel details now has Remove on each member (owner, admin, Management or IT); the person's admin page has a Channels table with an Allowed tick per channel: unticking takes them out at once and keeps them out (join and add refused) until ticked again; General cannot be blocked. Database file `chat_008_channel_access.sql`, applied on the server before the deploy. Deployed.

### 12 Oct 2026 — Management and IT see every channel
The owner, signed in as System Administrator, saw only General: the copied channels had their Mattermost members only. Rule now: Management and IT are members of every public and private channel (not direct messages or group conversations), added when a channel is created and, for existing channels, the next time their channel list loads. Deployed.

### 12 Oct 2026 — "You're reading older messages · Go to latest"
The owner wanted Discord's "Jump to present" bar in our own words. When scrolled well above the newest message a bar at the top of the feed says "You're reading older messages" with "Go to latest". Deployed.

### 12 Oct 2026 — four polish items the owner picked from a list
Of ten suggestions the owner chose: (4) land on the first unread with a "N new" pill; (5) three quick reactions on the hover bar (most used on this device); (6) drag rows to arrange the sidebar, and an All / Recent switch on Direct messages; (9) the chat inside the CRM returning to the last conversation (already the case: the last conversation is remembered per browser and opened when the address has none). Deployed.

### 12 Oct 2026 — the cursor lands in the message box
The owner: opening any channel or direct message should put the cursor in the typing box, so nobody clicks it first. Done for mouse and keyboard devices; on phones and tablets it is left alone so the keyboard does not cover the messages. Deployed.

### 12 Oct 2026 — a ring is a pop-up; phone icon on the row
The owner saw a channel call ring take over the whole screen (dimmed, blurred) and said a call must be a pop-up or its own place so nobody mid-task is disturbed, and that the channel or person with the call should carry a phone icon in the sidebar. Now the incoming-call card is a small card in the bottom-right corner with the chat usable behind it, and the row of a conversation with a call ringing or going on shows a blinking phone. Deployed.

### 12 Oct 2026 — restrictions for IT too
The owner (IT) could not find "who may contact whom": it was Management only. Now Management and IT: the access table on a person's page, the All restrictions tab, and the routes behind them. Deployed.

### 12 Oct 2026 — the chat inside the CRM; Mattermost out of the CRM
The owner: "add the new chat system here and remove mattermost" (the CRM's Chat tab). First built with the CRM handing its session to the chat; the owner then ruled (seeing the shared System Administrator login) that **everyone signs in to the chat as themselves** in the Chat tab, once per browser, the way Mattermost's per-browser link worked, so one CRM login never maps to one person's chat. So: the chat inside the CRM shows its own sign-in page (with a note that the browser remembers it), takes nothing from the CRM, and only reports its waiting count up. The server's frame-ancestors names the CRM (no X-Frame-Options). CRM: pull request #984 (merged and deployed 12 Oct: Chat tab at `/chat`, `/mattermost` redirects, Mattermost panel, bubble, account card and sound settings removed, 4 department chat tabs switched) and a follow-up pull request that drops the session handoff and the CRM-token poll. The CRM's ~150 automatic Mattermost messages are untouched (Phase 8). Lesson the same day: a plain CSS rule placed above the `@import` lines in `index.css` made chat2 serve no styling for a while (fixed in 9eff4b0).

### 12 Oct 2026 — people boxes search by email too
The owner asked whether CRM registrations reach chat2 (they do: same `users` table; a person can sign in once approved and active in the CRM, and is offered to others once they have signed in to the chat) and for search by email. New message, Create a channel, Add people and Add to call now match on the name or the email, and show the email under the name. Deployed.

### 8 Oct 2026 — "Mark as read" instead of "Mark as unread"
The owner: nobody needs Mark as unread; Mark as read is the useful one. The sidebar ⋯ menu item now clears a conversation's badge (and mentions) without opening it, on every device. The server's mark-unread route stays but nothing uses it. Deployed.

### 8 Oct 2026 — delete a channel (Management and IT only)
The owner asked for a way to delete a channel, for Management and IT only. Channel details → Options has "Delete channel" (and the sidebar ⋯ menu too) for those two roles; it asks first, then deletes the channel with every message, thread, file, reaction, mention and call record for good, in one transaction, writes an audit row and takes the channel off everybody's sidebar at once. General and direct messages cannot be deleted; a live call blocks it. Archive stays as the gentler option (messages kept). Deployed.

### 7 Oct 2026 — sound files (call recordings)
A colleague could not attach a downloaded call recording: the chat took only pictures, documents, ZIP, MP4 and WebM, and the CRM's phone recordings are MP3 (or WAV). MP3, WAV, M4A, AAC and OGG are now accepted (first bytes checked, like every other type), and a sound file's card plays it in place; the 20 MB cap stays (about 20 minutes of MP3 at usual quality). Deployed.

### 7 Oct 2026 — tables, like Mattermost
The owner copies a table and pastes it; Mattermost showed a table, the chat showed text. Now a pasted table (Excel or Google Sheets cells, or a web page's table) becomes a Markdown table in the box, and messages draw Markdown tables (header row, borders, striped rows, scroll sideways when wide). One row or one column is left as text. Deployed.

### 7 Oct 2026 — one tab Offline, another Online for the same person
After the 10:28 restart everyone reconnected at once; the owner's tab showed Ayush Offline while a colleague's showed him Online. Cause: each tab fetches the online list over HTTP on (re)connect and gets live events separately; an event that arrives while the list is still on its way is overwritten when the older list lands, and nothing corrects it until that person goes offline and back. Fix: events that arrive during the fetch are applied again after it (`createSnapshotReplay` in `web/src/utils/presence.ts`). Deployed.

### 7 Oct 2026 — no Admin button
The owner does not want an Admin button in the sidebar: Management and IT type chat2.rowanroseclaims.co.uk/admin. The button and its styling are gone; everyone else still gets "Management or IT only" at that address. Web-only, deployed without a restart.

### 6 Oct 2026, 17:00 — "Chat access" tells the truth
The owner saw Yash (switched off) with chat access On: the column showed only the CRM permission (IT always has it). Now it means "can actually use the chat": an approved, active account and, only when `CHAT_REQUIRE_BETA` is on, the permission. On chat2 the gate is off, so everyone who can sign in shows On and every switched-off person shows Off; the footer says which rule applies (the list carries `gate`). Deployed with no call live.

### 6 Oct 2026, 16:45 — simpler tab count
The owner found "• Chat" odd. The tab now says "(n) Chat" only: every channel with unread messages counts as one, however many it holds, and every unread direct message counts as one; the icon carries the same number. Web-only change, deployed without a restart.

### 6 Oct 2026, 16:30 — deactivate people; compact sidebar
The owner found people who should not be here (Yash Chhaparwal) and asked for a Deactivate button, a sign-out on deactivation, and a separate tab. Now Admin → People has Deactivate on every row (Management only at first; opened to IT the same evening, since the owner's own account is IT; never your own); it sets the CRM account inactive, ends every session at once (the open tab is signed out and told why), hides the person from every people picker and from other people's direct-message lists, and lists them under the new Deactivated tab, where Reactivate (which also approves) brings them back. The copy script now skips inactive or unapproved CRM accounts. Yash was never deactivated in Mattermost; his CRM account is unapproved, which the chat now treats the same way (hidden until Reactivate). No new database file: this uses the CRM's own `is_active`, `is_approved` and `sessions_valid_from`.
Deployed 16:28 with one person left alone in a call. The four sidebar footer rows (New channel, New message, Browse channels, Admin) are gone: the Channels and Direct messages headers carry a "+" (Channels: New channel / Browse channels), and Admin is a small icon button above the profile card.

### 6 Oct 2026, 15:45 — tab title and icon badge
Like Mattermost's tab: "(n) Chat" counts mentions and unread direct messages, "• Chat" marks unread channels, and the tab icon carries the same badge (drawn onto the chat icon). Deployed.

### 6 Oct 2026, 15:30 — router forwards the wider relay range: proven from outside
The router team forwarded UDP 49160–51200 to 192.168.1.58. Checked from a PC outside the office with a real TURN allocation and a packet sent through the relay: relay ports 50829, 50985 and 50148 (all above the old 49200) answered. Remote group calls now have about 2,000 relay ports instead of 41. Phase 6 (calls from outside the office) is therefore complete.

### 6 Oct 2026, 15:20 — notifications are not optional
Owner's rule: everyone in the app must have notifications on. The browser alone grants the permission (Allow in its prompt), so the chat cannot do it for them; the line above the messages now cannot be dismissed and stays until the device has them on, a blocked browser gets unblock instructions, and Admin > People shows who has them on (push subscription). Deployed.

### 6 Oct 2026, 15:00 — desktop notifications without push
The owner heard only the sound. A desktop notification was shown only through the service worker, which exists only after push is enabled on the device. Now the page shows it itself when there is no worker (click opens the channel); both paths carry the new chat icon (`web/public/icon-192.png`). Deployed.

### 6 Oct 2026, ~15:00 — person card; notifications nudge
The owner got no notification in another tab/app: nobody on chat2 had granted the browser permission or subscribed to push (0 subscriptions), and the default level is Mentions and direct messages. Now a line above the messages asks to turn notifications on (push when the server has a key; Not now = a week). Clicking a name or photo opens a person card (photo, role, presence, status, Message). Deployed.

### 6 Oct 2026, afternoon — sidebar menu and Favourites; calls up to 50
Asked for after Mattermost's channel menu: every conversation row has a ⋯ menu (also on right click) with Open in new window, Mark as unread, Add to favourites, Mute, Copy link, Add people, Leave channel; favourites sit in their own section at the top (database file `chat_007_favourites.sql`). The call limit went from 8 to 50 (mesh audio will strain well before that). Both deployed.

### 6 Oct 2026, 13:45 — big remote calls: the TURN relay had only 41 ports
A 13-person call with everyone outside the office left half of them on "connecting". Cause: the call is a full mesh (156 connections for 13 people), most of them relayed, and coturn's relay range was 49160–49200 (41 ports), all in use. Fixed on the server on the owner's word: `/etc/turnserver.conf` min-port 49160, max-port 51200, total-quota 1200, user-quota 64 (backup `/etc/turnserver.conf.bak-20261006`); ufw opened 49160:51200/udp; coturn restarted. **Still needed from the router team: forward UDP 49160–51200 to 192.168.1.58** (only 3478 and 49160–49200 are forwarded today); until then remote calls still have only 41 relay ports. Call limit raised to 50 the same day; mesh audio will strain past 15–20 people regardless.

### 6 Oct 2026, afternoon — CRM accounts for the Mattermost people; chat open to all CRM staff
The owner could not sign in as bradforbes24@gmail.com: that address had a Mattermost account only, and the chat signs in through the CRM. On his word ("yes go"; chat only, no CRM for these people): **41 CRM accounts** were created for the Mattermost people who had none (role Admin, approved, active, `chat.beta` as their only permission, `mattermost_user_id` set), each carrying their Mattermost PBKDF2 password hash; the owner's own account got the password he chose. The Nova automation was left out. `CHAT_REQUIRE_BETA=false` was set on chat2 (every approved, active CRM person may use the chat). The copy was run again for the new people.
- **Still needed in the CRM (not done — the developer's tooling refused the change as a sign-in weakening; the owner must allow it or do it):** accept Mattermost's `$pbkdf2$` hashes at sign-in and replace them with bcrypt on first success (until then the 40 carried-over passwords do not work; a reset link from the CRM is the workaround), and refuse accounts whose only permission is `chat.beta` at the CRM's own sign-in page unless the request carries `X-Login-For: chat` (the chat's forwarder now sends it). Both belong on CRM pull request #734.
- A locked sign-in is cleared in the CRM: Admin Panel (/management) → Locked Sign-ins → Unlock.

### 6 Oct 2026, 11:31 — faster start deployed
The owner found a refresh slow to show the conversations. Measured: the server answers the list in under 25 ms; the browser was fetching it only once the live connection was up (slow through the proxy). Now the list and the open conversation load at once over HTTP, the admin screens / whiteboard / breakout groups / add-to-call load when first used, and built files are cached for good. Create a channel got a people search. Deployed at 11:31 with no call live.

### 6 Oct 2026 — Add people, the signed-in rule, passwords set by Management or IT, and the Mattermost copy
The owner asked for four things and answered the copy questions (people with CRM accounts only; direct messages yes, groups later; no bot messages; skip large files; copy now).
- **Add people** to an existing channel from its details panel (the server already allowed it; the button was missing).
- **Signed-in rule:** only people who have signed in to the chat at least once are offered when picking someone (new message, new channel, add people, add to call). Admin > People shows when each person last used the chat, or Never signed in.
- **Set password:** Management or IT open Admin > People (IT see no restrictions) and set a person's password from their page. The chat forwards to the CRM's new `PUT /api/users/:id/password` (CRM pull request #734, awaiting the owner's merge); until that is live the button says the CRM does not offer it yet.
- **Mattermost copy:** `server/dev/import-mattermost.mjs` (rules in `server/dev/import/mattermost.js`, database file `chat_006_import_map.sql`). Dry run on the server: 78 people matched (42 who signed in to Mattermost have no CRM account), 45 channels, 416 one-to-one conversations, 158,510 messages, 5,183 files, 8,516 reactions; 70,941 messages left out (bots and people without accounts). The real copy was run the same day; **Result of the real copy (6 Oct 2026, 208 s, chat kept running):** 158,520 messages, 43 new channels (Town Square into General, 2 names already here reused), 416 one-to-one conversations, 3,958 files (1,495 left out: 268 over the limit or of other types, and about 1,200 that Mattermost lists but no longer has on disk), 8,516 reactions, 2,128 thread replies. Copied conversations start as read. People see the new channels after a reload. The staged Mattermost files stay in `/opt/chat-import/files` on the server for a later copy of group conversations; the Mattermost connection file was removed.
- Deployed at 11:11 the same day (no call was live), together with the presenter's-view change.

### 5 Oct 2026 (evening) — whiteboard: host only, move and zoom; clearer presence dots (built, **not deployed yet**)
The owner tried the board on chat2 and asked for: Ctrl + click/drag, zoom in and out, more room to write further down, and only the host able to use the board; and said that in dark mode he could not tell who is online.
- Whiteboard: only the host draws (the server refuses others); the board is larger than the screen; Ctrl + drag, the hand tool or scrolling moves it; Ctrl + scroll or the buttons zoom; everyone's view follows the host's. "Ctrl click" was read as the same gesture as Ctrl + drag.
- Presence dots in the sidebar are larger and bright (green online, amber away, a hollow ring offline), and offline names are a little fainter. Same colours on dark panels.
- Checked: server 480, web 178, browser-board 9/9. Waiting for the owner's word to deploy (he may be in a test call on chat2).

### 5 Oct 2026, 16:56 — Phase 9 deployed to chat2 ✅
The owner compared the build with the prototype and found differences; Settings order and Compact messages, "joined the call" toasts, the hang-up icon, thread reply avatars and click-through toasts were fixed (commit `df7475f`). He then said "push on prod". No call was live and nobody had posted for ten minutes. `chat_005_theme_avatars.sql` was applied first, then `deploy/deploy.sh`; the health check passed and the public site answers. Not yet compared side by side with the prototype: search box, right-hand panels, whiteboard, breakout panel, incoming-call card, phone layout.

### 5 Oct 2026 — Phase 9 built: the new design and call features from `Updates/` ✅ (not deployed)
The owner supplied a full specification (`Updates/CHAT-UI-BUILD.md`, `CHAT-CODE-SPEC.md`, a working prototype, a theme file) and asked for all of it. Built in ten sections, each with its own tests and a real-browser check, on branch `redesign-v2`, then merged.
- **S1–S3 design.** Light and dark mode with five accent colours, saved per person (and applied before the page draws, so there is no flash). The whole app redrawn to the prototype: sidebar with a profile card, channel header, right-hand panels (thread, pins, details), search as a centred box (Ctrl K), messages with day dividers and a "new" line, hover actions, toasts.
- **S4 profile photos.** Upload a JPEG, PNG or WebP up to 2 MB; it is cut square and stored as a 256-pixel JPEG. Shown on messages, lists, tiles and cards; everyone sees a change at once.
- **S5 call screen.** Full-screen dark stage, one tile per person, a green ring while they speak (worked out in the browser), a dock of controls, minimise to a pill. Reactions and raised hands. If the starter leaves, the person in the call longest is the host until the starter returns.
- **S6 ringing.** Incoming calls are a card: Accept, Decline, or Message (declines and posts your words to the caller). Anyone in a call can ring another person into it; a "Join my call" card in their direct conversation still works after a missed ring. A person in a call who is rung one-to-one can bring the caller into their call.
- **S7.** The sharer sees their own screen in a corner with Stop.
- **S8 whiteboard.** Everyone in the call draws on one board; late joiners see it; undo is your own stroke; clear is the host's. Kept in memory only, gone when the call ends.
- **S9 recording.** The host records in their own browser; everyone sees REC and is told; the file is saved into the conversation when recording stops or the host leaves.
- **S10 breakout groups.** The host splits the call into up to six groups. Each browser stops sending its voice to people outside its group, so the separation is real. Sharing and the whiteboard wait while groups are open.
- **Checked:** server and web tests, twelve real-browser scripts (up to five signed-in people at once), and the speed check with 100,000 messages.
- **Not done by design:** nothing deployed; the owner deploys off-hours. One new database file (`chat_005`).
- **Differences from the file** are listed under Phase 9 in `Phases.md`.

### 1 Oct 2026, 17:34 — Phase 7 deployed: lightweight, links, formatting, channel housekeeping ✅
The owner chose what to add (yes: calls from outside, CRM automatic messages, clickable links, channel housekeeping, simple formatting; no: "seen" marks, call extras, audit screen, Mattermost import, install as an app, dark mode) and asked whether the chat stays lag-free with very long chats and large files.
- **Measured first.** New tools: `SEED_HEAVY=1 node server/dev/local.mjs` loads 100,000 messages, 300 channels and 120 more people; `server/dev/e2e/browser-perf.cjs` takes 31 measurements, each with a limit. Normal use was already fast. The weak points were real: after scrolling back 2,000 messages the page held about 60,000 elements, typing froze up to 450 ms a key, arriving messages froze it 500 ms, and search took 0.5 to 0.85 s.
- **Fixed.** The page keeps at most 400 messages of a channel and pages both ways (`utils/messageWindow.ts`, `chatReducer.ts`, `MessageFeed.tsx`); the list and each message are redrawn only when they change (`memo` and stable callbacks); channels that are not open keep only their newest page; search is newest-first and uses three new indexes (`migrations/chat_004_search_speed.sql`). After: freezes under 70 ms, typing costs nothing extra, search 15 to 30 ms, memory 14 MB instead of 124 MB.
- **Files were already light:** the list shows thumbnails only; a document is fetched only on download.
- **Clickable links and formatting.** `utils/richText.ts` (pure parser, 13 tests) and `components/messages/RichText.tsx`. Bold, inline code, code blocks, lists, links. Text pieces only, never HTML. The server now stores code exactly as typed (`utils/sanitize.js`); before, it squeezed the indentation out of a code block.
- **Channel housekeeping.** `PATCH /channels/:id`, `POST /channels/:id/archive`, live event `channel_archived`, and rules on leaving (not General, not a direct message; a private channel whose last member leaves is archived). Screen: Details → Options (`components/channel/ChannelOptions.tsx`). An archived channel counts as having no members, so every route refuses it (`isMember` in `models/channels.model.js`).
- **Checked:** server tests 424 of 424; web tests 142 of 142; end-to-end 13 of 13; browser checks 14, 10, 5, 7, 16, the new `browser-features.cjs` 12 of 12, and the speed check 31 of 31; deploy rehearsal 51 of 51.
- **Deployed** after checking no call was live. The chat restarted once. Database file 004 applied on the live database (dry run first): three indexes on `chat.messages`. The trigram extension was already installed there by the CRM. Health, the new build and a refused unsigned request were checked from the public address; no new line in the error log.
- **Fixed along the way:** "any change in a call redraws the whole message list" (the list no longer redraws for that).
- **Phase 8 survey done** (CRM automatic messages): about 150 places, no buttons, 25 sending implementations. Kept in `Tasks/CRM-Mattermost-Survey.md` (local only). Needs the owner's decisions before work starts; see `Phases.md`.
- **Decisions made while building, for the owner to confirm:** search results newest first; nobody leaves General; a private channel whose last member leaves is archived; no un-archive button yet; leave and archive ask first.

### 1 Oct 2026, 16:47 — pull request #13 deployed; work now goes straight to `main` ✅
- The owner merged #13 and said: in this repository only the two of us work, so push directly to `main`. `Rules.md` (Git rule) now says so. Tests before every push and no force-push still apply. Other repositories keep branches and pull requests.
- Deployed #13 after checking no call was live. The chat restarted once and is healthy. The start-up warning from the database library is gone (no new line in the error log).
- People who were signed in reconnected on their own; their requests for channels, messages and settings were answered normally after the restart, which shows the new connection setting works with real use.

### 1 Oct 2026 — real screen share proven; start-up warning removed ✅ (the code change is not deployed yet)
- **Real screen share under the security headers: works.** New check `server/dev/e2e/browser-real-share.cjs` runs a two-person call against the local chat with the PC's real screen (no fake device; the microphone is a generated tone). The other person saw the real desktop at 1280 by 720. The "camera is not allowed" notice still appears in the browser console when a share starts. The chat never asks for the camera; the notice is the browser reporting that the header refuses it, and sharing is not affected.
- **Start-up warning removed.** `models/db.js` set `search_path` with a query each time a connection opened, which could overlap the first real query and made the database library print a deprecation warning. It is now a connection start-up option (`-c search_path=chat,public`). Checked against the real database, read only: six queries over three fresh connections all saw `chat,public` and found the chat tables. New test `test/db-pool.test.js`.
- Checked: server tests 396 of 396; deploy rehearsal 51 of 51.
- The owner still has to try chat2 by hand (search, a call, mute, remove, ask to join).

### 1 Oct 2026, 16:22 — security items and Phase 5 deployed to chat2 ✅
- The owner merged pull request #11. One run of `/opt/chat/deploy/deploy.sh` put four commits on the server: the security items (#9), the technical reference (#10) and Phase 5 (#11).
- Checked before: nobody was on a call, nobody had used chat2 in the previous five minutes, and no active person has an IP restriction set, so the new IP rule refuses nobody today.
- The deploy installed the upgraded mail library, rebuilt the web app and restarted the chat once. Health check passed.
- Checked after, on the server and from the public address: health answers; the new web build is served; the security headers are on every response; a request with no sign-in is refused; the error log holds only an old start-up warning (below).
- **Still to do by a person:** sign in on chat2, search for part of a word and for a name, make a call, share a real screen (the checks used a fake one), and try mute, remove and ask-to-join.
- **Small thing seen:** on every start the chat logs a deprecation warning from the database library (`client.query()` while a query is running; it comes from setting `search_path` in `models/db.js`). Harmless today. It must be changed before the library's next major version.
- **Way back, if ever needed:** as `deploy/SERVER.md` says: revert the pull request on GitHub, then run the deploy script. The IP rule alone can be switched to log-only with `IP_RESTRICTION_ENFORCE=false` in `/opt/chat/.env` and a restart.

### 1 Oct 2026 — Phase 5 built: search, own-screen preview, call host controls ✅ (deployed, see above)
The owner said to carry on with the chat system only. Phase 4's last step is a CRM clean-up that waits for his check of chat2, so the next chat work was Phase 5.
- **Search.** Cause found in the live server log: all 12 searches people made returned an empty list. Search matched whole English words in message text only; people typed part of a word ("Syste") or a person's name ("System Administrator", "akan"). Now: part of a word matches; every word typed must be in the text or the sender's name; the old full-text match is kept too ("invoices" finds "invoice"); the same box lists matching people (opens the conversation) and channels (opens the channel).
- **Own-screen preview.** The sharer sees their own screen, small, in the call panel. It plays the capture already running; nothing extra is sent.
- **Host controls.** The person who started the call can mute and remove others (remove asks "Yes / No" first). No unmute exists. A removed person's Join button becomes "Ask to join"; the host sees the request and lets them in or refuses; after a refusal they wait a minute. A person who only left or lost connection joins back freely. Removal is enforced by the server (their set-up messages stop being passed on); mute is done by the muted person's browser.
- **New addresses:** `POST /calls/:id/participants/:userId/mute`, `…/remove`, `POST` and `DELETE /calls/:id/join-requests`, `POST /calls/:id/join-requests/:userId`. **New live events:** `call_muted_by_host`, `call_removed`, `call_join_request`, `call_join_request_cancelled`, `call_join_answer`.
- **Where:** server `services/calls/host.controls.js` (new), `call.service.js`, `models/search.model.js`, `utils/searchText.js` (new); web `components/calls/HostActions.tsx`, `JoinRequests.tsx`, `OwnScreen.tsx` (new), `CallPanel.tsx`, `CallBanner.tsx`, `hooks/useCallHostActions.ts` (new), `context/callState.ts`, `utils/quickFind.ts`, `utils/joinRequests.ts` (new), `components/channel/SearchPanel.tsx`.
- **Checked:** server tests 395 of 395; web tests 120 of 120; end-to-end 13 of 13; browser checks 14, 10, 5, 7 and the new `browser-host.cjs` 16 of 16.
- **No database change. No new library.** One new fixed value: 60 seconds before a refused person may ask again.
- **Seen while testing:** with the fake devices the browser checks use, Edge logs "camera is not allowed" when a screen is shared. It comes from the new security header and the fake screen being a fake camera. Sharing still works in the checks. **Try a real screen share on chat2 right after the next deploy.**
- **Decisions made while building, for the owner to confirm:** the "Remove?" confirmation; no Remove in a one-to-one call; one minute wait after a refusal; no host controls for anyone while the host is out of the call.

### 1 Oct 2026 — technical reference written ✅
- The owner asked for one file describing everything implemented, with the technical detail. It is `IMPLEMENTATION.md` at the top of the repository.
- It covers: what is live and what is waiting, how the pieces fit, libraries and versions, folder layout, sign-in and access, every database table, every address, every live event, each feature, the web app, security, limits, settings, running it, tests, known issues, history.
- Every figure in it was checked against the code and the server on the day it was written. Anything merged in pull request #9 but not yet deployed is marked.
- **Keep it up to date:** when a feature, address, table, limit or setting changes, change that file in the same pull request.
- It holds no secret and no server address beyond what `deploy/SERVER.md` already has (the repository is public).

### 1 Oct 2026 — security items from the checklist review ✅ (deployed with Phase 5, see above)
The owner gave a security checklist (kept in `Tasks/`, which is not in git). Checked against the chat, four gaps applied to it. All four are fixed in one pull request:
- **Per-person IP restriction.** A manager can limit a person to certain addresses in the CRM. The CRM now enforces that, and the chat does too: on every request, when a live connection starts, and at the once-a-minute re-check. Nobody has a restriction saved today, so nobody is affected until a manager sets one. Switch: `IP_RESTRICTION_ENFORCE=false` in the chat's settings file only logs what would be refused.
- **Uploads are checked by content.** A file must begin the way its type does (a real JPEG, PDF, Word file and so on). A program renamed to `photo.jpg` is refused with "the file's content does not match its type".
- **Security headers on every response**, including a content policy: only our own scripts, our own API and live connection; nothing may frame the chat; camera and location off; microphone and screen capture allowed for this site only (calls need them).
- **A general limit** of 600 requests a minute per person, on top of the tighter limits on sending messages and uploading.
- **Mail library** upgraded to version 10 (the old one had a known high-severity issue; it is only used by the optional digest email, which is off). `npm audit` now reports 0 issues.
- Where: `server/src/utils/ipRestriction.js`, `utils/fileSignature.js`, `middleware/securityHeaders.js`, `services/session.service.js` (`sessionUser`), `middleware/auth.js`, `sockets/index.js`, `services/files/upload.service.js`, `app.js`, `config/index.js`. Tests: `server/test/security.test.js` (15).
- Checked: server tests 368 of 368; web build; end-to-end 13 of 13; browser checks 10, 14, 5 and 7 (the content policy did not break calls, screen share, notifications or the admin panel).
- **Dependency changed, with reason:** `nodemailer` 6 → 10 (security fix).

### 1 Oct 2026 — Phase 4, step 2: the server now runs the chat from this repository ✅
- Put the repository in `/opt/chat`, created the chat's own settings file with `deploy/make-env.sh` (22 settings copied, none shown), installed the libraries and built the web app there at low priority. The live chat was not touched during this.
- Checked before switching: the new code loads, reads its settings and reaches the database; nobody was on a call.
- Switched at 11:48: the old process was stopped and the new one started. Healthy after 2 seconds. The pm2 list was saved, so a server restart brings back the new one.
- Checked after: health answers, the page and the notification worker are served, an unsigned request is refused, the public address serves the new build, the error log is clean, and the real `deploy.sh` ran once ("Already up to date").
- **Way back, if ever needed** (until the CRM clean-up part 2): `pm2 delete chat-server`, then `cd /opt/crm && pm2 start chat-server/main.js --name chat-server`, then `pm2 save`.
- CRM clean-up part 1 opened as pull request #619 in `CRM-Finalised`. Part 2 stays unmerged until part 1 is on the server and the owner has checked chat2.
- **Owner still to check:** sign in on chat2, send a message, open a file, make a call.

### 1 Oct 2026 — own settings file; security checklist checked
- **Own settings file (owner's decision):** added `deploy/env.example` (names only) and `deploy/make-env.sh`, which builds `/opt/chat/.env` on the server from the CRM's file, copying only what the chat needs and never showing values. `deploy/SERVER.md` updated. The rehearsal now has 51 checks.
- **Security checklist:** the owner gave `Tasks/FAC-Security-Implementation-Checklist (1).md` (about 300 items, written for the CRM). Checked against the CRM code and, where it applies, the chat. Result: `Tasks/FAC-Security-Checklist-RESULT.md`. Most items are not implemented in the CRM; the chat does well on the items that apply to it, apart from what it inherits from the CRM's sign-in (no MFA, short passwords, 7-day sessions). No code was changed for this.
- `Tasks/` added to `.gitignore`.

### 1 Oct 2026 — Phase 4, step 1: deploy files ✅ (switch on the server still to do)
- Added `deploy/deploy.sh`, `deploy/ecosystem.config.cjs`, `deploy/SERVER.md`, `deploy/rehearse.sh` and `server/migrations/apply.mjs`.
- The deploy script does only what a change needs: a web-only change is rebuilt without a restart; a failed web build never replaces the working one; a deploy that fails is picked up by the next run; a changed deploy script hands over to its new version.
- Rehearsed locally: 43 of 43 checks. The real web build into a side folder was also tried. Server tests 353 of 353.
- The default address in the mention-digest email now points at chat2 (it still pointed at the removed CRM page). The digest is off, so nothing visible changed.
- **Not done yet:** the switch itself. The server did not answer from the developer's PC (network), so nothing on the server was touched.
- **CRM repository clean-up is prepared but not merged.** Two branches are pushed to `CRM-Finalised`, with no pull request yet:
  - `chore/chat-moved-out-1-deploy-hook` — removes the chat step from the CRM's `deploy.sh` and the chat process from its `ecosystem.config.cjs`. Merge only **after** the switch works (until then the old process is the way back).
  - `chore/chat-moved-out-2-remove-folders` — built on the first; deletes `chat-server/`, `chat-ui/`, the three chat database files and the old apply script, and updates two CRM tests. Merge only after part 1 is on the server and the owner has checked chat2.
- The scripts for the switch are written: one prepares `/opt/chat` without touching the live chat; one swaps the process and goes back to the old one by itself if the new one does not answer within 30 seconds.

### 1 Oct 2026 — Phase 3: code reshaped to the rules ✅
- **Server:** every route file is now a short list of addresses. Request handling moved to `controllers/`, the rules to `services/`, and all database queries to `models/`. Sign-in checking is in `middleware/`. Shared helpers are in `utils/`.
- **Web app:** screens are in `pages/`; components are grouped by area; the large chat state file was split into server calls (`services/chatApi.ts`), read-tracking, live events and four small action files; the call state file was split the same way; sign-in goes through a service. No screen or hook calls the server directly any more.
- **Styles:** the single long CSS file became eleven files, one per area, with all colours and sizes in `tokens.css`.
- **Removed:** the leftover CRM-embedding setting (`basePath`), three unused variables, and the last direct server calls in screens.
- **Formatting:** all code formatted with Prettier (settings in `.prettierrc.json`); line endings fixed to LF (`.gitattributes`).
- **Behaviour did not change.** Verified after the reshaping: server tests 353/353, web tests 107/107, strict type check clean, build succeeds, end-to-end 13/13, browser checks 10/10, 14/14, 5/5 and 7/7 with no browser errors, and a before/after screenshot comparison.

### 1 Oct 2026 — call fixes and colour theme deployed ✅
- The connection from the developer's PC to the server came back. Deployed from the CRM repository (still the live source until Phase 4): the three call fixes and the colour theme are now live on chat2.
- Checked after deploy: chat service healthy, CRM up, new theme being served, relay running.
- That deploy also carried five unrelated CRM changes other people had merged, because chat still deploys through the CRM's script. Phase 4 ends that.

### 1 Oct 2026 — Phase 2: code moved here ✅
- Copied from the CRM repository (`CRM-Finalised`, main at `aad009b9`): `chat-server/` → `server/`, `chat-ui/` → `web/`, and the three `chat_00x` database files → `server/migrations/`.
- Only file paths were changed, so the code finds the renamed folders. No behaviour changed.
- Added `.gitignore` and the `playwright-core` development dependency.
- The history of earlier commits stays in the CRM repository; it was not copied.

### 1 Oct 2026 — Phase 1: project documents ✅
- Wrote `PRD.md`, `Architecture.md`, `Rules.md`, `Phases.md`, `Design.md`. Approved by the owner.

### 28 Sep – 1 Oct 2026 — built inside the CRM repository
- Text chat, rich messaging, access switch and restrictions, presence and notifications, voice calls and screen sharing, admin panel, interface improvements, three call fixes and the colour theme. Details in `Phases.md` under "Already done".
