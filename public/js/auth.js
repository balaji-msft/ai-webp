// ================================================
//  ArkFins AI — Authentication Client (v2 Production)
// ================================================

'use strict';

const AUTH_STORAGE_KEY = 'arkfins_auth';

const authClient = {
  /**
   * Get stored auth data.
   */
  getAuth() {
    try {
      const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Store auth data.
   */
  setAuth(data) {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
  },

  /**
   * Clear auth data.
   */
  clearAuth() {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  },

  /**
   * Check if user is authenticated.
   */
  isAuthenticated() {
    const auth = this.getAuth();
    if (!auth?.accessToken) return false;

    // Check token expiry (decode JWT payload)
    try {
      const payload = JSON.parse(atob(auth.accessToken.split('.')[1]));
      return payload.exp * 1000 > Date.now();
    } catch {
      return false;
    }
  },

  /**
   * Get Authorization header.
   */
  getHeaders() {
    const auth = this.getAuth();
    const headers = { 'Content-Type': 'application/json' };
    if (auth?.accessToken) {
      headers['Authorization'] = `Bearer ${auth.accessToken}`;
    }
    return headers;
  },

  /**
   * Register a student.
   */
  async register({ uin, email, password, firstName, lastName }) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uin, email, password, firstName, lastName }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Registration failed');

    this.setAuth({ accessToken: data.accessToken, refreshToken: data.refreshToken, student: data.student });
    return data;
  },

  /**
   * Login a student.
   */
  async login({ email, password }) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Login failed');

    this.setAuth({ accessToken: data.accessToken, refreshToken: data.refreshToken, student: data.student });
    return data;
  },

  /**
   * Logout.
   */
  logout() {
    this.clearAuth();
    window.location.href = '/login.html';
  },
};

// Expose globally for inline scripts
window.authClient = authClient;
