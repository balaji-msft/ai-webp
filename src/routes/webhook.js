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
        // Update payment status to FAILED
        await paymentService.confirmPayment(pi.id);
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
