'use strict';

const jwt = require('jsonwebtoken');
const { config } = require('../config');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');
const { Logger } = require('../utils/logger');

const log = new Logger('auth');

/**
 * JWT authentication middleware.
 * Expects: Authorization: Bearer <token>
 * Attaches decoded user to req.user.
 */
function authenticate(req, _res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or malformed authorization header'));
  }

  const token = header.slice(7);

  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'arkfins-ai',
    });
    req.user = decoded;
    next();
  } catch (err) {
    log.warn('JWT verification failed', { error: err.message, ip: req.ip });
    next(err); // errorHandler maps JWT errors to 401
  }
}

/**
 * Role-based authorization middleware.
 * Usage: authorize('admin', 'finance')
 */
function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    if (!allowedRoles.includes(req.user.role)) {
      log.warn('Insufficient permissions', {
        userId: req.user.id,
        role: req.user.role,
        required: allowedRoles,
        path: req.originalUrl,
      });
      return next(new ForbiddenError());
    }

    next();
  };
}

/**
 * Optional auth — attaches user if token exists, but doesn't reject if missing.
 */
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next();
  }

  try {
    const token = header.slice(7);
    req.user = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'arkfins-ai',
    });
  } catch {
    // Ignore invalid tokens for optional auth
  }

  next();
}

/**
 * Generate JWT access token.
 */
function generateAccessToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, tenantId: user.tenantId },
    config.jwtSecret,
    { algorithm: 'HS256', expiresIn: config.jwtExpiresIn, issuer: 'arkfins-ai' }
  );
}

/**
 * Generate JWT refresh token.
 */
function generateRefreshToken(user) {
  return jwt.sign(
    { id: user.id, type: 'refresh' },
    config.jwtSecret,
    { algorithm: 'HS256', expiresIn: config.jwtRefreshExpiresIn, issuer: 'arkfins-ai' }
  );
}

module.exports = { authenticate, authorize, optionalAuth, generateAccessToken, generateRefreshToken };
