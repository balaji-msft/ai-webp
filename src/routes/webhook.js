'use strict';

const express = require('express');
const router = express.Router();
const { stripeService } = require('../services/stripeService');
const { paymentService } = require('../services/paymentService');
const { Logger } = require('../utils/logger');

const log = new Logger('webhook');

/**
 * POST /api/webhooks/stripe
 * Stripe webhook handler — receives events when payment status changes.
 * IMPORTANT: This route must use raw body parser (configured in app.js).
 */
router.post('/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];

  let event;
  try {
    event = stripeService.verifyWebhookSignature(req.body, sig);
  } catch (err) {
    log.error('Webhook signature verification failed', err);
    return res.status(400).json({ error: 'Invalid signature' });
  }

  log.info('Webhook received', { type: event.type, id: event.id });

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const pi = event.data.object;
        await paymentService.confirmPayment(pi.id);
        log.info('Payment succeeded via webhook', { paymentIntentId: pi.id });
        break;
      }

      case 'payment_intent.payment_failed': {
        const pi = event.data.object;
        log.warn('Payment failed via webhook', {
          paymentIntentId: pi.id,
          error: pi.last_payment_error?.message,
        });
        await paymentService.confirmPayment(pi.id);
        break;
      }

      // ACH-specific events
      case 'payment_intent.processing': {
        // ACH payments go through a 'processing' state (4-5 business days)
        const pi = event.data.object;
        log.info('ACH payment processing via webhook', { paymentIntentId: pi.id });
        await paymentService.confirmPayment(pi.id);
        break;
      }

      case 'payment_intent.requires_action': {
        // ACH micro-deposit verification pending
        const pi = event.data.object;
        log.info('ACH payment requires action (micro-deposit)', { paymentIntentId: pi.id });
        break;
      }

      default:
        log.debug('Unhandled webhook event', { type: event.type });
    }
  } catch (err) {
    log.error('Webhook processing error', err);
    // Return 200 to prevent Stripe from retrying
  }

  res.json({ received: true });
});

module.exports = router;
