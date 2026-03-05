'use strict';

const rateLimit = require('express-rate-limit');
const { config } = require('../config');
const { Logger } = require('../utils/logger');

const log = new Logger('rateLimit');

/**
 * General API rate limiter — applies to all /api routes.
 */
const apiLimiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMax,
  standardHeaders: true,  // Return rate limit info in RateLimit-* headers
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Use X-Forwarded-For behind Azure App Service / reverse proxy
    return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip;
  },
  handler: (req, res) => {
    log.warn('Rate limit exceeded', { ip: req.ip, path: req.originalUrl });
    res.status(429).json({
      success: false,
      error: { message: 'Too many requests. Please try again later.' },
    });
  },
});

/**
 * Strict rate limiter for payment endpoints.
 * Prevents abuse: max 10 payment attempts per 15-min window.
 */
const paymentLimiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitPaymentMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Rate limit by authenticated user if available, else IP
    return req.user?.id || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip;
  },
  handler: (req, res) => {
    log.warn('Payment rate limit exceeded', { ip: req.ip, userId: req.user?.id });
    res.status(429).json({
      success: false,
      error: { message: 'Too many payment attempts. Please wait before trying again.' },
    });
  },
});

/**
 * Auth endpoint limiter — prevents brute-force login attempts.
 * Max 20 attempts per 15-min window.
 */
const authLimiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip;
  },
  handler: (req, res) => {
    log.warn('Auth rate limit exceeded', { ip: req.ip });
    res.status(429).json({
      success: false,
      error: { message: 'Too many login attempts. Please try again later.' },
    });
  },
});

module.exports = { apiLimiter, paymentLimiter, authLimiter };
