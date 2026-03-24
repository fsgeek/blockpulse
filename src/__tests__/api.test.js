const request = require('supertest');

// Mock the database module before requiring the app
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

// Mock ioredis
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

// Mock bullmq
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
  it('returns a list of blocks', async () => {
    const mockBlocks = [
      { height: 19000000, hash: '0xabc123', time: '2026-01-01T00:00:00Z', validator: '0x1234567890abcdef1234567890abcdef12345678', n_tx: 150, gas_used: 15000000, gas_limit: 30000000, base_fee: 20000000000, burned_fees: '300000000000000000', size: 50000 },
      { height: 18999999, hash: '0xdef456', time: '2026-01-01T00:00:00Z', validator: '0xabcdef1234567890abcdef1234567890abcdef12', n_tx: 120, gas_used: 12000000, gas_limit: 30000000, base_fee: 18000000000, burned_fees: '216000000000000000', size: 45000 },
    ];
    db.getBlocks.mockResolvedValue(mockBlocks);

    const res = await request(app).get('/api/blocks');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toHaveProperty('height');
    expect(res.body[0]).toHaveProperty('hash');
    expect(res.body[0]).toHaveProperty('n_tx');
    expect(res.body[0]).toHaveProperty('validator');
    expect(res.body[0]).toHaveProperty('gas_used');
  });
});

describe('GET /api/blocks/:height', () => {
  it('returns a single block', async () => {
    const mockBlock = { height: 19000000, hash: '0xabc123', time: '2026-01-01T00:00:00Z', validator: '0x1234567890abcdef1234567890abcdef12345678', n_tx: 150, gas_used: 15000000, gas_limit: 30000000, base_fee: 20000000000, burned_fees: '300000000000000000', size: 50000 };
    db.getBlockByHeight.mockResolvedValue(mockBlock);

    const res = await request(app).get('/api/blocks/19000000');
    expect(res.status).toBe(200);
    expect(res.body.height).toBe(19000000);
    expect(res.body.hash).toBe('0xabc123');
  });

  it('returns 404 for unknown block', async () => {
    db.getBlockByHeight.mockResolvedValue(null);

    const res = await request(app).get('/api/blocks/999999');
    expect(res.status).toBe(404);
  });
});

describe('GET /status', () => {
  it('returns health information', async () => {
    db.isConnected.mockResolvedValue(true);
    db.getBlockCount.mockResolvedValue(10);
    db.getLatestBlock.mockResolvedValue({ height: 100 });

    const res = await request(app).get('/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('uptime_seconds');
    expect(res.body).toHaveProperty('database');
    expect(res.body).toHaveProperty('redis');
    expect(res.body).toHaveProperty('blockchain_api');
    expect(res.body).toHaveProperty('blocks_stored');
  });
});
