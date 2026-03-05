'use strict';

const { healthCheck } = require('../config/database');
const { config } = require('../config');

/**
 * Health check routes for Azure App Service probes and monitoring.
 */
const express = require('express');
const router = express.Router();

// Liveness probe — is the process alive?
router.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Readiness probe — is the app ready to serve traffic?
router.get('/readyz', async (_req, res) => {
  try {
    await healthCheck();
    res.json({
      status: 'ready',
      version: '1.0.0',
      environment: config.env,
      stripe: config.stripeSecretKey ? 'connected' : 'stub',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'not ready',
      error: 'Database connection failed',
      timestamp: new Date().toISOString(),
    });
  }
});

module.exports = router;
