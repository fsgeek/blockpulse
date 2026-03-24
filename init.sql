CREATE TABLE IF NOT EXISTS blocks (
  height      INTEGER PRIMARY KEY,
  hash        VARCHAR(66) NOT NULL UNIQUE,
  time        TIMESTAMPTZ NOT NULL,
  validator   VARCHAR(42) NOT NULL,
  n_tx        INTEGER NOT NULL,
  gas_used    BIGINT NOT NULL,
  gas_limit   BIGINT NOT NULL,
  base_fee    BIGINT NOT NULL,
  burned_fees BIGINT NOT NULL,
  size        INTEGER NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  tx_hash      VARCHAR(66) PRIMARY KEY,
  block_height INTEGER NOT NULL REFERENCES blocks(height),
  from_addr    VARCHAR(42),
  to_addr      VARCHAR(42),
  value_wei    NUMERIC NOT NULL DEFAULT 0,
  gas_used     BIGINT,
  gas_price    BIGINT,
  tx_type      SMALLINT
);

CREATE INDEX IF NOT EXISTS idx_transactions_block ON transactions(block_height);
