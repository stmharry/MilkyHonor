-- Private season-one projection. Only publicLadderRow may publish a row.
CREATE TABLE ladder (
  account_id TEXT PRIMARY KEY NOT NULL,
  stars INTEGER NOT NULL, mmr INTEGER NOT NULL, wins INTEGER NOT NULL,
  losses INTEGER NOT NULL, mvps INTEGER NOT NULL, avatar TEXT NOT NULL, name TEXT NOT NULL
);
CREATE INDEX ladder_stars_mmr ON ladder(stars DESC, mmr DESC, account_id ASC);
CREATE INDEX ladder_rank ON ladder(stars DESC, wins DESC, mmr DESC, account_id ASC);

-- Share one eligibility rule between backfill and single-account refreshes.
-- A handle must agree with its registry row before it can replace a game name.
-- SQLite lower() only covers ASCII. Account writers normalize Unicode keys.
-- Mirror validRanked with ten required safe integers and one optional room
-- code. json_extract alone conflates true with 1. Reject extra keys too.
CREATE VIEW ladder_source AS
SELECT a.id AS account_id,
  json_extract(a.data, '$.ranked.stars') AS stars,
  json_extract(a.data, '$.ranked.mmr') AS mmr,
  json_extract(a.data, '$.ranked.wins') AS wins,
  json_extract(a.data, '$.ranked.losses') AS losses,
  json_extract(a.data, '$.ranked.mvps') AS mvps,
  json_extract(a.data, '$.player.avatar') AS avatar,
  coalesce(h.name, json_extract(a.data, '$.player.name')) AS name
FROM accounts a LEFT JOIN handles h ON h.account_id = a.id
WHERE length(a.id) = 24 AND length(CAST(a.id AS BLOB)) = 24 AND a.id NOT GLOB '*[^0-9a-f]*'
  AND length(CAST(a.data AS BLOB)) <= 65536 AND json_valid(a.data)
  AND a.revision BETWEEN 1 AND 9007199254740991
  AND json_type(a.data, '$.revision') = 'integer' AND json_extract(a.data, '$.revision') = a.revision
  AND json_type(a.data, '$.profile') = 'object' AND json_type(a.data, '$.welcomeGranted') = 'true'
  AND json_type(a.data, '$.updatedAt') = 'integer' AND json_extract(a.data, '$.updatedAt') BETWEEN 0 AND 9007199254740991
  AND json_type(a.data, '$.claims') = 'array' AND json_type(a.data, '$.results') = 'array'
  AND json_type(a.data, '$.received') = 'array'
  AND json_type(a.data, '$.lastRanked') = 'object'
  AND json_type(a.data, '$.lastRanked.id') = 'text' AND length(json_extract(a.data, '$.lastRanked.id')) BETWEEN 16 AND 64
  AND json_type(a.data, '$.lastRanked.delta') = 'integer' AND json_extract(a.data, '$.lastRanked.delta') BETWEEN -1 AND 1
  AND json_type(a.data, '$.lastRanked.afk') IN ('true', 'false')
  AND json_type(a.data, '$.lastRanked.protected') IN ('true', 'false')
  AND json_type(a.data, '$.lastRanked.bonus') = 'integer' AND json_extract(a.data, '$.lastRanked.bonus') BETWEEN 0 AND 35
  AND json_type(a.data, '$.player') = 'object' AND json_type(a.data, '$.player.name') = 'text'
  AND length(json_extract(a.data, '$.player.name')) <= 24
  AND json_extract(a.data, '$.player.avatar') IN (
    'frog','powder','bean','sigma','dog','cat','mouse','rabbit','rooster','fish','soy','tea','little','egg','veil','bottle','trickster','mai'
  )
  AND ((h.account_id IS NULL AND json_type(a.data, '$.handle') IS NULL)
    OR (json_type(a.data, '$.handle') = 'text' AND h.name = json_extract(a.data, '$.handle')
      AND length(h.name) BETWEEN 1 AND 14 AND h.key <> ''
      AND (h.name GLOB '*[^ -~]*' OR h.key = lower(h.name))))
  AND json_type(a.data, '$.ranked') = 'object'
  AND (json_extract(a.data, '$.ranked.wins') > 0 OR json_extract(a.data, '$.ranked.losses') > 0)
  AND (
    SELECT count(DISTINCT key) = 10 + (json_type(a.data, '$.ranked.activeMatchCode') IS NOT NULL)
      AND count(*) = count(DISTINCT key)
      AND min(CASE
        WHEN key = 'activeMatchCode' THEN type = 'text' AND length(value) BETWEEN 4 AND 6
          AND value NOT GLOB '*[^A-Z0-9]*' AND length(CAST(value AS BLOB)) = length(value)
        WHEN type NOT IN ('integer', 'real') OR value <> CAST(value AS INTEGER) THEN 0
        WHEN key = 'season' THEN value = 1
        WHEN key = 'protection' THEN value BETWEEN 0 AND 100
        WHEN key = 'mmr' THEN value BETWEEN 0 AND 5000
        WHEN key IN ('stars', 'wins', 'losses', 'peakStars', 'streak', 'mvps', 'cooldownUntil')
          THEN value BETWEEN 0 AND 9007199254740991
        ELSE 0 END)
    FROM json_each(a.data, '$.ranked')
  );

