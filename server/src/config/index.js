// All process.env reads live here. Everything else receives a config object.
const list = (s) =>
  String(s || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
export function loadConfig(env = process.env) {
  const secret = env.SESSION_JWT_SECRET || '';
  if (secret.length < 32)
    throw new Error('SESSION_JWT_SECRET missing or weak (need >= 32 chars; same value as the CRM)');
  return {
    port: parseInt(env.CHAT_PORT || '5020', 10),
    dbHost: env.DB_HOST,
    dbPort: parseInt(env.DB_PORT || '5432', 10),
    dbName: env.DB_NAME,
    dbUser: env.DB_USER,
    dbPassword: String(env.DB_PASSWORD || ''),
    dbSsl: env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    redisUrl: env.REDIS_URL || '',
    sessionSecret: secret,
    sessionAud: 'rrs-crm-session',
    corsOrigins: String(env.CHAT_CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    crmInternalUrl: (env.CRM_INTERNAL_URL || 'http://127.0.0.1:5000').replace(/\/$/, ''),
    // Automatic messages from the CRM (Phase 8). Both unset = the bot route is closed.
    botKey: env.CHAT_BOT_KEY || '',
    botUserId: parseInt(env.CHAT_BOT_USER_ID || '0', 10) || 0,
    // Eleanor COMP, the compliance bot (Phase 10): her own key and account, and the secret that signs
    // the button presses and replies sent back to the CRM (same value as the CRM's). Unset = off.
    eleanorKey: env.CHAT_ELEANOR_KEY || '',
    eleanorUserId: parseInt(env.CHAT_ELEANOR_USER_ID || '0', 10) || 0,
    // The CRM's Debt Agent, posting as its own account in the debt group. Unset = off.
    debtAgentKey: env.CHAT_DEBT_AGENT_KEY || '',
    debtAgentUserId: parseInt(env.CHAT_DEBT_AGENT_USER_ID || '0', 10) || 0,
    // Read-only access for Nova (the Hermes bot) to a fixed list of channels, by name. Unset = off.
    readerKey: env.CHAT_READER_KEY || '',
    readerChannels: String(env.CHAT_READER_CHANNELS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    complianceEventSecret: env.COMPLIANCE_CHAT_WEBHOOK_SECRET || '',
    // The pages allowed to show the chat in a frame (the CRM). Empty: only the chat itself.
    frameAncestors:
      env.CHAT_FRAME_ANCESTORS === undefined
        ? null
        : String(env.CHAT_FRAME_ANCESTORS)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
    uploadsDir: env.CHAT_UPLOADS_DIR || '/data/chat-uploads',
    // The chat.beta gate defaults ON: unset or 'true' -> true, only 'false' turns it off.
    requireBeta: env.CHAT_REQUIRE_BETA !== 'false',
    // Who may delete a channel for good (the owner's rule, 3 Nov 2026): the user ids listed here and
    // nobody else, whatever their role. Empty: nobody can; channels are archived instead.
    channelDeleters: list(env.CHAT_CHANNEL_DELETERS)
      .map((x) => parseInt(x, 10))
      .filter((n) => Number.isInteger(n) && n > 0),
    // Per-person IP restriction (set in the CRM). On unless 'false', which only logs what would be refused.
    enforceIpRestriction: env.IP_RESTRICTION_ENFORCE !== 'false',
    // Web Push (VAPID). Push is simply off when the keys are missing.
    vapidPublic: env.CHAT_VAPID_PUBLIC || '',
    vapidPrivate: env.CHAT_VAPID_PRIVATE || '',
    vapidSubject: env.CHAT_VAPID_SUBJECT || 'mailto:it@rowanrose.co.uk',
    // Calls: free public STUN + our own coturn (use-auth-secret). No paid relay.
    stunUrls: list(env.CHAT_STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478'),
    turnUrls: list(env.CHAT_TURN_URLS || ''),
    turnSecret: env.CHAT_TURN_SECRET || '',
    turnTtlSecs: 43200,
    callRingMs: 30_000,
    callMaxParticipants: 50, // raised from 8 on the owner's word, 6 Oct 2026 (mesh audio: expect strain well before this)
    callDisconnectGraceMs: 10_000,
    callAskAgainMs: 60_000, // after the host refuses a removed person, how long before they may ask again
    // How long after a person's last connection closes before they show as offline. A minute, so a
    // network blip, a laptop lid or a reload never flickers them offline (the owner asked for looseness, 14 Oct 2026).
    presenceOfflineGraceMs: parseInt(env.PRESENCE_OFFLINE_GRACE_MS || '60000', 10),
    // Daily digest of unread mentions — off unless explicitly enabled.
    digestEnabled: env.CHAT_DIGEST_ENABLED === 'true',
    digestHourUtc: 8,
    smtp: {
      host: env.SMTP_HOST || '',
      port: parseInt(env.SMTP_PORT || '587', 10),
      secure: env.SMTP_SECURE === 'true',
      user: env.SMTP_USER || '',
      password: env.SMTP_PASSWORD || '',
    },
    mailFrom: env.MAIL_FROM || '',
    mailFromName: env.MAIL_FROM_NAME || '',
    publicUrl: (env.CHAT_PUBLIC_URL || 'https://chat2.rowanroseclaims.co.uk').replace(/\/$/, ''),
    // Live call notes: speech is turned into text in each browser; the summary is made by a model on
    // Ollama (the owner chose Gemma 4 on the CRM's Ollama account, 22 Dec 2026). No key, or
    // CHAT_CALL_NOTES=false: the Notes button is not offered.
    notes: {
      enabled: env.CHAT_CALL_NOTES !== 'false',
      ollamaUrl: env.OLLAMA_URL || 'https://ollama.com',
      ollamaKey: env.OLLAMA_API_KEY || '',
      model: env.CHAT_NOTES_MODEL || 'gemma4:31b',
      everyMs: 60_000,
    },
  };
}
