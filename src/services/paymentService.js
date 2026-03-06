'use strict';

const { getClient } = require('../config/database');
const { stripeService } = require('./stripeService');
const { Logger } = require('../utils/logger');
const { NotFoundError, PaymentError, BadRequestError } = require('../utils/errors');

const log = new Logger('paymentService');

class PaymentService {
  /**
   * Look up a student's balance for a given semester.
   */
  async getStudentBalance(studentId, semester, tenantId) {
    const prisma = getClient();

    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
    });

    if (!student) throw new NotFoundError('Student');

    const charges = await prisma.studentCharge.findMany({
      where: { studentId, semester },
      orderBy: { createdAt: 'asc' },
    });

    const payments = await prisma.payment.findMany({
      where: { studentId, semester, tenantId, status: 'SUCCEEDED' },
    });

    const totalCharges = charges.reduce((sum, c) => sum + Number(c.amount), 0);
    const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      student: {
        id: student.id,
        uin: student.uin,
        firstName: student.firstName,
        lastName: student.lastName,
        email: student.email,
        college: student.college,
        classification: student.classification,
      },
      charges: charges.map((c) => ({
        id: c.id,
        description: c.description,
        amount: Number(c.amount),
        dueDate: c.dueDate,
        paid: c.paid,
      })),
      totalCharges,
      totalPaid,
      amountDue: Math.max(0, totalCharges - totalPaid),
      semester,
    };
  }

  /**
   * Initiate a payment — creates a Stripe PaymentIntent.
   * Returns clientSecret for frontend to confirm.
   */
  async initiatePayment({ studentId, tenantId, amount, semester, method, savedCardId, idempotencyKey }) {
    const prisma = getClient();

    // Validate student exists
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId, active: true },
    });
    if (!student) throw new NotFoundError('Student');

    // Validate amount
    if (!amount || amount <= 0) throw new BadRequestError('Payment amount must be positive');
    if (amount > 100000) throw new BadRequestError('Payment amount exceeds maximum');

    // Look up tenant for Stripe Connect details
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });

    const connectOpts = {
      connectedAccountId: tenant?.stripeConnectedAccountId || undefined,
      applicationFeeAmount: tenant?.stripeConnectedAccountId ? amount * 0.01 : undefined,
    };

    const metadata = {
      studentId,
      studentUin: student.uin,
      studentEmail: student.email,
      tenantId,
      semester,
      paymentMethod: method || 'CREDIT_CARD',
    };

    let stripeResult;

    // If paying with a saved card, use off-session payment
    if (savedCardId && student.stripeCustomerId) {
      stripeResult = await stripeService.createPaymentIntentWithSavedCard({
        amount,
        customerId: student.stripeCustomerId,
        paymentMethodId: savedCardId,
        metadata,
        ...connectOpts,
      });
    } else {
      // Normal flow: create PaymentIntent for frontend confirmation
      stripeResult = await stripeService.createPaymentIntent({
        amount,
        method: method || 'CREDIT_CARD',
        metadata,
        idempotencyKey,
        ...connectOpts,
      });
    }

    // Create payment record in DB (status: PENDING)
    const payment = await prisma.payment.create({
      data: {
        amount,
        status: 'PENDING',
        method: method || 'CREDIT_CARD',
        semester,
        stripePaymentIntentId: stripeResult.paymentIntentId,
        idempotencyKey,
        studentId,
        tenantId,
        description: `Tuition payment for ${semester}`,
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        action: 'payment.initiated',
        entity: 'payment',
        entityId: payment.id,
        details: { amount, semester, stripePaymentIntentId: stripeResult.paymentIntentId },
      },
    });

    log.info('Payment initiated', {
      paymentId: payment.id,
      studentId,
      amount,
      stripePaymentIntentId: stripeResult.paymentIntentId,
    });

    return {
      paymentId: payment.id,
      clientSecret: stripeResult.clientSecret,
      amount,
      status: 'PENDING',
    };
  }

  /**
   * Confirm a payment — called after Stripe confirms on frontend,
   * or via webhook.
   */
  async confirmPayment(paymentIntentId) {
    const prisma = getClient();

    const payment = await prisma.payment.findUnique({
      where: { stripePaymentIntentId: paymentIntentId },
    });

    if (!payment) throw new NotFoundError('Payment');

    // Retrieve latest status from Stripe
    const stripeStatus = await stripeService.getPaymentIntent(paymentIntentId);

    let newStatus;
    switch (stripeStatus.status) {
      case 'succeeded':
        newStatus = 'SUCCEEDED';
        break;
      case 'processing':
        newStatus = 'PROCESSING';
        break;
      case 'requires_payment_method':
      case 'requires_confirmation':
      case 'requires_action':
        newStatus = 'PENDING';
        break;
      case 'canceled':
        newStatus = 'FAILED';
        break;
      default:
        newStatus = payment.status;
    }

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: newStatus,
        stripeChargeId: stripeStatus.chargeId,
        stripeReceiptUrl: stripeStatus.receiptUrl,
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        action: `payment.${newStatus.toLowerCase()}`,
        entity: 'payment',
        entityId: payment.id,
        details: { stripeStatus: stripeStatus.status, amount: Number(payment.amount) },
      },
    });

    log.info('Payment confirmed', { paymentId: payment.id, status: newStatus });

    return {
      paymentId: updated.id,
      status: updated.status,
      amount: Number(updated.amount),
      receiptUrl: updated.stripeReceiptUrl,
    };
  }

  /**
   * Get payment by ID (for student or admin).
   */
  async getPayment(paymentId, tenantId) {
    const prisma = getClient();

    const payment = await prisma.payment.findFirst({
      where: { id: paymentId, tenantId },
      include: { student: { select: { uin: true, firstName: true, lastName: true, email: true } } },
    });

    if (!payment) throw new NotFoundError('Payment');

    return {
      id: payment.id,
      amount: Number(payment.amount),
      status: payment.status,
      method: payment.method,
      semester: payment.semester,
      description: payment.description,
      receiptUrl: payment.stripeReceiptUrl,
      student: payment.student,
      createdAt: payment.createdAt,
    };
  }

  /**
   * List payments with pagination (admin).
   */
  async listPayments({ tenantId, page = 1, limit = 20, status, semester, studentId }) {
    const prisma = getClient();
    const skip = (page - 1) * limit;

    const where = { tenantId };
    if (status) where.status = status;
    if (semester) where.semester = semester;
    if (studentId) where.studentId = studentId;

    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: { student: { select: { uin: true, firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      data: payments.map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        status: p.status,
        method: p.method,
        semester: p.semester,
        student: p.student,
        createdAt: p.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Process refund.
   */
  async refundPayment(paymentId, tenantId, amount = null) {
    const prisma = getClient();

    const payment = await prisma.payment.findFirst({
      where: { id: paymentId, tenantId, status: 'SUCCEEDED' },
    });

    if (!payment) throw new NotFoundError('Payment');
    if (!payment.stripePaymentIntentId) throw new PaymentError('Cannot refund — no Stripe reference');

    const refundAmount = amount || Number(payment.amount);
    const refund = await stripeService.refundPayment(payment.stripePaymentIntentId, amount);

    const newStatus = refundAmount >= Number(payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: newStatus,
        refundedAmount: refundAmount,
        refundedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        action: 'payment.refunded',
        entity: 'payment',
        entityId: payment.id,
        details: { refundId: refund.id, refundAmount },
      },
    });

    log.info('Payment refunded', { paymentId, refundAmount, refundId: refund.id });

    return { paymentId, refundId: refund.id, refundAmount, status: newStatus };
  }
}

module.exports = { paymentService: new PaymentService() };