INSERT INTO ladder SELECT * FROM ladder_source;

-- Inserting an ID into the view requests a refresh. Both generations of
-- room workers, imports in either order and handle changes run this inside
-- their original transaction. Wallet, cooldown and active-room changes
-- leave an identical ladder row and both ordering indexes untouched.
CREATE TRIGGER ladder_refresh INSTEAD OF INSERT ON ladder_source
BEGIN
  DELETE FROM ladder WHERE account_id = NEW.account_id
    AND NOT EXISTS (SELECT 1 FROM ladder_source WHERE account_id = NEW.account_id);
  INSERT INTO ladder SELECT * FROM ladder_source WHERE account_id = NEW.account_id
    ON CONFLICT(account_id) DO UPDATE SET
      stars = excluded.stars, mmr = excluded.mmr, wins = excluded.wins, losses = excluded.losses,
      mvps = excluded.mvps, avatar = excluded.avatar, name = excluded.name
    WHERE (stars, mmr, wins, losses, mvps, avatar, name) IS NOT
      (excluded.stars, excluded.mmr, excluded.wins, excluded.losses, excluded.mvps, excluded.avatar, excluded.name);
END;

CREATE TRIGGER ladder_account_insert AFTER INSERT ON accounts
BEGIN
  INSERT INTO ladder_source(account_id) VALUES (NEW.id);
END;
CREATE TRIGGER ladder_account_update AFTER UPDATE ON accounts
BEGIN
  DELETE FROM ladder WHERE account_id = OLD.id AND OLD.id <> NEW.id;
  INSERT INTO ladder_source(account_id) VALUES (NEW.id);
END;
CREATE TRIGGER ladder_account_delete AFTER DELETE ON accounts
BEGIN
  DELETE FROM ladder WHERE account_id = OLD.id;
END;
CREATE TRIGGER ladder_handle_insert AFTER INSERT ON handles
BEGIN
  INSERT INTO ladder_source(account_id) VALUES (NEW.account_id);
END;
CREATE TRIGGER ladder_handle_update AFTER UPDATE ON handles
BEGIN
  INSERT INTO ladder_source(account_id) SELECT OLD.account_id WHERE OLD.account_id <> NEW.account_id;
  INSERT INTO ladder_source(account_id) VALUES (NEW.account_id);
END;
CREATE TRIGGER ladder_handle_delete AFTER DELETE ON handles
BEGIN
  INSERT INTO ladder_source(account_id) VALUES (OLD.account_id);
END;
