const express = require('express');
const path = require('path');
const logger = require('./logger');
const blocksRouter = require('./routes/blocks');
const statusRouter = require('./routes/status');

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
    });
  });
  next();
});

app.use(express.json());

// API routes
app.use('/api/blocks', blocksRouter);
app.use('/status', statusRouter);

// Serve frontend static files
const frontendPath = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendPath));

// SPA fallback — serve index.html for non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Only start listening if this file is run directly (not imported for testing)
if (require.main === module) {
  app.listen(PORT, () => {
    logger.info('Server started', { port: PORT });
  });
}

module.exports = app;
