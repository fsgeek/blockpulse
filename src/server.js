const express = require('express');
const path = require('path');
const logger = require('./logger');
const { authenticate, requireRole } = require('./auth');
const { getAuditLog } = require('./db');
const blocksRouter = require('./routes/blocks');
const statusRouter = require('./routes/status');
const { router: authRouter, seedUsers } = require('./routes/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      latency_ms: Date.now() - start,
      user: req.user?.username || 'anonymous',
    });
  });
  next();
});

app.use(express.json());

// Public routes
app.use('/api/auth', authRouter);

// Protected routes — viewer and admin can access blocks
app.use('/api/blocks', authenticate, requireRole('viewer', 'admin'), blocksRouter);

// Admin-only routes — ops dashboard
app.use('/status', authenticate, requireRole('admin'), statusRouter);

// Admin-only — audit log
app.get('/api/admin/audit-log', authenticate, requireRole('admin'), async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const logs = await getAuditLog(limit);
  res.json(logs);
});

// Serve frontend static files
const frontendPath = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendPath));

// SPA fallback — serve index.html for non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Only start listening if this file is run directly (not imported for testing)
if (require.main === module) {
  seedUsers().then(() => {
    app.listen(PORT, () => {
      logger.info('Server started', { port: PORT });
    });
  });
}

module.exports = app;
