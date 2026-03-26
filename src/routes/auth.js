const { Router } = require('express');
const bcrypt = require('bcryptjs');
const { pool, insertAuditLog } = require('../db');
const { generateToken, authenticate } = require('../auth');
const logger = require('../logger');

const router = Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    insertAuditLog({ event: 'login_failed', ip: req.ip, result: 'denied', detail: 'missing_credentials' }).catch(() => {});
    logger.warn('auth', { event: 'login_failed', reason: 'missing_credentials', ip: req.ip, result: 'denied' });
    return res.status(400).json({ error: 'Username and password required' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT * FROM users WHERE username = $1',
      [username]
    );

    if (rows.length === 0) {
      insertAuditLog({ event: 'login_failed', username, ip: req.ip, result: 'denied', detail: 'user_not_found' }).catch(() => {});
      logger.warn('auth', { event: 'login_failed', username, reason: 'user_not_found', ip: req.ip, result: 'denied' });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);

    if (!valid) {
      insertAuditLog({ event: 'login_failed', username, ip: req.ip, result: 'denied', detail: 'bad_password' }).catch(() => {});
      logger.warn('auth', { event: 'login_failed', username, reason: 'bad_password', ip: req.ip, result: 'denied' });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = generateToken(user);

    insertAuditLog({ event: 'login_success', username: user.username, role: user.role, ip: req.ip, result: 'allowed' }).catch(() => {});
    logger.info('auth', { event: 'login_success', username: user.username, role: user.role, ip: req.ip, result: 'allowed' });

    res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (err) {
    logger.error('Login error', { error: err.message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get current user info (requires auth)
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// Seed default users — called on server startup
async function seedUsers() {
  try {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users');
    if (rows[0].count > 0) return;

    const adminHash = await bcrypt.hash('admin123', 10);
    const viewerHash = await bcrypt.hash('viewer123', 10);

    await pool.query(
      `INSERT INTO users (username, password_hash, role) VALUES
       ($1, $2, 'admin'),
       ($3, $4, 'viewer')
       ON CONFLICT (username) DO NOTHING`,
      ['admin', adminHash, 'viewer', viewerHash]
    );

    logger.info('Seeded default users', { users: ['admin', 'viewer'] });
  } catch (err) {
    logger.error('Failed to seed users', { error: err.message });
  }
}

module.exports = { router, seedUsers };
