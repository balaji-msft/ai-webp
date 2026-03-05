'use strict';

const { config } = require('../config');

const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const currentLevel = LOG_LEVELS[config.logLevel] ?? LOG_LEVELS.info;

/**
 * Structured JSON logger.
 * In production, outputs JSON lines for Azure Monitor / App Insights ingestion.
 * In development, outputs human-readable format.
 */
class Logger {
  #context;

  constructor(context = 'app') {
    this.#context = context;
  }

  #emit(level, message, meta = {}) {
    if (LOG_LEVELS[level] > currentLevel) return;

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      context: this.#context,
      message,
      ...meta,
    };

    if (config.env === 'production') {
      const stream = level === 'error' ? process.stderr : process.stdout;
      stream.write(JSON.stringify(entry) + '\n');
    } else {
      const prefix = `[${entry.timestamp}] [${level.toUpperCase()}] [${this.#context}]`;
      const metaStr = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
      const stream = level === 'error' ? console.error : console.log;
      stream(`${prefix} ${message}${metaStr}`);
    }
  }

  error(message, meta = {}) {
    if (meta instanceof Error) {
      meta = { error: meta.message, stack: meta.stack };
    }
    this.#emit('error', message, meta);
  }

  warn(message, meta = {}) { this.#emit('warn', message, meta); }
  info(message, meta = {}) { this.#emit('info', message, meta); }
  debug(message, meta = {}) { this.#emit('debug', message, meta); }

  child(context) {
    return new Logger(`${this.#context}:${context}`);
  }
}

module.exports = { Logger };
