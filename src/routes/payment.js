'use strict';

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validator');
const { paymentLimiter } = require('../middleware/rateLimiter');
const { initiatePaymentSchema, confirmPaymentSchema, listPaymentsQuery } = require('../schemas');
const { paymentService } = require('../services/paymentService');
const { config } = require('../config');

/**
 * POST /api/payments
 * Initiate a payment — returns Stripe clientSecret.
 * Requires authenticated student.
 */
router.post('/', authenticate, paymentLimiter, validate(initiatePaymentSchema), async (req, res, next) => {
  try {
    const result = await paymentService.initiatePayment({
      studentId: req.user.id,
      tenantId: req.user.tenantId,
      amount: req.body.amount,
      semester: req.body.semester,
      method: req.body.method,
      savedCardId: req.body.savedCardId,
      idempotencyKey: req.body.idempotencyKey,
    });

    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/payments/confirm
 * Confirm a payment after Stripe frontend confirmation.
 */
router.post('/confirm', authenticate, validate(confirmPaymentSchema), async (req, res, next) => {
  try {
    const result = await paymentService.confirmPayment(req.body.paymentIntentId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/payments/:id
 * Get a specific payment.
 */
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const payment = await paymentService.getPayment(req.params.id, req.user.tenantId);
    res.json({ success: true, payment });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/payments
 * List payments with pagination (admin/finance only, or student sees own).
 */
router.get('/', authenticate, validate(listPaymentsQuery, 'query'), async (req, res, next) => {
  try {
    const filters = { tenantId: req.user.tenantId, ...req.query };

    // Students can only see their own payments
    if (req.user.role === 'STUDENT') {
      filters.studentId = req.user.id;
    }

    const result = await paymentService.listPayments(filters);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/payments/config/publishable-key
 * Returns the Stripe publishable key for the frontend.
 * Public endpoint — no auth required (key is safe to expose).
 */
router.get('/config/publishable-key', (_req, res) => {
  res.json({ publishableKey: config.stripePublishableKey || '' });
});

module.exports = router;
