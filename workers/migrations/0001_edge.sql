-- Each wallet change is published in the same D1 batch as its ledger entries.
-- Writers check a revision predicate by inserting it here before any mutation.
-- CHECK failures abort the entire batch. Successful checks leave no rows.
CREATE TABLE mutation_guard (ok INTEGER NOT NULL CHECK (ok = 1));
CREATE TRIGGER clear_guard AFTER INSERT ON mutation_guard
BEGIN
  DELETE FROM mutation_guard WHERE rowid = NEW.rowid;
END;

CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL CHECK (revision >= 0)
);
CREATE TABLE handles (
  key TEXT PRIMARY KEY NOT NULL, account_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL
);
CREATE TABLE sessions (
  key TEXT PRIMARY KEY NOT NULL, expires INTEGER NOT NULL, data TEXT NOT NULL CHECK (json_valid(data))
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE grants (
  key TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, expires INTEGER NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data))
);
CREATE INDEX grants_expiry ON grants(expires);
CREATE TABLE friend_requests (
  sender TEXT NOT NULL, recipient TEXT NOT NULL, CHECK (sender <> recipient),
  PRIMARY KEY(sender, recipient)
);
CREATE INDEX requests_incoming ON friend_requests(recipient, sender);
CREATE TABLE friends (
  a TEXT NOT NULL, b TEXT NOT NULL, CHECK (a < b), PRIMARY KEY(a, b)
);
CREATE INDEX friends_by_b ON friends(b, a);
CREATE TABLE gifts (
  account_id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL CHECK (revision >= 0)
);
CREATE TABLE settlements (
  account_id TEXT NOT NULL, match_id TEXT NOT NULL, PRIMARY KEY(account_id, match_id)
);
CREATE TABLE matches (
  id TEXT PRIMARY KEY NOT NULL, ended_at INTEGER NOT NULL, data TEXT NOT NULL CHECK (json_valid(data))
);
CREATE INDEX recent_matches ON matches(ended_at DESC, id);
CREATE TABLE IF NOT EXISTS runtime_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
INSERT INTO runtime_state(key, value) VALUES ('ACTIVE_ROOM_SLOT', 'a');
-- A generation protects reused codes from a late release. No payloads or
-- player identities are needed to enforce the deployment interlock.
CREATE TABLE room_leases (
  code TEXT PRIMARY KEY NOT NULL, generation TEXT NOT NULL, slot TEXT NOT NULL CHECK(slot IN ('a','b')),
  expires INTEGER NOT NULL
);
CREATE INDEX room_leases_by_slot ON room_leases(slot, expires);
