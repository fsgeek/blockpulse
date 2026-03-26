const { Pool } = require('pg');
const logger = require('./logger');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  logger.error('Unexpected database error', { error: err.message });
});

async function getBlocks(chain, limit = 20) {
  if (chain) {
    const { rows } = await pool.query(
      'SELECT * FROM blocks WHERE chain = $1 ORDER BY height DESC LIMIT $2',
      [chain, limit]
    );
    return rows;
  }
  const { rows } = await pool.query(
    'SELECT * FROM blocks ORDER BY time DESC LIMIT $1',
    [limit]
  );
  return rows;
}

async function getBlockByHeight(chain, height) {
  const { rows } = await pool.query(
    'SELECT * FROM blocks WHERE chain = $1 AND height = $2',
    [chain, height]
  );
  return rows[0] || null;
}

async function getTransactions(chain, blockHeight, limit = 20, offset = 0) {
  const { rows } = await pool.query(
    'SELECT * FROM transactions WHERE chain = $1 AND block_height = $2 ORDER BY tx_hash LIMIT $3 OFFSET $4',
    [chain, blockHeight, limit, offset]
  );
  return rows;
}

async function getTransactionCount(chain, blockHeight) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS count FROM transactions WHERE chain = $1 AND block_height = $2',
    [chain, blockHeight]
  );
  return rows[0].count;
}

async function insertBlock(block) {
  await pool.query(
    `INSERT INTO blocks (chain, height, hash, time, n_tx, size, weight, fee, validator, gas_used, gas_limit, base_fee, burned_fees)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (chain, height) DO NOTHING`,
    [block.chain, block.height, block.hash, block.time, block.n_tx, block.size,
     block.weight || null, block.fee || null,
     block.validator || null, block.gas_used || null, block.gas_limit || null,
     block.base_fee || null, block.burned_fees || null]
  );
}

async function insertTransactions(txs) {
  if (txs.length === 0) return;
  const values = [];
  const params = [];
  txs.forEach((tx, i) => {
    const o = i * 13;
    values.push(`($${o+1}, $${o+2}, $${o+3}, $${o+4}, $${o+5}, $${o+6}, $${o+7}, $${o+8}, $${o+9}, $${o+10}, $${o+11}, $${o+12}, $${o+13})`);
    params.push(
      tx.tx_hash, tx.chain, tx.block_height,
      tx.tx_size || null, tx.tx_fee || null, tx.inputs || null, tx.outputs || null,
      tx.from_addr || null, tx.to_addr || null, tx.value_wei || null,
      tx.gas_used || null, tx.gas_price || null, tx.tx_type || null
    );
  });
  await pool.query(
    `INSERT INTO transactions (tx_hash, chain, block_height, tx_size, tx_fee, inputs, outputs, from_addr, to_addr, value_wei, gas_used, gas_price, tx_type)
     VALUES ${values.join(', ')}
     ON CONFLICT (tx_hash) DO NOTHING`,
    params
  );
}

async function getBlockCount(chain) {
  if (chain) {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM blocks WHERE chain = $1', [chain]);
    return rows[0].count;
  }
  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM blocks');
  return rows[0].count;
}

async function getLatestBlock(chain) {
  if (chain) {
    const { rows } = await pool.query(
      'SELECT * FROM blocks WHERE chain = $1 ORDER BY height DESC LIMIT 1', [chain]
    );
    return rows[0] || null;
  }
  const { rows } = await pool.query('SELECT * FROM blocks ORDER BY time DESC LIMIT 1');
  return rows[0] || null;
}

async function insertAuditLog(entry) {
  await pool.query(
    `INSERT INTO audit_log (event, username, role, method, path, ip, result, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [entry.event, entry.username || null, entry.role || null,
     entry.method || null, entry.path || null, entry.ip || null,
     entry.result, entry.detail || null]
  );
}

async function getAuditLog(limit = 50) {
  const { rows } = await pool.query(
    'SELECT * FROM audit_log ORDER BY ts DESC LIMIT $1',
    [limit]
  );
  return rows;
}

async function isConnected() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  pool,
  getBlocks,
  getBlockByHeight,
  getTransactions,
  getTransactionCount,
  insertBlock,
  insertTransactions,
  getBlockCount,
  getLatestBlock,
  isConnected,
  insertAuditLog,
  getAuditLog,
};
