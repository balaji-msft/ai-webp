'use strict';

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { stripeService } = require('../services/stripeService');
const { getClient } = require('../config/database');
const { Logger } = require('../utils/logger');

const log = new Logger('savedCards');

/**
 * Ensure the student has a Stripe Customer ID.
 * Creates one if missing, persists to DB.
 */
async function ensureStripeCustomer(student) {
  if (student.stripeCustomerId) return student.stripeCustomerId;

  const prisma = getClient();
  const { id: customerId } = await stripeService.createCustomer({
    email: student.email,
    name: `${student.firstName} ${student.lastName}`,
    metadata: { studentId: student.id, uin: student.uin },
  });

  await prisma.student.update({
    where: { id: student.id },
    data: { stripeCustomerId: customerId },
  });

  log.info('Stripe Customer created for student', { studentId: student.id, customerId });
  return customerId;
}

/**
 * GET /api/saved-cards
 * List saved payment methods for the authenticated student.
 */
router.get('/', authenticate, async (req, res, next) => {
  try {
    const prisma = getClient();
    const student = await prisma.student.findUnique({ where: { id: req.user.id } });

    if (!student?.stripeCustomerId) {
      return res.json({ success: true, cards: [] });
    }

    const cards = await stripeService.listPaymentMethods(student.stripeCustomerId);
    res.json({ success: true, cards });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/saved-cards/setup
 * Create a SetupIntent so the frontend can collect card details.
 * Returns clientSecret for Stripe Elements.
 */
router.post('/setup', authenticate, async (req, res, next) => {
  try {
    const prisma = getClient();
    const student = await prisma.student.findUnique({ where: { id: req.user.id } });
    const customerId = await ensureStripeCustomer(student);

    const setup = await stripeService.createSetupIntent(customerId);
    res.status(201).json({ success: true, ...setup });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/saved-cards/:paymentMethodId
 * Remove a saved card.
 */
router.delete('/:paymentMethodId', authenticate, async (req, res, next) => {
  try {
    const result = await stripeService.detachPaymentMethod(req.params.paymentMethodId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
