'use strict';

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validator');
const { studentBalanceQuery } = require('../schemas');
const { paymentService } = require('../services/paymentService');

/**
 * GET /api/students/me/balance?semester=Spring+2026
 * Get current student's balance.
 */
router.get('/me/balance', authenticate, validate(studentBalanceQuery, 'query'), async (req, res, next) => {
  try {
    const result = await paymentService.getStudentBalance(
      req.user.id,
      req.query.semester,
      req.user.tenantId
    );
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/students/me
 * Get current student's profile.
 */
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const { getClient } = require('../config/database');
    const prisma = getClient();

    const student = await prisma.student.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        uin: true,
        email: true,
        firstName: true,
        lastName: true,
        major: true,
        college: true,
        classification: true,
      },
    });

    if (!student) {
      return res.status(404).json({ success: false, error: { message: 'Student not found' } });
    }

    res.json({ success: true, student });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
