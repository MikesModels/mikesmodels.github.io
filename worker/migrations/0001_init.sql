-- The Mike's Models "brain" (D1 database mm_brain).
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO settings (key, value) VALUES
  ('maintenance', 'off'),
  ('commissions', 'open'),
  ('banner_on', 'off'),
  ('banner_text', ''),
  ('updated', '');

CREATE TABLE gallery (
  model_id    TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       TEXT NOT NULL DEFAULT '',   -- as shown, e.g. "$24.00"
  etsy_url    TEXT NOT NULL DEFAULT '',
  photos      TEXT NOT NULL DEFAULT '[]', -- JSON array of photo keys (GET /img/<key>)
  visible     INTEGER NOT NULL DEFAULT 0,
  sort        REAL NOT NULL DEFAULT 0,
  updated     TEXT NOT NULL
);

CREATE TABLE inbox (
  id       TEXT PRIMARY KEY,
  received TEXT NOT NULL,
  ref      TEXT NOT NULL,
  form     TEXT NOT NULL,
  name     TEXT NOT NULL DEFAULT '',
  email    TEXT NOT NULL DEFAULT '',
  subject  TEXT NOT NULL DEFAULT '',
  summary  TEXT NOT NULL DEFAULT '',
  files    TEXT NOT NULL DEFAULT '[]',    -- JSON array of file names; the files themselves are in the email
  status   TEXT NOT NULL DEFAULT 'New',
  notes    TEXT NOT NULL DEFAULT '',
  payload  TEXT NOT NULL DEFAULT '{}',    -- JSON { edit, answers: {name: value}, review? }
  alerted  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX inbox_received ON inbox (received);
CREATE INDEX inbox_ref ON inbox (ref);

CREATE TABLE sales (
  id        TEXT PRIMARY KEY,
  date      TEXT NOT NULL,                -- YYYY-MM-DD
  channel   TEXT NOT NULL,
  type      TEXT NOT NULL DEFAULT '',
  units     INTEGER NOT NULL DEFAULT 1,
  revenue   REAL NOT NULL DEFAULT 0,
  model_id  TEXT,
  order_ref TEXT UNIQUE,
  source    TEXT NOT NULL CHECK (source IN ('manual', 'etsy', 'ebay')),
  raw       TEXT NOT NULL DEFAULT '{}'    -- JSON; never buyer details
);
CREATE INDEX sales_date ON sales (date);
