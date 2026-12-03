CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  ts TEXT NOT NULL,
  site TEXT NOT NULL,
  action TEXT NOT NULL,
  categories TEXT NOT NULL DEFAULT '{}',
  policy_version TEXT,
  banner TEXT,
  banner_text TEXT,
  url TEXT,
  visitor TEXT,
  ip TEXT,
  ua TEXT,
  prev TEXT NOT NULL,
  hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_site ON events (site, seq);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events (visitor);
