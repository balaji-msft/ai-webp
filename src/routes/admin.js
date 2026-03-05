'use strict';

const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validator');
const { refundPaymentSchema, listPaymentsQuery } = require('../schemas');
const { paymentService } = require('../services/paymentService');
const { authService } = require('../services/authService');

/**
 * All admin routes require ADMIN or FINANCE role.
 */
router.use(authenticate, authorize('ADMIN', 'FINANCE'));

/**
 * GET /api/admin/payments
 * List all payments with pagination.
 */
router.get('/payments', validate(listPaymentsQuery, 'query'), async (req, res, next) => {
  try {
    const result = await paymentService.listPayments({
      tenantId: req.user.tenantId,
      ...req.query,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/payments/:id/refund
 * Refund a payment (full or partial).
 */
router.post('/payments/:id/refund', validate(refundPaymentSchema), async (req, res, next) => {
  try {
    const result = await paymentService.refundPayment(
      req.params.id,
      req.user.tenantId,
      req.body.amount
    );
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/users
 * Create a new admin/staff user (ADMIN only).
 */
router.post('/users', authorize('ADMIN'), async (req, res, next) => {
  try {
    const user = await authService.createUser({
      ...req.body,
      tenantId: req.user.tenantId,
    });
    res.status(201).json({ success: true, user });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/dashboard
 * Dashboard summary stats.
 */
router.get('/dashboard', async (req, res, next) => {
  try {
    const { getClient } = require('../config/database');
    const prisma = getClient();
    const tenantId = req.user.tenantId;

    const [totalStudents, totalPayments, revenueResult, recentPayments] = await Promise.all([
      prisma.student.count({ where: { tenantId, active: true } }),
      prisma.payment.count({ where: { tenantId } }),
      prisma.payment.aggregate({
        where: { tenantId, status: 'SUCCEEDED' },
        _sum: { amount: true },
      }),
      prisma.payment.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { student: { select: { firstName: true, lastName: true, uin: true } } },
      }),
    ]);

    res.json({
      success: true,
      dashboard: {
        totalStudents,
        totalPayments,
        totalRevenue: Number(revenueResult._sum.amount || 0),
        recentPayments: recentPayments.map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          status: p.status,
          student: p.student,
          createdAt: p.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
