PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'customer'
                CHECK (role IN ('customer', 'agent', 'admin')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS policies (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_number TEXT    NOT NULL UNIQUE,
  holder_id     INTEGER NOT NULL REFERENCES users(id),
  product       TEXT    NOT NULL
                CHECK (product IN ('health', 'vehicle', 'property', 'life', 'travel')),
  sum_insured   INTEGER NOT NULL CHECK (sum_insured > 0),
  premium       INTEGER NOT NULL CHECK (premium > 0),
  start_date    TEXT    NOT NULL,
  end_date      TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'lapsed', 'cancelled')),
  created_by    INTEGER NOT NULL REFERENCES users(id),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (end_date > start_date)
);

CREATE TABLE IF NOT EXISTS claims (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_number    TEXT    NOT NULL UNIQUE,
  policy_id       INTEGER NOT NULL REFERENCES policies(id),
  claimant_id     INTEGER NOT NULL REFERENCES users(id),
  incident_date   TEXT    NOT NULL,
  description     TEXT    NOT NULL,
  amount_claimed  INTEGER NOT NULL CHECK (amount_claimed > 0),
  amount_approved INTEGER,
  status          TEXT    NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected', 'paid', 'cancelled')),
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS claim_documents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id      INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  filename      TEXT    NOT NULL,
  original_name TEXT    NOT NULL,
  mimetype      TEXT    NOT NULL,
  size          INTEGER NOT NULL,
  uploaded_by   INTEGER NOT NULL REFERENCES users(id),
  uploaded_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS claim_status_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id    INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT    NOT NULL,
  note        TEXT,
  changed_by  INTEGER NOT NULL REFERENCES users(id),
  changed_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_policies_holder ON policies(holder_id);
CREATE INDEX IF NOT EXISTS idx_claims_policy   ON claims(policy_id);
CREATE INDEX IF NOT EXISTS idx_claims_status   ON claims(status);
CREATE INDEX IF NOT EXISTS idx_history_claim   ON claim_status_history(claim_id);
