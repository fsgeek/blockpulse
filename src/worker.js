process.env.SERVICE_NAME = `worker-${process.env.CHAIN || 'unknown'}`;

const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const db = require('./db');
const logger = require('./logger');

const CHAIN = process.env.CHAIN;
if (!CHAIN || !['btc', 'eth'].includes(CHAIN)) {
  console.error('CHAIN env must be "btc" or "eth"');
  process.exit(1);
}

const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL_MS) || 30000;
const QUEUE_NAME = `block-fetch-${CHAIN}`;

const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const statusRedis = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
const queue = new Queue(QUEUE_NAME, { connection });

let lastKnownHeight = null;

// --- Shared helpers ---

async function updateWorkerStatus(success, error = null) {
  const prefix = `blockpulse:worker:${CHAIN}`;
  if (success) {
    await statusRedis.set(`${prefix}:last_success`, new Date().toISOString());
    await statusRedis.set(`${prefix}:consecutive_failures`, '0');
    await statusRedis.del(`${prefix}:last_error`);
  } else {
    const failures = parseInt(await statusRedis.get(`${prefix}:consecutive_failures`) || '0') + 1;
    await statusRedis.set(`${prefix}:consecutive_failures`, String(failures));
    await statusRedis.set(`${prefix}:last_error`, error);
  }
}

// --- Bitcoin ---

const BTC_API = 'https://blockchain.info';

async function btcPollLatest() {
  const res = await fetch(`${BTC_API}/latestblock`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.height;
}

async function btcFetchAndStore(height) {
  const res = await fetch(`${BTC_API}/block-height/${height}?format=json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const block = data.blocks[0];

  await db.insertBlock({
    chain: 'btc',
    height: block.height,
    hash: block.hash,
    time: new Date(block.time * 1000),
    n_tx: block.n_tx,
    size: block.size,
    weight: block.weight,
    fee: block.fee,
  });

  const txs = block.tx.slice(0, 50).map((tx) => ({
    tx_hash: tx.hash,
    chain: 'btc',
    block_height: block.height,
    tx_size: tx.size,
    tx_fee: tx.fee,
    inputs: tx.inputs.length,
    outputs: tx.out.length,
  }));

  if (txs.length > 0) await db.insertTransactions(txs);
  logger.info('Block stored', { chain: 'btc', height, hash: block.hash, transactions: txs.length });
}

// --- Ethereum ---

const ETH_RPC_URL = process.env.ETH_RPC_URL || 'https://eth.llamarpc.com';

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

async function ethPollLatest() {
  const heightHex = await rpcCall('eth_blockNumber');
  return hexToInt(heightHex);
}

async function ethFetchAndStore(height) {
  const block = await rpcCall('eth_getBlockByNumber', ['0x' + height.toString(16), true]);
  if (!block) throw new Error(`Block ${height} not found`);

  const gasUsed = hexToInt(block.gasUsed);
  const baseFee = hexToInt(block.baseFeePerGas || '0x0');
  const burnedFees = BigInt(gasUsed) * BigInt(baseFee);

  await db.insertBlock({
    chain: 'eth',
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

  const txs = block.transactions.slice(0, 50).map((tx) => ({
    tx_hash: tx.hash,
    chain: 'eth',
    block_height: height,
    from_addr: tx.from,
    to_addr: tx.to,
    value_wei: hexToBigInt(tx.value),
    gas_used: hexToInt(tx.gas),
    gas_price: hexToInt(tx.gasPrice || '0x0'),
    tx_type: hexToInt(tx.type || '0x0'),
  }));

  if (txs.length > 0) await db.insertTransactions(txs);
  logger.info('Block stored', { chain: 'eth', height, hash: block.hash, transactions: txs.length, validator: block.miner });
}

// --- Generic polling logic ---

const pollLatest = CHAIN === 'btc' ? btcPollLatest : ethPollLatest;
const fetchAndStore = CHAIN === 'btc' ? btcFetchAndStore : ethFetchAndStore;

async function poll() {
  try {
    const height = await pollLatest();
    await updateWorkerStatus(true);

    if (height !== lastKnownHeight) {
      lastKnownHeight = height;
      const existing = await db.getBlockByHeight(CHAIN, height);
      if (!existing) {
        await queue.add('fetch-block', { height });
        logger.info('New block detected, queued for fetch', { chain: CHAIN, height });
      }
    }
  } catch (err) {
    await updateWorkerStatus(false, err.message);
    logger.warn('upstream fetch failed', { chain: CHAIN, error: err.message, retry_in: POLL_INTERVAL / 1000 });
  }
}

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    logger.info('Processing block fetch job', { chain: CHAIN, height: job.data.height });
    await fetchAndStore(job.data.height);
  },
  { connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }) }
);

worker.on('failed', (job, err) => {
  logger.error('Block fetch job failed', { chain: CHAIN, height: job?.data?.height, error: err.message });
});

async function seed() {
  const count = await db.getBlockCount(CHAIN);
  if (count > 0) {
    logger.info('Database already has blocks, skipping seed', { chain: CHAIN, count });
    return;
  }

  logger.info('Database empty, seeding last 5 blocks', { chain: CHAIN });
  try {
    const latestHeight = await pollLatest();
    lastKnownHeight = latestHeight;

    for (let i = 0; i < 5; i++) {
      await queue.add('fetch-block', { height: latestHeight - i }, { priority: i });
    }
    await updateWorkerStatus(true);
  } catch (err) {
    await updateWorkerStatus(false, err.message);
    logger.error('Seeding failed', { chain: CHAIN, error: err.message });
  }
}

async function start() {
  logger.info('Worker starting', { chain: CHAIN, pollInterval: POLL_INTERVAL });
  await seed();
  setInterval(poll, POLL_INTERVAL);
  await poll();
}

start().catch((err) => {
  logger.error('Worker failed to start', { chain: CHAIN, error: err.message });
  process.exit(1);
});

process.on('SIGTERM', async () => {
  logger.info('Worker shutting down', { chain: CHAIN });
  await worker.close();
  await queue.close();
  await connection.quit();
  await statusRedis.quit();
  process.exit(0);
});
