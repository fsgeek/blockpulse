const jwt = require('jsonwebtoken');
const logger = require('./logger');
const { insertAuditLog } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'blockpulse-dev-secret-change-in-prod';
const TOKEN_EXPIRY = '24h';

function generateToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

function audit(entry) {
  logger.warn('auth', entry);
  insertAuditLog(entry).catch(() => {});
}

function auditInfo(entry) {
  logger.info('auth', entry);
  insertAuditLog(entry).catch(() => {});
}

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    audit({
      event: 'missing_token',
      method: req.method,
      path: req.path,
      ip: req.ip,
      result: 'denied',
    });
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    audit({
      event: 'invalid_token',
      method: req.method,
      path: req.path,
      ip: req.ip,
      result: 'denied',
      detail: err.message,
    });
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      audit({
        event: 'access_denied',
        username: req.user.username,
        role: req.user.role,
        method: req.method,
        path: req.path,
        result: 'denied',
        detail: `required: ${roles.join(',')}`,
      });
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    auditInfo({
      event: 'access_granted',
      username: req.user.username,
      role: req.user.role,
      method: req.method,
      path: req.path,
      result: 'allowed',
    });
    next();
  };
}

module.exports = { generateToken, authenticate, requireRole, audit, auditInfo, JWT_SECRET };
