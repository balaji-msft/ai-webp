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
 * Resolve tenant ID from header, slug query param, or fall back to first active.
 */
async function resolveTenantId(req) {
  const header = req.headers['x-tenant-id'];
  if (header) return header;

  // Support ?tenant=slug for branded portals (e.g. /arkrock/?tenant=arkrock)
  const slug = req.query.tenant || req.headers['x-tenant-slug'];
  if (slug) {
    const prisma = getClient();
    const tenant = await prisma.tenant.findFirst({ where: { slug, active: true }, select: { id: true } });
    if (tenant) return tenant.id;
  }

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
