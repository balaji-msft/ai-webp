// ================================================
//  ArkFins AI — Payment Client with Stripe Elements (v2 Production)
// ================================================

'use strict';

let stripe = null;
let elements = null;
let paymentElement = null;
let currentPayment = null;

// ── Helpers ──

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function apiFetch(url, options = {}) {
  const headers = window.authClient ? window.authClient.getHeaders() : { 'Content-Type': 'application/json' };
  Object.assign(headers, options.headers || {});
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json();

  if (res.status === 401) {
    if (window.authClient) window.authClient.logout();
    throw new Error('Session expired. Please log in again.');
  }
  if (!res.ok) {
    throw new Error(data.error?.message || data.error || 'Request failed');
  }
  return data;
}

// ── Stripe Init ──

async function initStripe() {
  try {
    const res = await fetch('/api/payments/config/publishable-key');
    if (!res.ok) { console.warn('No Stripe config endpoint — stub mode'); return; }
    const data = await res.json();
    if (data.publishableKey) {
      stripe = Stripe(data.publishableKey);
      console.log('[payment] Stripe initialized');
    }
  } catch (err) {
    console.warn('[payment] Stripe init skipped:', err.message);
  }
}

// ── Step 1: Look up balance ──

async function lookupBalance() {
  const semester = document.getElementById('semester').value;
  if (!semester) { alert('Please select a semester.'); return; }

  if (window.authClient && !window.authClient.isAuthenticated()) {
    window.location.href = '/login.html';
    return;
  }

  try {
    const data = await apiFetch(`/api/students/me/balance?semester=${encodeURIComponent(semester)}`);

    const tbody = document.getElementById('balanceBody');
    tbody.innerHTML = '';
    data.charges.forEach((c) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeHtml(c.description)}</td><td>$${c.amount.toFixed(2)}</td>`;
      tbody.appendChild(tr);
    });

    document.getElementById('totalCharges').textContent = `$${data.totalCharges.toFixed(2)}`;
    document.getElementById('totalPaid').textContent   = `-$${data.totalPaid.toFixed(2)}`;
    document.getElementById('amountDue').textContent    = `$${data.amountDue.toFixed(2)}`;

    document.getElementById('balanceCard').classList.remove('hidden');
    document.getElementById('balanceCard').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    alert(err.message);
  }
}

// ── Step 2: Create PaymentIntent & mount Stripe Elements ──

function getSelectedMethod() {
  const radio = document.querySelector('input[name="paymentMethod"]:checked');
  return radio ? radio.value : 'CREDIT_CARD';
}

function onMethodChange() {
  // Reset payment card if already showing
  const paymentCard = document.getElementById('paymentCard');
  if (!paymentCard.classList.contains('hidden')) {
    // Re-initiate with new method
    proceedToPayment();
  }
}

async function proceedToPayment() {
  const amountDue = parseFloat(document.getElementById('amountDue').textContent.replace('$', ''));
  const semester  = document.getElementById('semester').value;
  const method    = getSelectedMethod();

  if (amountDue <= 0) { alert('No balance due for this semester.'); return; }

  try {
    const data = await apiFetch('/api/payments', {
      method: 'POST',
      body: JSON.stringify({ amount: amountDue, semester, method }),
    });

    currentPayment = data;
    document.getElementById('paymentAmountDisplay').textContent = `$${amountDue.toFixed(2)}`;

    if (stripe && data.clientSecret) {
      // Mount Stripe Payment Element
      const appearance = {
        theme: 'stripe',
        variables: { colorPrimary: '#500000', fontFamily: 'Segoe UI, sans-serif' },
      };
      elements = stripe.elements({ clientSecret: data.clientSecret, appearance });
      paymentElement = elements.create('payment');
      paymentElement.mount('#payment-element');

      document.getElementById('stripeFormContainer').classList.remove('hidden');
      document.getElementById('stubFormContainer').classList.add('hidden');
    } else {
      // Stub mode
      document.getElementById('stripeFormContainer').classList.add('hidden');
      document.getElementById('stubFormContainer').classList.remove('hidden');
    }

    document.getElementById('paymentCard').classList.remove('hidden');
    document.getElementById('paymentCard').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    alert(err.message);
  }
}

// ── Step 3: Submit payment ──

async function submitPayment() {
  const agreed = document.getElementById('agreeTerms').checked;
  if (!agreed) { alert('Please agree to the terms and conditions.'); return; }

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> Processing...';

  try {
    if (stripe && elements) {
      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: `${window.location.origin}/payment.html?success=1` },
        redirect: 'if_required',
      });
      if (error) throw new Error(error.message);

      // Sync status on backend
      if (currentPayment?.paymentId) {
        const piId = currentPayment.stripePaymentIntentId || currentPayment.clientSecret?.split('_secret_')[0];
        await apiFetch('/api/payments/confirm', { method: 'POST', body: JSON.stringify({ paymentIntentId: piId }) });
      }
    } else {
      // Stub mode
      await new Promise((r) => setTimeout(r, 1500));
    }

    showConfirmation();
  } catch (err) {
    alert(err.message);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit Payment';
  }
}

// ── Confirmation ──

function showConfirmation() {
  const auth = window.authClient ? window.authClient.getAuth() : null;

  document.getElementById('txnId').textContent     = currentPayment?.paymentId || 'N/A';
  document.getElementById('txnAmount').textContent  = document.getElementById('paymentAmountDisplay').textContent;
  document.getElementById('txnDate').textContent    = new Date().toLocaleString();
  document.getElementById('txnStudent').textContent = auth?.student
    ? `${auth.student.firstName} ${auth.student.lastName}`
    : 'N/A';

  document.querySelectorAll('.step-card').forEach((el) => el.classList.add('hidden'));
  document.getElementById('confirmationCard').classList.remove('hidden');
  document.getElementById('confirmationCard').scrollIntoView({ behavior: 'smooth' });
}

function printReceipt() { window.print(); }

// ── Init ──

document.addEventListener('DOMContentLoaded', () => {
  initStripe();

  // If redirected back from Stripe with ?success=1
  const params = new URLSearchParams(window.location.search);
  if (params.get('success') === '1') {
    document.querySelectorAll('.step-card').forEach((el) => el.classList.add('hidden'));
    document.getElementById('confirmationCard').classList.remove('hidden');
  }
});
