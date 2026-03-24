process.env.SERVICE_NAME = 'worker';

const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const db = require('./db');
const logger = require('./logger');

const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL_MS) || 30000;
const ETH_RPC_URL = process.env.ETH_RPC_URL || 'https://eth.llamarpc.com';

const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const statusRedis = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
const queue = new Queue('block-fetch', { connection });

let lastKnownHeight = null;

// Ethereum returns hex values - parse them
function hexToInt(hex) {
  if (!hex || hex === '0x') return 0;
  return parseInt(hex, 16);
}

function hexToBigInt(hex) {
  if (!hex || hex === '0x') return '0';
  return BigInt(hex).toString();
}

async function rpcCall(method, params = []) {
  const res = await fetch(ETH_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
}

async function updateWorkerStatus(success, error = null) {
  if (success) {
    await statusRedis.set('blockpulse:worker:last_success', new Date().toISOString());
    await statusRedis.set('blockpulse:worker:consecutive_failures', '0');
    await statusRedis.del('blockpulse:worker:last_error');
  } else {
    const failures = parseInt(await statusRedis.get('blockpulse:worker:consecutive_failures') || '0') + 1;
    await statusRedis.set('blockpulse:worker:consecutive_failures', String(failures));
    await statusRedis.set('blockpulse:worker:last_error', error);
  }
}

async function pollLatestBlock() {
  try {
    const heightHex = await rpcCall('eth_blockNumber');
    const height = hexToInt(heightHex);

    await updateWorkerStatus(true);

    if (height !== lastKnownHeight) {
      lastKnownHeight = height;
      const existing = await db.getBlockByHeight(height);
      if (!existing) {
        await queue.add('fetch-block', { height });
        logger.info('New block detected, queued for fetch', { height });
      }
    }
  } catch (err) {
    await updateWorkerStatus(false, err.message);
    logger.warn('upstream fetch failed', {
      error: err.message,
      retry_in: POLL_INTERVAL / 1000,
    });
  }
}

async function fetchAndStoreBlock(height) {
  const block = await rpcCall('eth_getBlockByNumber', ['0x' + height.toString(16), true]);
  if (!block) throw new Error(`Block ${height} not found`);

  const gasUsed = hexToInt(block.gasUsed);
  const baseFee = hexToInt(block.baseFeePerGas || '0x0');
  const burnedFees = BigInt(gasUsed) * BigInt(baseFee);

  await db.insertBlock({
    height,
    hash: block.hash,
    time: new Date(hexToInt(block.timestamp) * 1000),
    validator: block.miner,
    n_tx: block.transactions.length,
    gas_used: gasUsed,
    gas_limit: hexToInt(block.gasLimit),
    base_fee: baseFee,
    burned_fees: burnedFees.toString(),
    size: hexToInt(block.size),
  });

  // Store first 50 transactions
  const txs = block.transactions.slice(0, 50).map((tx) => ({
    tx_hash: tx.hash,
    block_height: height,
    from_addr: tx.from,
    to_addr: tx.to,
    value_wei: hexToBigInt(tx.value),
    gas_used: hexToInt(tx.gas),
    gas_price: hexToInt(tx.gasPrice || '0x0'),
    tx_type: hexToInt(tx.type || '0x0'),
  }));

  if (txs.length > 0) {
    await db.insertTransactions(txs);
  }

  logger.info('Block stored', { height, hash: block.hash, transactions: txs.length, validator: block.miner });
}

const worker = new Worker(
  'block-fetch',
  async (job) => {
    logger.info('Processing block fetch job', { height: job.data.height });
    await fetchAndStoreBlock(job.data.height);
  },
  { connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }) }
);

worker.on('failed', (job, err) => {
  logger.error('Block fetch job failed', { height: job?.data?.height, error: err.message });
});

async function seed() {
  const count = await db.getBlockCount();
  if (count > 0) {
    logger.info('Database already has blocks, skipping seed', { count });
    return;
  }

  logger.info('Database empty, seeding last 5 blocks');
  try {
    const heightHex = await rpcCall('eth_blockNumber');
    const latestHeight = hexToInt(heightHex);
    lastKnownHeight = latestHeight;

    for (let i = 0; i < 5; i++) {
      const height = latestHeight - i;
      await queue.add('fetch-block', { height }, { priority: i });
    }
    await updateWorkerStatus(true);
  } catch (err) {
    await updateWorkerStatus(false, err.message);
    logger.error('Seeding failed', { error: err.message });
  }
}

async function start() {
  logger.info('Worker starting', { pollInterval: POLL_INTERVAL, rpcUrl: ETH_RPC_URL });
  await seed();
  setInterval(pollLatestBlock, POLL_INTERVAL);
  await pollLatestBlock();
}

start().catch((err) => {
  logger.error('Worker failed to start', { error: err.message });
  process.exit(1);
});

process.on('SIGTERM', async () => {
  logger.info('Worker shutting down');
  await worker.close();
  await queue.close();
  await connection.quit();
  await statusRedis.quit();
  process.exit(0);
});
