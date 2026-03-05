const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ──────────────────────────────────────────────
//  STUB DATA — ArkFins AI sample students & fees
// ──────────────────────────────────────────────

const SAMPLE_STUDENTS = {
  '123456789': {
    uin: '123456789',
    name: 'John Aggie',
    email: 'jaggie@arkfins.ai',
    major: 'Computer Science',
    classification: 'Junior',
    college: 'College of Engineering'
  },
  '987654321': {
    uin: '987654321',
    name: 'Sarah Reveille',
    email: 'sreveille@arkfins.ai',
    major: 'Finance',
    classification: 'Senior',
    college: 'Mays Business School'
  },
  '555111222': {
    uin: '555111222',
    name: 'Mike Hullabaloo',
    email: 'mhullabaloo@arkfins.ai',
    major: 'Biology',
    classification: 'Sophomore',
    college: 'College of Science'
  }
};

const SEMESTER_CHARGES = [
  { description: 'Tuition (15 credit hours)', amount: 5824.50 },
  { description: 'Student Services Fee', amount: 1196.55 },
  { description: 'University Center Fee', amount: 252.00 },
  { description: 'Recreation Center Fee', amount: 375.00 },
  { description: 'Technology Fee', amount: 420.00 },
  { description: 'ID Card Fee', amount: 20.00 }
];

const SAMPLE_AID = {
  '123456789': { scholarships: 3000, grants: 1500 },
  '987654321': { scholarships: 5000, grants: 2000 },
  '555111222': { scholarships: 1000, grants: 500 }
};

// In-memory payment store
const payments = {};

// ──────────────────────────────────────────────
//  API ROUTES
// ──────────────────────────────────────────────

// GET /api/student/:uin — Look up student & balance
app.get('/api/student/:uin', (req, res) => {
  const { uin } = req.params;

  // For the stub, accept any 9-digit UIN (known ones return sample data)
  const student = SAMPLE_STUDENTS[uin];
  if (!student && uin.length !== 9) {
    return res.status(400).json({ error: 'UIN must be 9 digits.' });
  }

  const name = student ? student.name : req.query.name || 'Test Student';
  const totalCharges = SEMESTER_CHARGES.reduce((sum, c) => sum + c.amount, 0);
  const aid = SAMPLE_AID[uin] || { scholarships: 0, grants: 0 };
  const totalAid = aid.scholarships + aid.grants;

  res.json({
    student: student || {
      uin,
      name,
      email: `${name.toLowerCase().replace(/\s/g, '')}@arkfins.ai`,
      major: 'Undeclared',
      classification: 'Freshman',
      college: 'General Academic'
    },
    charges: SEMESTER_CHARGES,
    totalCharges: totalCharges,
    financialAid: totalAid,
    amountDue: totalCharges - totalAid
  });
});

// POST /api/payment — Process a payment (stub: always succeeds)
app.post('/api/payment', (req, res) => {
  const { studentUin, studentName, amount, paymentMethod, semester } = req.body;

  if (!studentUin || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Invalid payment data. Student UIN and positive amount are required.' });
  }

  // Generate a fake transaction ID
  const txnId = 'AFAI-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 7).toUpperCase();
  const timestamp = new Date().toISOString();

  const paymentRecord = {
    transactionId: txnId,
    studentUin,
    studentName: studentName || 'Unknown',
    amount: parseFloat(amount).toFixed(2),
    paymentMethod: paymentMethod || 'credit_card',
    semester: semester || 'Spring 2026',
    status: 'approved',
    timestamp,
    confirmationMessage: `Payment of $${parseFloat(amount).toFixed(2)} received successfully for UIN ${studentUin}.`
  };

  // Store in memory
  payments[txnId] = paymentRecord;

  console.log(`[STUB] Payment processed: ${txnId} — $${paymentRecord.amount} from ${studentName} (${studentUin})`);

  res.json({
    success: true,
    ...paymentRecord
  });
});

// GET /api/payment/:txnId — Check payment status
app.get('/api/payment/:txnId', (req, res) => {
  const { txnId } = req.params;
  const record = payments[txnId];

  if (!record) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }

  res.json(record);
});

// GET /api/payments — List all payments (admin/debug)
app.get('/api/payments', (req, res) => {
  res.json(Object.values(payments));
});

// ──────────────────────────────────────────────
//  START SERVER
// ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n===================================`);
  console.log(`  ArkFins AI Payment Portal (v1 Stub)`);
  console.log(`  Running on http://localhost:${PORT}`);
  console.log(`===================================\n`);
  console.log(`Sample UINs: 123456789, 987654321, 555111222`);
  console.log(`Any 9-digit UIN will also work (generates test data)\n`);
});
