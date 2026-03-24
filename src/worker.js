process.env.SERVICE_NAME = 'worker';

const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const db = require('./db');
const logger = require('./logger');

const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL_MS) || 30000;
const BLOCKCHAIN_API = 'https://blockchain.info';

const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const statusRedis = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
const queue = new Queue('block-fetch', { connection });

let lastKnownHeight = null;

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
    const res = await fetch(`${BLOCKCHAIN_API}/latestblock`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    await updateWorkerStatus(true);

    if (data.height !== lastKnownHeight) {
      lastKnownHeight = data.height;
      const existing = await db.getBlockByHeight(data.height);
      if (!existing) {
        await queue.add('fetch-block', { height: data.height });
        logger.info('New block detected, queued for fetch', { height: data.height });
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
  const res = await fetch(`${BLOCKCHAIN_API}/block-height/${height}?format=json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const block = data.blocks[0];

  await db.insertBlock({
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
    block_height: block.height,
    size: tx.size,
    fee: tx.fee,
    inputs: tx.inputs.length,
    outputs: tx.out.length,
  }));

  if (txs.length > 0) {
    await db.insertTransactions(txs);
  }

  logger.info('Block stored', { height, hash: block.hash, transactions: txs.length });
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
    const res = await fetch(`${BLOCKCHAIN_API}/latestblock`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const latest = await res.json();
    lastKnownHeight = latest.height;

    for (let i = 0; i < 5; i++) {
      const height = latest.height - i;
      await queue.add('fetch-block', { height }, { priority: i });
    }
    await updateWorkerStatus(true);
  } catch (err) {
    await updateWorkerStatus(false, err.message);
    logger.error('Seeding failed', { error: err.message });
  }
}

async function start() {
  logger.info('Worker starting', { pollInterval: POLL_INTERVAL });
  await seed();
  setInterval(pollLatestBlock, POLL_INTERVAL);
  await pollLatestBlock();
}

start().catch((err) => {
  logger.error('Worker failed to start', { error: err.message });
  process.exit(1);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('Worker shutting down');
  await worker.close();
  await queue.close();
  await connection.quit();
  await statusRedis.quit();
  process.exit(0);
});
