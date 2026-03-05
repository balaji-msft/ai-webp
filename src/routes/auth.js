'use strict';

const express = require('express');
const router = express.Router();
const { validate } = require('../middleware/validator');
const { authLimiter } = require('../middleware/rateLimiter');
const { authenticate } = require('../middleware/auth');
const { registerStudentSchema, loginSchema } = require('../schemas');
const { authService } = require('../services/authService');
const { getClient } = require('../config/database');

/**
 * Resolve tenant ID from header or fall back to the first active tenant.
 */
async function resolveTenantId(req) {
  const header = req.headers['x-tenant-id'];
  if (header) return header;

  const prisma = getClient();
  const tenant = await prisma.tenant.findFirst({ where: { active: true }, select: { id: true } });
  return tenant?.id || 'default';
}

/**
 * POST /api/auth/register
 * Register a new student account.
 */
router.post('/register', authLimiter, validate(registerStudentSchema), async (req, res, next) => {
  try {
    const tenantId = await resolveTenantId(req);
    const result = await authService.registerStudent({
      ...req.body,
      tenantId,
    });

    res.status(201).json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 * Student login.
 */
router.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const tenantId = await resolveTenantId(req);
    const result = await authService.loginStudent({
      ...req.body,
      tenantId,
    });

    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/admin/login
 * Admin/staff login.
 */
router.post('/admin/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const tenantId = await resolveTenantId(req);
    const result = await authService.loginUser({
      ...req.body,
      tenantId,
    });

    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 * Get current user profile.
 */
router.get('/me', authenticate, async (req, res) => {
  res.json({
    success: true,
    user: {
      id: req.user.id,
      email: req.user.email,
      role: req.user.role,
    },
  });
});

module.exports = router;
