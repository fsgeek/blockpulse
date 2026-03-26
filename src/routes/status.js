const { Router } = require('express');
const IORedis = require('ioredis');
const { Queue } = require('bullmq');
const db = require('../db');
const logger = require('../logger');

const router = Router();
const startTime = Date.now();

let redis = null;
const queues = {};

function getRedis() {
  if (!redis) {
    redis = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });
    redis.connect().catch(() => {});
  }
  return redis;
}

function getQueue(chain) {
  if (!queues[chain]) {
    queues[chain] = new Queue(`block-fetch-${chain}`, {
      connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }),
    });
  }
  return queues[chain];
}

async function getChainStatus(r, chain) {
  const prefix = `blockpulse:worker:${chain}`;
  const [lastSuccess, lastError, consecutiveFailures] = await Promise.all([
    r.get(`${prefix}:last_success`),
    r.get(`${prefix}:last_error`),
    r.get(`${prefix}:consecutive_failures`),
  ]);
  const failures = parseInt(consecutiveFailures) || 0;

  let apiStatus = 'healthy';
  if (failures >= 5) apiStatus = 'down';
  else if (failures >= 2) apiStatus = 'degraded';

  let queueDepth = 0;
  try {
    const q = getQueue(chain);
    const counts = await q.getJobCounts('waiting', 'active', 'delayed');
    queueDepth = counts.waiting + counts.active + counts.delayed;
  } catch {}

  return {
    status: apiStatus,
    last_success: lastSuccess,
    last_error: lastError,
    consecutive_failures: failures,
    queue_depth: queueDepth,
  };
}

router.get('/', async (req, res) => {
  try {
    const r = getRedis();
    const dbConnected = await db.isConnected();

    let redisConnected = false;
    try {
      await r.ping();
      redisConnected = true;
    } catch {}

    let btcStatus = { status: 'unknown', last_success: null, last_error: null, consecutive_failures: 0, queue_depth: 0 };
    let ethStatus = { status: 'unknown', last_success: null, last_error: null, consecutive_failures: 0, queue_depth: 0 };

    if (redisConnected) {
      [btcStatus, ethStatus] = await Promise.all([
        getChainStatus(r, 'btc'),
        getChainStatus(r, 'eth'),
      ]);
    }

    let blocksStored = 0;
    let lastBlockBtc = null;
    let lastBlockEth = null;
    if (dbConnected) {
      const [total, latestBtc, latestEth] = await Promise.all([
        db.getBlockCount(),
        db.getLatestBlock('btc'),
        db.getLatestBlock('eth'),
      ]);
      blocksStored = total;
      lastBlockBtc = latestBtc ? latestBtc.height : null;
      lastBlockEth = latestEth ? latestEth.height : null;
    }

    const worstApi = [btcStatus.status, ethStatus.status].includes('down') ? 'down'
      : [btcStatus.status, ethStatus.status].includes('degraded') ? 'degraded'
      : 'healthy';

    const overallStatus = !dbConnected || !redisConnected
      ? 'unhealthy'
      : worstApi !== 'healthy'
        ? 'degraded'
        : 'healthy';

    res.json({
      status: overallStatus,
      uptime_seconds: Math.floor((Date.now() - startTime) / 1000),
      database: dbConnected ? 'connected' : 'disconnected',
      redis: redisConnected ? 'connected' : 'disconnected',
      chains: {
        btc: {
          ...btcStatus,
          last_block_height: lastBlockBtc,
        },
        eth: {
          ...ethStatus,
          last_block_height: lastBlockEth,
        },
      },
      blocks_stored: blocksStored,
    });
  } catch (err) {
    logger.error('Status check failed', { error: err.message });
    res.status(500).json({ status: 'unhealthy', error: err.message });
  }
});

module.exports = router;
