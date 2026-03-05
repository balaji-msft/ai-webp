'use strict';

const Stripe = require('stripe');
const { config } = require('../config');
const { Logger } = require('../utils/logger');
const { PaymentError } = require('../utils/errors');

const log = new Logger('stripe');

/**
 * Stripe service — handles all Stripe API interactions.
 * Card data NEVER touches our server (PCI SAQ-A compliant).
 * We use PaymentIntents for SCA/3DS support.
 */
class StripeService {
  #stripe;

  constructor() {
    if (config.stripeSecretKey) {
      this.#stripe = new Stripe(config.stripeSecretKey, {
        apiVersion: '2024-12-18.acacia',
        maxNetworkRetries: 2,
        timeout: 30000,
        appInfo: {
          name: 'ArkFins AI Payment Portal',
          version: '1.0.0',
          url: 'https://arkfins.ai',
        },
      });
      log.info('Stripe initialized');
    } else {
      log.warn('Stripe secret key not set — running in stub mode');
      this.#stripe = null;
    }
  }

  get isLive() {
    return this.#stripe !== null;
  }

  /**
   * Create a PaymentIntent.
   * Frontend uses the client_secret to confirm payment via Stripe Elements.
   */
  async createPaymentIntent({ amount, currency = 'usd', metadata = {}, idempotencyKey }) {
    if (!this.#stripe) {
      return this.#stubPaymentIntent(amount, currency, metadata);
    }

    try {
      const paymentIntent = await this.#stripe.paymentIntents.create(
        {
          amount: Math.round(amount * 100), // Stripe uses cents
          currency,
          automatic_payment_methods: { enabled: true },
          metadata,
          description: `ArkFins AI tuition payment — ${metadata.semester || 'N/A'}`,
          receipt_email: metadata.studentEmail || undefined,
        },
        { idempotencyKey }
      );

      log.info('PaymentIntent created', {
        id: paymentIntent.id,
        amount: paymentIntent.amount,
        status: paymentIntent.status,
      });

      return {
        paymentIntentId: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
        status: paymentIntent.status,
        amount: paymentIntent.amount / 100,
      };
    } catch (err) {
      log.error('Stripe PaymentIntent creation failed', err);
      throw new PaymentError(`Payment initiation failed: ${err.message}`, {
        stripeCode: err.code,
        declineCode: err.decline_code,
      });
    }
  }

  /**
   * Retrieve a PaymentIntent to check status.
   */
  async getPaymentIntent(paymentIntentId) {
    if (!this.#stripe) {
      return this.#stubGetPaymentIntent(paymentIntentId);
    }

    try {
      const pi = await this.#stripe.paymentIntents.retrieve(paymentIntentId);
      return {
        id: pi.id,
        amount: pi.amount / 100,
        status: pi.status,
        chargeId: pi.latest_charge,
        receiptUrl: pi.charges?.data?.[0]?.receipt_url || null,
        metadata: pi.metadata,
      };
    } catch (err) {
      log.error('Stripe PaymentIntent retrieval failed', err);
      throw new PaymentError('Failed to retrieve payment status');
    }
  }

  /**
   * Refund a payment (full or partial).
   */
  async refundPayment(paymentIntentId, amount = null) {
    if (!this.#stripe) {
      return { id: `re_stub_${Date.now()}`, status: 'succeeded', amount: amount || 0 };
    }

    try {
      const params = { payment_intent: paymentIntentId };
      if (amount) params.amount = Math.round(amount * 100);

      const refund = await this.#stripe.refunds.create(params);

      log.info('Refund processed', { id: refund.id, amount: refund.amount / 100 });

      return {
        id: refund.id,
        status: refund.status,
        amount: refund.amount / 100,
      };
    } catch (err) {
      log.error('Stripe refund failed', err);
      throw new PaymentError(`Refund failed: ${err.message}`);
    }
  }

  /**
   * Verify Stripe webhook signature.
   */
  verifyWebhookSignature(rawBody, signature) {
    if (!this.#stripe || !config.stripeWebhookSecret) {
      log.warn('Webhook verification skipped — no secret configured');
      return JSON.parse(rawBody);
    }

    return this.#stripe.webhooks.constructEvent(
      rawBody,
      signature,
      config.stripeWebhookSecret
    );
  }

  // ── Stub mode (no Stripe key) ──

  #stubPaymentIntent(amount, currency, metadata) {
    const id = `pi_stub_${Date.now().toString(36)}`;
    log.info('[STUB] PaymentIntent created', { id, amount });
    return {
      paymentIntentId: id,
      clientSecret: `${id}_secret_stub`,
      status: 'requires_payment_method',
      amount,
    };
  }

  #stubGetPaymentIntent(id) {
    return {
      id,
      amount: 0,
      status: 'succeeded',
      chargeId: `ch_stub_${Date.now().toString(36)}`,
      receiptUrl: null,
      metadata: {},
    };
  }
}

// Singleton
const stripeService = new StripeService();
module.exports = { stripeService };
