// ================================================
//  ArkFins AI Payment Portal — Frontend Logic (v1 Stub)
// ================================================

const API_BASE = '';  // Same origin

// ── State ──
let currentBalance = {
  charges: [],
  totalCharges: 0,
  financialAid: 0,
  amountDue: 0
};
let currentStudent = null;

// ── Step 1: Look up student ──
async function lookupStudent() {
  const uin = document.getElementById('studentId').value.trim();
  const name = document.getElementById('studentName').value.trim();
  const email = document.getElementById('studentEmail').value.trim();

  if (!uin || !name || !email) {
    alert('Please fill in all student information fields.');
    return;
  }

  if (uin.length !== 9 || !/^\d{9}$/.test(uin)) {
    alert('UIN must be exactly 9 digits.');
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/student/${uin}?name=${encodeURIComponent(name)}`);
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || 'Failed to look up student.');
      return;
    }

    currentStudent = data.student;
    currentBalance = {
      charges: data.charges,
      totalCharges: data.totalCharges,
      financialAid: data.financialAid,
      amountDue: data.amountDue
    };

    // Populate balance table
    const tbody = document.getElementById('balanceBody');
    tbody.innerHTML = '';
    data.charges.forEach(charge => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${charge.description}</td><td>$${charge.amount.toFixed(2)}</td>`;
      tbody.appendChild(tr);
    });

    document.getElementById('totalCharges').textContent = `$${data.totalCharges.toFixed(2)}`;
    document.getElementById('totalAid').textContent = `-$${data.financialAid.toFixed(2)}`;
    document.getElementById('amountDue').textContent = `$${data.amountDue.toFixed(2)}`;

    // Show balance card
    document.getElementById('balanceCard').classList.remove('hidden');
    document.getElementById('balanceCard').scrollIntoView({ behavior: 'smooth' });

  } catch (err) {
    console.error('Lookup error:', err);
    alert('Network error. Please make sure the server is running.');
  }
}

// ── Step 2: Proceed to payment ──
function proceedToPayment() {
  document.getElementById('paymentAmount').value = currentBalance.amountDue.toFixed(2);
  document.getElementById('paymentCard').classList.remove('hidden');
  document.getElementById('paymentCard').scrollIntoView({ behavior: 'smooth' });
}

// ── Toggle payment method fields ──
function togglePaymentFields() {
  const method = document.getElementById('paymentMethod').value;
  document.getElementById('cardFields').classList.toggle('hidden', method !== 'credit_card');
  document.getElementById('echeckFields').classList.toggle('hidden', method !== 'echeck');
}

// ── Step 3: Submit payment ──
async function submitPayment() {
  const amount = parseFloat(document.getElementById('paymentAmount').value);
  const method = document.getElementById('paymentMethod').value;
  const agreed = document.getElementById('agreeTerms').checked;

  if (!amount || amount <= 0) {
    alert('Please enter a valid payment amount.');
    return;
  }

  if (!method) {
    alert('Please select a payment method.');
    return;
  }

  if (!agreed) {
    alert('Please agree to the terms and conditions to proceed.');
    return;
  }

  // Basic card validation (stub mode — just check fields aren't empty)
  if (method === 'credit_card') {
    const cardNum = document.getElementById('cardNumber').value.trim();
    const cardName = document.getElementById('cardName').value.trim();
    const expiry = document.getElementById('cardExpiry').value.trim();
    const cvv = document.getElementById('cardCvv').value.trim();
    if (!cardNum || !cardName || !expiry || !cvv) {
      alert('Please fill in all card details.');
      return;
    }
  } else if (method === 'echeck') {
    const routing = document.getElementById('routingNumber').value.trim();
    const account = document.getElementById('accountNumber').value.trim();
    if (!routing || !account) {
      alert('Please fill in all bank account details.');
      return;
    }
  }

  // Show loading state
  const submitBtn = document.getElementById('submitBtn');
  const originalText = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> Processing...';

  try {
    // Simulate a brief delay for realism
    await new Promise(resolve => setTimeout(resolve, 1500));

    const res = await fetch(`${API_BASE}/api/payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentUin: currentStudent.uin,
        studentName: currentStudent.name,
        amount: amount,
        paymentMethod: method,
        semester: document.getElementById('semester').value
      })
    });

    const data = await res.json();

    if (!res.ok) {
      alert(data.error || 'Payment failed. Please try again.');
      submitBtn.disabled = false;
      submitBtn.textContent = originalText;
      return;
    }

    // Show confirmation
    document.getElementById('txnId').textContent = data.transactionId;
    document.getElementById('txnAmount').textContent = `$${parseFloat(data.amount).toFixed(2)}`;
    document.getElementById('txnDate').textContent = new Date(data.timestamp).toLocaleString();
    document.getElementById('txnStudent').textContent = `${data.studentName} (${data.studentUin})`;

    // Hide other cards, show confirmation
    document.getElementById('studentLookupCard').classList.add('hidden');
    document.getElementById('balanceCard').classList.add('hidden');
    document.getElementById('paymentCard').classList.add('hidden');
    document.getElementById('confirmationCard').classList.remove('hidden');
    document.getElementById('confirmationCard').scrollIntoView({ behavior: 'smooth' });

  } catch (err) {
    console.error('Payment error:', err);
    alert('Network error. Please make sure the server is running.');
    submitBtn.disabled = false;
    submitBtn.textContent = originalText;
  }
}

// ── Print receipt ──
function printReceipt() {
  window.print();
}
