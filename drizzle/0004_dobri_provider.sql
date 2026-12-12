CREATE TABLE IF NOT EXISTS dobri_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL CHECK (provider IN ('auto', 'haiku', 'deepseek'))
);
