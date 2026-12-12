// D1 tables for multiplayer. Kept in step with the packaged migrations in drizzle/ (one per entry);
// every statement is idempotent, so the Worker can also run it on first use.

export const SCHEMA_0000 = `
CREATE TABLE IF NOT EXISTS mp_city (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  op TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mp_players (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  nick TEXT NOT NULL,
  nick_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  strikes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS mp_players_seen ON mp_players (last_seen);
CREATE INDEX IF NOT EXISTS mp_players_nick ON mp_players (nick_key);
CREATE TABLE IF NOT EXISTS mp_decisions (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL,
  term INTEGER NOT NULL,
  week INTEGER NOT NULL,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  role TEXT NOT NULL,
  payload TEXT NOT NULL,
  reverses TEXT
);
CREATE INDEX IF NOT EXISTS mp_decisions_at ON mp_decisions (at);
CREATE INDEX IF NOT EXISTS mp_decisions_term ON mp_decisions (term, week);
CREATE TABLE IF NOT EXISTS mp_outcomes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL,
  term INTEGER NOT NULL,
  week INTEGER NOT NULL,
  at INTEGER NOT NULL,
  budget INTEGER NOT NULL,
  approval INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS mp_outcomes_term ON mp_outcomes (term, at);
CREATE TABLE IF NOT EXISTS mp_ops (
  op_id TEXT PRIMARY KEY,
  player_id TEXT,
  result TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mp_moderation (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  staff_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  reason TEXT
);
CREATE TABLE IF NOT EXISTS mp_bans (
  ip_hash TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mp_briefings (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  lang TEXT NOT NULL,
  revision INTEGER NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_events_key ON rate_events (key, at);
CREATE TABLE IF NOT EXISTS admin_staff (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  role TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
`

/** 0001: the city chat, and who flagged which message (one flag per player). */
export const SCHEMA_0001 = `
CREATE TABLE IF NOT EXISTS mp_chat (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  nick TEXT NOT NULL,
  text TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  flags INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS mp_chat_at ON mp_chat (at);
CREATE TABLE IF NOT EXISTS mp_chat_flags (
  seq INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  PRIMARY KEY (seq, player_id)
);
`

/** 0002: the live city: real reports from residents (photo, place, status) and one vote per device. */
export const SCHEMA_0002 = `
CREATE TABLE IF NOT EXISTS real_reports (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  district TEXT NOT NULL,
  note TEXT,
  photo TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  votes INTEGER NOT NULL DEFAULT 1,
  review TEXT NOT NULL DEFAULT 'pending',
  hidden INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  ip_hash TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS real_reports_updated ON real_reports (updated_at);
CREATE TABLE IF NOT EXISTS real_votes (
  report_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  PRIMARY KEY (report_id, voter)
);
`

export const SCHEMA_0003 = `
CREATE TABLE IF NOT EXISTS gemini_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  model TEXT NOT NULL
);
`

export const SCHEMA_0004 = `
CREATE TABLE IF NOT EXISTS dobri_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL CHECK (provider IN ('auto', 'haiku', 'deepseek'))
);
`

export const MIGRATIONS = [SCHEMA_0000, SCHEMA_0001, SCHEMA_0002, SCHEMA_0003, SCHEMA_0004]
export const SCHEMA = MIGRATIONS.join('\n')
