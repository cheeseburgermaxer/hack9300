-- The city chat and its flags. Generated from worker/schema.ts (tests check they match).
CREATE TABLE IF NOT EXISTS mp_chat (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  nick TEXT NOT NULL,
  text TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  flags INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mp_chat_at ON mp_chat (at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mp_chat_flags (
  seq INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  PRIMARY KEY (seq, player_id)
);
