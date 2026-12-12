-- The live city: real reports and votes. Generated from worker/schema.ts (tests check they match).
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS real_reports_updated ON real_reports (updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS real_votes (
  report_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  PRIMARY KEY (report_id, voter)
);
