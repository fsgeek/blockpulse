CREATE TABLE IF NOT EXISTS blocks (
  chain       VARCHAR(3) NOT NULL,
  height      INTEGER NOT NULL,
  hash        VARCHAR(66) NOT NULL,
  time        TIMESTAMPTZ NOT NULL,
  n_tx        INTEGER NOT NULL,
  size        INTEGER NOT NULL,
  -- Bitcoin fields (nullable for ETH)
  weight      INTEGER,
  fee         BIGINT,
  -- Ethereum fields (nullable for BTC)
  validator   VARCHAR(42),
  gas_used    BIGINT,
  gas_limit   BIGINT,
  base_fee    BIGINT,
  burned_fees BIGINT,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chain, height)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_blocks_hash ON blocks(hash);

CREATE TABLE IF NOT EXISTS transactions (
  tx_hash      VARCHAR(66) PRIMARY KEY,
  chain        VARCHAR(3) NOT NULL,
  block_height INTEGER NOT NULL,
  -- Bitcoin fields
  tx_size      INTEGER,
  tx_fee       BIGINT,
  inputs       INTEGER,
  outputs      INTEGER,
  -- Ethereum fields
  from_addr    VARCHAR(42),
  to_addr      VARCHAR(42),
  value_wei    NUMERIC,
  gas_used     BIGINT,
  gas_price    BIGINT,
  tx_type      SMALLINT,
  FOREIGN KEY (chain, block_height) REFERENCES blocks(chain, height)
);

CREATE INDEX IF NOT EXISTS idx_transactions_block ON transactions(chain, block_height);

CREATE TABLE IF NOT EXISTS audit_log (
  id          SERIAL PRIMARY KEY,
  ts          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  event       VARCHAR(30) NOT NULL,
  username    VARCHAR(50),
  role        VARCHAR(20),
  method      VARCHAR(10),
  path        VARCHAR(255),
  ip          VARCHAR(45),
  result      VARCHAR(10) NOT NULL,
  detail      TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log(ts DESC);

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(60) NOT NULL,
  role          VARCHAR(20) NOT NULL DEFAULT 'viewer',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
