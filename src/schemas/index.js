'use strict';

const Joi = require('joi');

// ─── Auth Schemas ────────────────────────────────

const registerStudentSchema = Joi.object({
  uin: Joi.string().pattern(/^\d{9}$/).required().messages({
    'string.pattern.base': 'UIN must be exactly 9 digits',
  }),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).max(128).required().messages({
    'string.min': 'Password must be at least 8 characters',
  }),
  firstName: Joi.string().trim().min(1).max(100).required(),
  lastName: Joi.string().trim().min(1).max(100).required(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

// ─── Payment Schemas ─────────────────────────────

const initiatePaymentSchema = Joi.object({
  amount: Joi.number().positive().max(100000).precision(2).required(),
  semester: Joi.string().trim().min(1).max(50).required(),
  method: Joi.string().valid('CREDIT_CARD', 'DEBIT_CARD', 'ACH').default('CREDIT_CARD'),
  savedCardId: Joi.string().max(255).optional(),
  idempotencyKey: Joi.string().uuid().optional(),
});

const confirmPaymentSchema = Joi.object({
  paymentIntentId: Joi.string().required(),
});

const refundPaymentSchema = Joi.object({
  amount: Joi.number().positive().precision(2).optional(),
});

// ─── Query Schemas ───────────────────────────────

const listPaymentsQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  status: Joi.string().valid('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REFUNDED').optional(),
  semester: Joi.string().optional(),
  studentId: Joi.string().optional(),
});

const studentBalanceQuery = Joi.object({
  semester: Joi.string().required(),
});

module.exports = {
  registerStudentSchema,
  loginSchema,
  initiatePaymentSchema,
  confirmPaymentSchema,
  refundPaymentSchema,
  listPaymentsQuery,
  studentBalanceQuery,
};
