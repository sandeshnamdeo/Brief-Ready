CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE analyses (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  data_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  ai_provider TEXT,
  ai_model TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_analyses_owner ON analyses(owner_id, id DESC);

CREATE TABLE usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id TEXT,
  ip_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'success', 'failed')),
  input_tokens INTEGER,
  output_tokens INTEGER,
  latency_ms INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_usage_time ON usage_log(created_at);
CREATE INDEX idx_usage_owner_time ON usage_log(owner_id, created_at);
CREATE INDEX idx_usage_ip_time ON usage_log(ip_hash, created_at);
