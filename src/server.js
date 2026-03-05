'use strict';

/**
 * ArkFins AI Payment Portal — Server Entry Point
 *
 * Responsibilities:
 * - Load environment variables
 * - Assert required config
 * - Start HTTP server
 * - Handle graceful shutdown (SIGINT, SIGTERM)
 */

// Load .env in non-production
if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}

const { config, assertEnv } = require('./config');
const { disconnect } = require('./config/database');
const { Logger } = require('./utils/logger');
const app = require('./app');

const log = new Logger('server');

// Validate environment
assertEnv();

const server = app.listen(config.port, config.host, () => {
  log.info('Server started', {
    port: config.port,
    environment: config.env,
    pid: process.pid,
    node: process.version,
  });

  if (config.env !== 'production') {
    console.log(`\n${'='.repeat(50)}`);
    console.log(`  ArkFins AI Payment Portal`);
    console.log(`  http://localhost:${config.port}`);
    console.log(`  Environment: ${config.env}`);
    console.log(`  Stripe: ${config.stripeSecretKey ? 'LIVE' : 'STUB MODE'}`);
    console.log(`${'='.repeat(50)}\n`);
  }
});

// ── Graceful Shutdown ────────────────────────────

const SHUTDOWN_TIMEOUT_MS = 10000;

async function gracefulShutdown(signal) {
  log.info(`${signal} received — starting graceful shutdown`);

  // Stop accepting new connections
  server.close(async () => {
    log.info('HTTP server closed');

    try {
      await disconnect();
      log.info('All connections closed — exiting');
      process.exit(0);
    } catch (err) {
      log.error('Error during shutdown', err);
      process.exit(1);
    }
  });

  // Force exit if shutdown takes too long
  setTimeout(() => {
    log.error(`Shutdown timed out after ${SHUTDOWN_TIMEOUT_MS}ms — forcing exit`);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// ── Unhandled Errors ─────────────────────────────

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled Promise Rejection', { reason: reason?.message || reason });
  // Don't crash in production — let the error handler deal with it
});

process.on('uncaughtException', (err) => {
  log.error('Uncaught Exception — shutting down', err);
  process.exit(1);
});
