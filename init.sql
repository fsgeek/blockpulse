CREATE TABLE IF NOT EXISTS blocks (
  height      INTEGER PRIMARY KEY,
  hash        VARCHAR(64) NOT NULL UNIQUE,
  time        TIMESTAMPTZ NOT NULL,
  n_tx        INTEGER NOT NULL,
  size        INTEGER NOT NULL,
  weight      INTEGER NOT NULL,
  fee         BIGINT NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  tx_hash     VARCHAR(64) PRIMARY KEY,
  block_height INTEGER NOT NULL REFERENCES blocks(height),
  size        INTEGER,
  fee         BIGINT,
  inputs      INTEGER,
  outputs     INTEGER
);

CREATE INDEX IF NOT EXISTS idx_transactions_block ON transactions(block_height);
