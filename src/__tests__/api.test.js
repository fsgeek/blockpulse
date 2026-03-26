const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../db', () => ({
  getBlocks: jest.fn(),
  getBlockByHeight: jest.fn(),
  getTransactions: jest.fn(),
  getTransactionCount: jest.fn(),
  isConnected: jest.fn(),
  getBlockCount: jest.fn(),
  getLatestBlock: jest.fn(),
  insertAuditLog: jest.fn().mockResolvedValue(undefined),
  getAuditLog: jest.fn().mockResolvedValue([]),
  pool: { on: jest.fn(), query: jest.fn() },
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

const { JWT_SECRET } = require('../auth');
const app = require('../server');
const db = require('../db');

// Helper to generate test tokens
function makeToken(role) {
  return jwt.sign({ id: 1, username: `test-${role}`, role }, JWT_SECRET, { expiresIn: '1h' });
}

const viewerToken = makeToken('viewer');
const adminToken = makeToken('admin');

describe('Authentication', () => {
  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/blocks');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Authentication required');
  });

  it('rejects requests with invalid token', async () => {
    const res = await request(app)
      .get('/api/blocks')
      .set('Authorization', 'Bearer invalidtoken');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });
});

describe('GET /api/blocks (authenticated)', () => {
  it('returns blocks for viewer role', async () => {
    const mockBlocks = [
      { chain: 'btc', height: 942062, hash: 'abc123', time: '2026-01-01T00:00:00Z', n_tx: 1669, size: 816208, weight: 2199535, fee: 1389007 },
    ];
    db.getBlocks.mockResolvedValue(mockBlocks);

    const res = await request(app)
      .get('/api/blocks?chain=btc')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toHaveProperty('chain', 'btc');
  });

  it('returns blocks for admin role too', async () => {
    db.getBlocks.mockResolvedValue([]);
    const res = await request(app)
      .get('/api/blocks')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/blocks/:chain/:height (authenticated)', () => {
  it('returns a single block', async () => {
    const mockBlock = { chain: 'eth', height: 19000000, hash: '0xabc123', time: '2026-01-01T00:00:00Z', validator: '0x1234', n_tx: 150, gas_used: 15000000 };
    db.getBlockByHeight.mockResolvedValue(mockBlock);

    const res = await request(app)
      .get('/api/blocks/eth/19000000')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.height).toBe(19000000);
  });

  it('returns 404 for unknown block', async () => {
    db.getBlockByHeight.mockResolvedValue(null);
    const res = await request(app)
      .get('/api/blocks/btc/999999')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /status (admin only)', () => {
  it('returns health info for admin', async () => {
    db.isConnected.mockResolvedValue(true);
    db.getBlockCount.mockResolvedValue(10);
    db.getLatestBlock.mockResolvedValue({ height: 100 });

    const res = await request(app)
      .get('/status')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('chains');
  });

  it('denies viewer access to status', async () => {
    const res = await request(app)
      .get('/status')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Insufficient permissions');
  });

  it('denies unauthenticated access to status', async () => {
    const res = await request(app).get('/status');
    expect(res.status).toBe(401);
  });
});
