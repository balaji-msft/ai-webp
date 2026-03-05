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

  // ════════════════════════════════════════════════
  //  ArkRock STEM Preschool Tenant
  // ════════════════════════════════════════════════
  const arkrock = await prisma.tenant.upsert({
    where: { slug: 'arkrock' },
    update: {},
    create: {
      name: 'ArkRock STEM Preschool',
      slug: 'arkrock',
      domain: 'arkrock.org',
      active: true,
    },
  });

  // ── ArkRock Admin ──
  const arAdminHash = await bcrypt.hash('arkrock-admin!', 12);
  await prisma.user.upsert({
    where: { email_tenantId: { email: 'admin@arkrock.org', tenantId: arkrock.id } },
    update: {},
    create: {
      email: 'admin@arkrock.org',
      passwordHash: arAdminHash,
      firstName: 'ArkRock',
      lastName: 'Admin',
      role: 'ADMIN',
      tenantId: arkrock.id,
    },
  });

  // ── Sample Parent / Student ──
  const parentHash = await bcrypt.hash('parent123!', 12);
  const arStudent = await prisma.student.upsert({
    where: { email_tenantId: { email: 'parent@arkrock.org', tenantId: arkrock.id } },
    update: {},
    create: {
      uin: '100000001',
      email: 'parent@arkrock.org',
      passwordHash: parentHash,
      firstName: 'Sarah',
      lastName: 'Johnson',
      classification: 'FRESHMAN',
      tenantId: arkrock.id,
    },
  });

  // ── ArkRock Charge Templates ──
  const arTemplates = [
    { code: 'AR_TUITION',    description: 'Monthly Tuition (Mon–Fri)',   amount: 800.00, category: 'Tuition' },
    { code: 'AR_MATERIALS',  description: 'Learning Materials & Supplies', amount: 50.00,  category: 'Fees' },
    { code: 'AR_SNACKS',     description: 'Healthy Snacks Program',       amount: 35.00,  category: 'Fees' },
  ];

  for (const t of arTemplates) {
    await prisma.chargeTemplate.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, tenantId: arkrock.id },
    });
  }

  // ── ArkRock Charges for March 2026 ──
  const arExisting = await prisma.studentCharge.count({
    where: { studentId: arStudent.id, semester: 'March 2026' },
  });

  if (arExisting === 0) {
    await prisma.studentCharge.createMany({
      data: arTemplates.map((t) => ({
        studentId: arStudent.id,
        description: t.description,
        amount: t.amount,
        semester: 'March 2026',
      })),
    });
  }

  console.log('\n  ArkRock STEM Preschool:');
  console.log('  Admin:  admin@arkrock.org / arkrock-admin!');
  console.log('  Parent: parent@arkrock.org / parent123!  (ID 100000001)');
  console.log('  Charges: $885.00 for March 2026');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
