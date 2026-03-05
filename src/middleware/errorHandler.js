'use strict';

const { Logger } = require('../utils/logger');
const { AppError } = require('../utils/errors');
const { config } = require('../config');

const log = new Logger('errorHandler');

/**
 * Centralized error handler middleware.
 * - Operational errors → structured JSON response
 * - Programming errors → generic 500, logged with full stack
 * - Never leaks stack traces in production
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  // Default to 500
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let isOperational = err.isOperational || false;

  // Prisma known errors
  if (err.code === 'P2002') {
    statusCode = 409;
    message = 'A record with that unique constraint already exists';
    isOperational = true;
  } else if (err.code === 'P2025') {
    statusCode = 404;
    message = 'Record not found';
    isOperational = true;
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token';
    isOperational = true;
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired';
    isOperational = true;
  }

  // Stripe errors
  if (err.type === 'StripeCardError') {
    statusCode = 402;
    message = err.message;
    isOperational = true;
  } else if (err.type === 'StripeInvalidRequestError') {
    statusCode = 400;
    message = 'Invalid payment request';
    isOperational = true;
  }

  // Log non-operational (unexpected) errors at error level
  if (!isOperational) {
    log.error('Unhandled error', {
      statusCode,
      message: err.message,
      stack: err.stack,
      path: req.originalUrl,
      method: req.method,
      ip: req.ip,
    });
  } else {
    log.warn('Operational error', { statusCode, message, path: req.originalUrl });
  }

  const response = {
    success: false,
    error: {
      message,
      ...(config.env !== 'production' && { stack: err.stack }),
    },
  };

  res.status(statusCode).json(response);
}

/**
 * 404 catch-all for undefined API routes.
 */
function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api')) {
    const err = new AppError(`Route ${req.method} ${req.path} not found`, 404);
    next(err);
  } else {
    next(); // Let static file middleware handle non-API routes
  }
}

module.exports = { errorHandler, notFoundHandler };
