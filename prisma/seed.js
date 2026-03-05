// ============================================================
//  ArkFins AI — Database Seed (Development)
//  Creates sample tenant, admin user, student, and charges.
//  Usage: node prisma/seed.js
// ============================================================

'use strict';

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // ── Tenant ──
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'arkfins-default' },
    update: {},
    create: {
      name: 'ArkFins AI',
      slug: 'arkfins-default',
      domain: 'arkfins.ai',
      active: true,
    },
  });

  // ── Admin User ──
  const adminHash = await bcrypt.hash('admin123!', 12);
  await prisma.user.upsert({
    where: { email_tenantId: { email: 'admin@arkfins.ai', tenantId: tenant.id } },
    update: {},
    create: {
      email: 'admin@arkfins.ai',
      passwordHash: adminHash,
      firstName: 'System',
      lastName: 'Admin',
      role: 'ADMIN',
      tenantId: tenant.id,
    },
  });

  // ── Sample Student ──
  const studentHash = await bcrypt.hash('student123!', 12);
  const student = await prisma.student.upsert({
    where: { email_tenantId: { email: 'jsmith@arkfins.ai', tenantId: tenant.id } },
    update: {},
    create: {
      uin: '123456789',
      email: 'jsmith@arkfins.ai',
      passwordHash: studentHash,
      firstName: 'John',
      lastName: 'Smith',
      classification: 'JUNIOR',
      tenantId: tenant.id,
    },
  });

  // ── Charge Templates ──
  const templates = [
    { code: 'TUITION_RES', description: 'Tuition — Resident (15 hrs)', amount: 8068.05, category: 'Tuition' },
    { code: 'STUDENT_FEE', description: 'Student Services Fee', amount: 1250.00, category: 'Fees' },
    { code: 'REC_FEE',     description: 'Rec Center Fee',       amount: 375.00,  category: 'Fees' },
    { code: 'TECH_FEE',    description: 'Technology Fee',        amount: 450.00,  category: 'Fees' },
    { code: 'HEALTH_FEE',  description: 'Health Center Fee',     amount: 225.00,  category: 'Fees' },
  ];

  for (const t of templates) {
    await prisma.chargeTemplate.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, tenantId: tenant.id },
    });
  }

  // ── Student Charges for Spring 2026 ──
  const existing = await prisma.studentCharge.count({
    where: { studentId: student.id, semester: 'Spring 2026' },
  });

  if (existing === 0) {
    await prisma.studentCharge.createMany({
      data: templates.map((t) => ({
        studentId: student.id,
        description: t.description,
        amount: t.amount,
        semester: 'Spring 2026',
      })),
    });
  }

  console.log('Seed complete.');
  console.log('  Admin:   admin@arkfins.ai / admin123!');
  console.log('  Student: jsmith@arkfins.ai / student123!  (UIN 123456789)');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
