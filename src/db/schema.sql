-- Run once via: tsx src/db/init.ts

CREATE TABLE IF NOT EXISTS products (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  name                 TEXT    NOT NULL,
  competitor_url       TEXT    NOT NULL UNIQUE,
  your_price           REAL,
  price_threshold_pct  REAL    NOT NULL DEFAULT 0.10,  -- per-product alert threshold
  active               INTEGER NOT NULL DEFAULT 1       -- 0 = paused, 1 = tracked
);

CREATE TABLE IF NOT EXISTS price_history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id   INTEGER NOT NULL REFERENCES products(id),
  price        REAL,
  stock_status TEXT    NOT NULL,  -- 'in_stock' | 'out_of_stock' | 'unknown'
  scraped_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS digest_queue (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id          INTEGER NOT NULL REFERENCES products(id),
  change_summary      TEXT    NOT NULL,
  detected_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  included_in_digest  INTEGER NOT NULL DEFAULT 0  -- 0 = pending, 1 = sent
);

CREATE TABLE IF NOT EXISTS recipients (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT    NOT NULL,
  email  TEXT    NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS send_log (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_id     INTEGER NOT NULL REFERENCES recipients(id),
  week_sent        TEXT    NOT NULL,  -- ISO week string e.g. '2025-W42'
  status           TEXT    NOT NULL,  -- 'pending' | 'sent' | 'failed'
  email_message_id TEXT,
  UNIQUE(recipient_id, week_sent)     -- idempotency: one send per recipient per week
);

CREATE TABLE IF NOT EXISTS engagement_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  send_log_id INTEGER NOT NULL REFERENCES send_log(id),
  opened_at   TEXT,
  clicked_at  TEXT
);
