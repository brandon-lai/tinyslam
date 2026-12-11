-- Tinyslam accounts, matches and ratings. Kept portable to Postgres: TEXT ids, BIGINT
-- millisecond timestamps, DOUBLE PRECISION ratings, JSON as TEXT, no AUTOINCREMENT, and no
-- SQLite-only functions in any query the Worker runs.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,          -- lower-cased, so names are unique ignoring case
  created_ms BIGINT NOT NULL,
  rating DOUBLE PRECISION NOT NULL DEFAULT 1200,
  rd DOUBLE PRECISION NOT NULL DEFAULT 350,
  vol DOUBLE PRECISION NOT NULL DEFAULT 0.06,
  matches INTEGER NOT NULL DEFAULT 0,     -- ranked matches finished, forfeits included
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  last_ranked_ms BIGINT,
  region TEXT NOT NULL DEFAULT 'XX',      -- continent of the last ranked queue
  quits INTEGER NOT NULL DEFAULT 0,       -- ranked forfeits by leaving in the last 24 h
  last_quit_ms BIGINT
);
CREATE INDEX accounts_rating ON accounts (rating);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,                    -- credential id, base64url
  account_id TEXT NOT NULL REFERENCES accounts (id),
  public_key TEXT NOT NULL,               -- COSE key, base64url
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT,
  created_ms BIGINT NOT NULL
);
CREATE INDEX passkeys_account ON passkeys (account_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,            -- SHA-256 of the bearer token; the token itself is never stored
  account_id TEXT NOT NULL REFERENCES accounts (id),
  created_ms BIGINT NOT NULL,
  expires_ms BIGINT NOT NULL
);
CREATE INDEX sessions_account ON sessions (account_id);

-- Passkey challenges and one-use queue tickets, each short-lived.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  challenge TEXT NOT NULL,
  data TEXT,
  who TEXT NOT NULL,                      -- HMAC of the caller's IP and the day, for rate limits; never the IP
  created_ms BIGINT NOT NULL,
  expires_ms BIGINT NOT NULL
);
CREATE INDEX challenges_who ON challenges (who, created_ms);

-- Every online match, with its seed and input log so Phase 5 can replay it exactly.
CREATE TABLE matches (
  id TEXT PRIMARY KEY,                    -- the room; writing the same match twice fails the whole batch
  mode TEXT NOT NULL,
  format TEXT NOT NULL,
  surface TEXT NOT NULL,
  time_of_day TEXT NOT NULL,
  weather TEXT NOT NULL,
  seed BIGINT NOT NULL,
  a_id TEXT,
  b_id TEXT,
  a_name TEXT NOT NULL,
  b_name TEXT NOT NULL,
  winner INTEGER NOT NULL,
  reason TEXT NOT NULL,
  score TEXT NOT NULL,
  ticks INTEGER NOT NULL,
  log TEXT NOT NULL,
  flags TEXT NOT NULL,
  ended_ms BIGINT NOT NULL
);
CREATE INDEX matches_ended ON matches (ended_ms);

-- One row per account per ranked match: the rating history and the profile stats.
CREATE TABLE match_players (
  match_id TEXT NOT NULL REFERENCES matches (id),
  seat INTEGER NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  opponent_id TEXT NOT NULL,
  won INTEGER NOT NULL,
  rating_before DOUBLE PRECISION NOT NULL,
  rating_after DOUBLE PRECISION NOT NULL,
  rd_before DOUBLE PRECISION NOT NULL,
  rd_after DOUBLE PRECISION NOT NULL,
  matches_after INTEGER NOT NULL,
  surface TEXT NOT NULL,
  stats TEXT NOT NULL,
  ended_ms BIGINT NOT NULL,
  PRIMARY KEY (match_id, seat)
);
-- The concurrency guard for the one-transaction update: each account's Nth ranked match can
-- be written once. Two updates racing from the same starting count can't both commit.
CREATE UNIQUE INDEX match_players_seq ON match_players (account_id, matches_after);
CREATE INDEX match_players_recent ON match_players (ended_ms);
