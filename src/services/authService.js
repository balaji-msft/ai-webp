'use strict';

const bcrypt = require('bcrypt');
const { getClient } = require('../config/database');
const { generateAccessToken, generateRefreshToken } = require('../middleware/auth');
const { config } = require('../config');
const { Logger } = require('../utils/logger');
const { UnauthorizedError, ConflictError, NotFoundError, BadRequestError } = require('../utils/errors');

const log = new Logger('authService');

class AuthService {
  /**
   * Register a new student account.
   */
  async registerStudent({ uin, email, password, firstName, lastName, tenantId }) {
    const prisma = getClient();

    // Check for existing student
    const existing = await prisma.student.findFirst({
      where: { OR: [{ uin, tenantId }, { email, tenantId }] },
    });
    if (existing) throw new ConflictError('Student with this UIN or email already exists');

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

    const student = await prisma.student.create({
      data: { uin, email, passwordHash, firstName, lastName, tenantId },
    });

    log.info('Student registered', { studentId: student.id, uin });

    const accessToken = generateAccessToken({ id: student.id, email, role: 'STUDENT', tenantId });
    const refreshToken = generateRefreshToken({ id: student.id });

    return {
      student: { id: student.id, uin, email, firstName, lastName },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Student login.
   */
  async loginStudent({ email, password, tenantId }) {
    const prisma = getClient();

    const student = await prisma.student.findFirst({
      where: { email, tenantId, active: true },
    });

    if (!student) throw new UnauthorizedError('Invalid email or password');

    const valid = await bcrypt.compare(password, student.passwordHash);
    if (!valid) throw new UnauthorizedError('Invalid email or password');

    // Update last login
    await prisma.student.update({
      where: { id: student.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = generateAccessToken({
      id: student.id,
      email: student.email,
      role: 'STUDENT',
      tenantId,
    });
    const refreshToken = generateRefreshToken({ id: student.id });

    log.info('Student logged in', { studentId: student.id });

    return {
      student: {
        id: student.id,
        uin: student.uin,
        email: student.email,
        firstName: student.firstName,
        lastName: student.lastName,
      },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Admin/staff login.
   */
  async loginUser({ email, password, tenantId }) {
    const prisma = getClient();

    const user = await prisma.user.findFirst({
      where: { email, tenantId, active: true },
    });

    if (!user) throw new UnauthorizedError('Invalid email or password');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new UnauthorizedError('Invalid email or password');

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = generateAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
      tenantId,
    });
    const refreshToken = generateRefreshToken({ id: user.id });

    log.info('User logged in', { userId: user.id, role: user.role });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
      accessToken,
      refreshToken,
    };
  }

  /**
   * Create an admin/staff user (called by ADMIN only).
   */
  async createUser({ email, password, firstName, lastName, role, tenantId }) {
    const prisma = getClient();

    const existing = await prisma.user.findFirst({ where: { email, tenantId } });
    if (existing) throw new ConflictError('User with this email already exists');

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

    const user = await prisma.user.create({
      data: { email, passwordHash, firstName, lastName, role, tenantId },
    });

    log.info('User created', { userId: user.id, role });

    return { id: user.id, email, firstName, lastName, role };
  }
}

module.exports = { authService: new AuthService() };
