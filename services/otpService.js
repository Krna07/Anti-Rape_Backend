/**
 * OTP Service
 * In-memory OTP store with 10-minute TTL and resend rate limiting.
 * Sends via MSG91 if MSG91_API_KEY env var is set, otherwise logs to console.
 */

const https = require('https');

// Map<phone: string, { otp: string, expiresAt: number, resendCount: number }>
const otpStore = new Map();

/**
 * Generate a 6-digit OTP string (zero-padded).
 */
function _generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Send OTP via MSG91 HTTP API.
 * @param {string} phone - E.164 phone number (e.g. "+919876543210")
 * @param {string} otp
 * @returns {Promise<void>}
 */
function _sendViaMSG91(phone, otp) {
  return new Promise((resolve, reject) => {
    // Strip leading '+' for MSG91
    const mobile = phone.replace(/^\+/, '');
    const apiKey = process.env.MSG91_API_KEY;
    const senderId = process.env.MSG91_SENDER_ID || 'ANTIRR';
    const templateId = process.env.MSG91_TEMPLATE_ID || '';

    const payload = JSON.stringify({
      template_id: templateId,
      mobile,
      authkey: apiKey,
      otp,
    });

    const options = {
      hostname: 'api.msg91.com',
      path: '/api/v5/otp',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        authkey: apiKey,
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          reject(new Error(`MSG91 error ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

/**
 * Generate and store an OTP for the given phone number.
 * - Resets resendCount to 0 on first send.
 * - Increments resendCount on subsequent calls.
 * - Sends via MSG91 if MSG91_API_KEY is set, otherwise logs to console.
 *
 * @param {string} phone - E.164 phone number
 * @returns {Promise<void>}
 */
async function generateOTP(phone) {
  const existing = otpStore.get(phone);
  const resendCount = existing ? existing.resendCount + 1 : 0;

  const otp = _generateCode();
  const expiresAt = Date.now() + 600000; // 10 minutes

  otpStore.set(phone, { otp, expiresAt, resendCount });

  if (process.env.MSG91_API_KEY) {
    await _sendViaMSG91(phone, otp);
  } else {
    console.log(`[OTP] Phone: ${phone} | OTP: ${otp} | Expires: ${new Date(expiresAt).toISOString()}`);
  }
}

/**
 * Verify an OTP for the given phone number.
 *
 * @param {string} phone
 * @param {string} code
 * @returns {{ valid: boolean, reason?: string }}
 */
function verifyOTP(phone, code) {
  const record = otpStore.get(phone);

  if (!record) {
    return { valid: false, reason: 'not_found' };
  }

  if (Date.now() > record.expiresAt) {
    return { valid: false, reason: 'expired' };
  }

  if (record.otp !== String(code)) {
    return { valid: false, reason: 'incorrect' };
  }

  // Valid — remove from store to prevent replay
  otpStore.delete(phone);
  return { valid: true };
}

/**
 * Check whether a resend is allowed for the given phone.
 * Returns true if resendCount < 3.
 *
 * @param {string} phone
 * @returns {boolean}
 */
function canResend(phone) {
  const record = otpStore.get(phone);
  if (!record) return true; // first send is always allowed
  return record.resendCount < 3;
}

/**
 * Increment the resend counter for the given phone.
 *
 * @param {string} phone
 */
function incrementResend(phone) {
  const record = otpStore.get(phone);
  if (record) {
    record.resendCount += 1;
  }
}

module.exports = { generateOTP, verifyOTP, canResend, incrementResend };
