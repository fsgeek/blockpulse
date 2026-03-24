const { Router } = require('express');
const db = require('../db');
const logger = require('../logger');

const router = Router();

router.get('/', async (req, res) => {
  try {
    const blocks = await db.getBlocks(20);
    res.json(blocks);
  } catch (err) {
    logger.error('Failed to fetch blocks', { error: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:height', async (req, res) => {
  try {
    const height = parseInt(req.params.height, 10);
    if (isNaN(height)) {
      return res.status(400).json({ error: 'Invalid block height' });
    }
    const block = await db.getBlockByHeight(height);
    if (!block) {
      return res.status(404).json({ error: 'Block not found' });
    }
    res.json(block);
  } catch (err) {
    logger.error('Failed to fetch block', { error: err.message, height: req.params.height });
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:height/transactions', async (req, res) => {
  try {
    const height = parseInt(req.params.height, 10);
    if (isNaN(height)) {
      return res.status(400).json({ error: 'Invalid block height' });
    }
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const [transactions, total] = await Promise.all([
      db.getTransactions(height, limit, offset),
      db.getTransactionCount(height),
    ]);
    res.json({ transactions, total, limit, offset });
  } catch (err) {
    logger.error('Failed to fetch transactions', { error: err.message, height: req.params.height });
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
