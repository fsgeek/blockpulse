const { Pool } = require('pg');
const logger = require('./logger');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  logger.error('Unexpected database error', { error: err.message });
});

async function getBlocks(limit = 20) {
  const { rows } = await pool.query(
    'SELECT * FROM blocks ORDER BY height DESC LIMIT $1',
    [limit]
  );
  return rows;
}

async function getBlockByHeight(height) {
  const { rows } = await pool.query(
    'SELECT * FROM blocks WHERE height = $1',
    [height]
  );
  return rows[0] || null;
}

async function getTransactions(blockHeight, limit = 20, offset = 0) {
  const { rows } = await pool.query(
    'SELECT * FROM transactions WHERE block_height = $1 ORDER BY fee DESC LIMIT $2 OFFSET $3',
    [blockHeight, limit, offset]
  );
  return rows;
}

async function getTransactionCount(blockHeight) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS count FROM transactions WHERE block_height = $1',
    [blockHeight]
  );
  return rows[0].count;
}

async function insertBlock(block) {
  await pool.query(
    `INSERT INTO blocks (height, hash, time, n_tx, size, weight, fee)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (height) DO NOTHING`,
    [block.height, block.hash, block.time, block.n_tx, block.size, block.weight, block.fee]
  );
}

async function insertTransactions(txs) {
  if (txs.length === 0) return;
  const values = [];
  const params = [];
  txs.forEach((tx, i) => {
    const offset = i * 6;
    values.push(`($${offset+1}, $${offset+2}, $${offset+3}, $${offset+4}, $${offset+5}, $${offset+6})`);
    params.push(tx.tx_hash, tx.block_height, tx.size, tx.fee, tx.inputs, tx.outputs);
  });
  await pool.query(
    `INSERT INTO transactions (tx_hash, block_height, size, fee, inputs, outputs)
     VALUES ${values.join(', ')}
     ON CONFLICT (tx_hash) DO NOTHING`,
    params
  );
}

async function getBlockCount() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM blocks');
  return rows[0].count;
}

async function getLatestBlock() {
  const { rows } = await pool.query(
    'SELECT * FROM blocks ORDER BY height DESC LIMIT 1'
  );
  return rows[0] || null;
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
};
