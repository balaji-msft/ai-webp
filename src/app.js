'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const { config } = require('./config');
const { apiLimiter } = require('./middleware/rateLimiter');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { Logger } = require('./utils/logger');

// Route modules
const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const paymentRoutes = require('./routes/payment');
const studentRoutes = require('./routes/student');
const adminRoutes = require('./routes/admin');
const webhookRoutes = require('./routes/webhook');
const savedCardsRoutes = require('./routes/savedCards');

const log = new Logger('app');
const app = express();

// ──────────────────────────────────────────────
//  SECURITY MIDDLEWARE
// ──────────────────────────────────────────────

// Helmet — sets security headers (CSP, HSTS, X-Frame-Options, etc.)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://js.stripe.com'],
        scriptSrcAttr: ["'unsafe-inline'"],  // Allow onclick/onsubmit handlers
        frameSrc: ["'self'", 'https://js.stripe.com', 'https://hooks.stripe.com'],
        connectSrc: ["'self'", 'https://api.stripe.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],  // Needed for inline styles
        imgSrc: ["'self'", 'data:', 'https:'],
        fontSrc: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,  // Allow Stripe iframes
  })
);

// CORS — restrict origins in production
app.use(cors({
  origin: config.env === 'production' ? config.corsOrigins : true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-Id', 'Stripe-Signature'],
  maxAge: 86400,  // Cache preflight for 24h
}));

// ──────────────────────────────────────────────
//  BODY PARSING
//  Stripe webhook needs raw body; all others need JSON.
// ──────────────────────────────────────────────

// Raw body for Stripe webhook verification
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }));

// JSON body for all other routes
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// ──────────────────────────────────────────────
//  REQUEST LOGGING
// ──────────────────────────────────────────────

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (req.path.startsWith('/api') && !req.path.includes('healthz')) {
      log.info('request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        duration: `${duration}ms`,
        ip: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip,
      });
    }
  });
  next();
});

// ──────────────────────────────────────────────
//  RATE LIMITING (API routes only)
// ──────────────────────────────────────────────

app.use('/api', apiLimiter);

// ──────────────────────────────────────────────
//  ROUTES
// ──────────────────────────────────────────────

app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/saved-cards', savedCardsRoutes);
app.use('/api/webhooks', webhookRoutes);

// ──────────────────────────────────────────────
//  STATIC FILES (Frontend)
// ──────────────────────────────────────────────

app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: config.env === 'production' ? '1d' : 0,
  etag: true,
}));

// SPA fallback — serve index.html for non-API routes
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ──────────────────────────────────────────────
//  ERROR HANDLING
// ──────────────────────────────────────────────

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
