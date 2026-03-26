const request = require('supertest');

jest.mock('../db', () => ({
  getBlocks: jest.fn(),
  getBlockByHeight: jest.fn(),
  getTransactions: jest.fn(),
  getTransactionCount: jest.fn(),
  isConnected: jest.fn(),
  getBlockCount: jest.fn(),
  getLatestBlock: jest.fn(),
  pool: { on: jest.fn() },
}));

jest.mock('ioredis', () => {
  const mockRedis = {
    ping: jest.fn().mockResolvedValue('PONG'),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    connect: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    quit: jest.fn(),
  };
  return jest.fn(() => mockRedis);
});

jest.mock('bullmq', () => ({
  Queue: jest.fn(() => ({
    getJobCounts: jest.fn().mockResolvedValue({ waiting: 0, active: 0, delayed: 0 }),
    close: jest.fn(),
  })),
  Worker: jest.fn(() => ({
    on: jest.fn(),
    close: jest.fn(),
  })),
}));

const app = require('../server');
const db = require('../db');

describe('GET /api/blocks', () => {
  it('returns blocks for a specific chain', async () => {
    const mockBlocks = [
      { chain: 'btc', height: 942062, hash: 'abc123', time: '2026-01-01T00:00:00Z', n_tx: 1669, size: 816208, weight: 2199535, fee: 1389007 },
    ];
    db.getBlocks.mockResolvedValue(mockBlocks);

    const res = await request(app).get('/api/blocks?chain=btc');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toHaveProperty('chain', 'btc');
    expect(res.body[0]).toHaveProperty('height');
  });

  it('returns blocks for all chains when no filter', async () => {
    const mockBlocks = [
      { chain: 'eth', height: 19000000, hash: '0xabc', time: '2026-01-01T00:00:00Z', n_tx: 150, size: 50000, validator: '0x1234', gas_used: 15000000 },
      { chain: 'btc', height: 942062, hash: 'abc123', time: '2026-01-01T00:00:00Z', n_tx: 1669, size: 816208, weight: 2199535, fee: 1389007 },
    ];
    db.getBlocks.mockResolvedValue(mockBlocks);

    const res = await request(app).get('/api/blocks');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

describe('GET /api/blocks/:chain/:height', () => {
  it('returns a single block', async () => {
    const mockBlock = { chain: 'eth', height: 19000000, hash: '0xabc123', time: '2026-01-01T00:00:00Z', validator: '0x1234', n_tx: 150, gas_used: 15000000, gas_limit: 30000000, base_fee: 20000000000, burned_fees: '300000000000000000', size: 50000 };
    db.getBlockByHeight.mockResolvedValue(mockBlock);

    const res = await request(app).get('/api/blocks/eth/19000000');
    expect(res.status).toBe(200);
    expect(res.body.height).toBe(19000000);
    expect(res.body.chain).toBe('eth');
    expect(res.body.validator).toBe('0x1234');
  });

  it('returns 404 for unknown block', async () => {
    db.getBlockByHeight.mockResolvedValue(null);
    const res = await request(app).get('/api/blocks/btc/999999');
    expect(res.status).toBe(404);
  });
});

describe('GET /status', () => {
  it('returns health information for both chains', async () => {
    db.isConnected.mockResolvedValue(true);
    db.getBlockCount.mockResolvedValue(10);
    db.getLatestBlock.mockResolvedValue({ height: 100 });

    const res = await request(app).get('/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('uptime_seconds');
    expect(res.body).toHaveProperty('database');
    expect(res.body).toHaveProperty('redis');
    expect(res.body).toHaveProperty('chains');
    expect(res.body.chains).toHaveProperty('btc');
    expect(res.body.chains).toHaveProperty('eth');
    expect(res.body).toHaveProperty('blocks_stored');
  });
});
