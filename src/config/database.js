'use strict';

const { PrismaClient } = require('@prisma/client');
const { config } = require('../config');
const { Logger } = require('../utils/logger');

const log = new Logger('database');

/**
 * Singleton Prisma client with connection pooling and query logging.
 * Azure PostgreSQL Flexible Server supports connection pooling via PgBouncer.
 */
let prisma;

function getClient() {
  if (!prisma) {
    prisma = new PrismaClient({
      log:
        config.env === 'production'
          ? [{ emit: 'event', level: 'error' }]
          : [
              { emit: 'event', level: 'query' },
              { emit: 'event', level: 'error' },
              { emit: 'event', level: 'warn' },
            ],
    });

    prisma.$on('error', (e) => {
      log.error('Prisma error', { message: e.message, target: e.target });
    });

    if (config.env !== 'production') {
      prisma.$on('query', (e) => {
        log.debug('Query', { duration: `${e.duration}ms`, query: e.query.slice(0, 200) });
      });
    }
  }
  return prisma;
}

/**
 * Graceful shutdown — close DB connections.
 */
async function disconnect() {
  if (prisma) {
    await prisma.$disconnect();
    log.info('Database disconnected');
  }
}

/**
 * Health check — run a simple query.
 */
async function healthCheck() {
  const client = getClient();
  await client.$queryRaw`SELECT 1`;
  return true;
}

module.exports = { getClient, disconnect, healthCheck };
