const { Router } = require('express');
const IORedis = require('ioredis');
const { Queue } = require('bullmq');
const db = require('../db');
const logger = require('../logger');

const router = Router();
const startTime = Date.now();

let redis = null;
let queue = null;

function getRedis() {
  if (!redis) {
    redis = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });
    redis.connect().catch(() => {});
  }
  return redis;
}

function getQueue() {
  if (!queue) {
    queue = new Queue('block-fetch', {
      connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }),
    });
  }
  return queue;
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

    let lastSuccess = null;
    let lastError = null;
    let consecutiveFailures = 0;
    let queueDepth = 0;

    if (redisConnected) {
      [lastSuccess, lastError, consecutiveFailures] = await Promise.all([
        r.get('blockpulse:worker:last_success'),
        r.get('blockpulse:worker:last_error'),
        r.get('blockpulse:worker:consecutive_failures'),
      ]);
      consecutiveFailures = parseInt(consecutiveFailures) || 0;
      try {
        const q = getQueue();
        const counts = await q.getJobCounts('waiting', 'active', 'delayed');
        queueDepth = counts.waiting + counts.active + counts.delayed;
      } catch {}
    }

    let apiStatus = 'healthy';
    if (consecutiveFailures >= 5) apiStatus = 'down';
    else if (consecutiveFailures >= 2) apiStatus = 'degraded';

    let blocksStored = 0;
    let lastBlockHeight = null;
    if (dbConnected) {
      blocksStored = await db.getBlockCount();
      const latest = await db.getLatestBlock();
      if (latest) lastBlockHeight = latest.height;
    }

    const overallStatus = !dbConnected || !redisConnected
      ? 'unhealthy'
      : apiStatus !== 'healthy'
        ? 'degraded'
        : 'healthy';

    res.json({
      status: overallStatus,
      uptime_seconds: Math.floor((Date.now() - startTime) / 1000),
      database: dbConnected ? 'connected' : 'disconnected',
      redis: redisConnected ? 'connected' : 'disconnected',
      blockchain_api: {
        status: apiStatus,
        last_success: lastSuccess,
        last_error: lastError,
        consecutive_failures: consecutiveFailures,
      },
      last_block_height: lastBlockHeight,
      blocks_stored: blocksStored,
      queue_depth: queueDepth,
    });
  } catch (err) {
    logger.error('Status check failed', { error: err.message });
    res.status(500).json({ status: 'unhealthy', error: err.message });
  }
});

module.exports = router;
