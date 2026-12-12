-- Multiplayer: shared city, players, decisions, outcomes, moderation, staff sessions.
-- Generated from worker/schema.ts (tests check they match). Do not edit an applied migration; add a new one.
CREATE TABLE IF NOT EXISTS mp_city (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  op TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_players_seen ON mp_players (last_seen);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_players_nick ON mp_players (nick_key);
--> statement-breakpoint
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_decisions_at ON mp_decisions (at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_decisions_term ON mp_decisions (term, week);
--> statement-breakpoint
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_outcomes_term ON mp_outcomes (term, at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mp_ops (
  op_id TEXT PRIMARY KEY,
  player_id TEXT,
  result TEXT NOT NULL,
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mp_moderation (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  staff_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  reason TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mp_bans (
  ip_hash TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mp_briefings (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  lang TEXT NOT NULL,
  revision INTEGER NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS rate_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rate_events_key ON rate_events (key, at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_staff (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  role TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
