/**
 * OTP Service
 * - Always logs OTP to console (for dev/testing)
 * - Sends OTP via Gmail (Nodemailer) if user has email
 * - In-memory store with 10-min TTL and resend rate limiting
 */

const nodemailer = require('nodemailer');

// ── Gmail transporter ─────────────────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'taskflow2410@gmail.com',
    pass: 'vzrdldimmkodxwvj'   // App password (spaces removed)
  }
});

// ── In-memory OTP store ───────────────────────────────────────────────────────
// Map<identifier, { otp, expiresAt, resendCount }>
const otpStore = new Map();

function _generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function _sendEmail(toEmail, otp) {
  await transporter.sendMail({
    from:    '"Anti-R Emergency Network" <taskflow2410@gmail.com>',
    to:      toEmail,
    subject: '🚨 Your Anti-R OTP Code',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto;padding:32px;background:#0d1117;color:#e6edf3;border-radius:12px">
        <h2 style="color:#e53e3e;margin-bottom:8px">ANTI-R</h2>
        <p style="color:#8b949e;font-size:14px;margin-bottom:24px">Emergency Response Network</p>
        <p style="font-size:15px;margin-bottom:16px">Your phone verification OTP is:</p>
        <div style="background:#1c2333;border:1px solid #30363d;border-radius:10px;padding:24px;text-align:center;margin-bottom:24px">
          <span style="font-size:40px;font-weight:900;letter-spacing:12px;color:#38a169">${otp}</span>
        </div>
        <p style="color:#8b949e;font-size:13px">Valid for <strong style="color:#e6edf3">10 minutes</strong>. Do not share this with anyone.</p>
        <p style="color:#8b949e;font-size:12px;margin-top:16px">If you didn't request this, ignore this email.</p>
      </div>
    `
  });
}

/**
 * Generate and store OTP.
 * Always logs to console. Sends email if toEmail provided.
 *
 * @param {string} identifier - phone or userId (used as store key)
 * @param {string} [toEmail]  - email address to send OTP to
 */
async function generateOTP(identifier, toEmail) {
  const existing    = otpStore.get(identifier);
  const resendCount = existing ? existing.resendCount + 1 : 0;

  const otp       = _generateCode();
  const expiresAt = Date.now() + 600000; // 10 min

  otpStore.set(identifier, { otp, expiresAt, resendCount });

  // Always log to console
  console.log(`[OTP] ID: ${identifier} | OTP: ${otp} | Expires: ${new Date(expiresAt).toISOString()}`);

  // Send email if address provided
  if (toEmail) {
    try {
      await _sendEmail(toEmail, otp);
      console.log(`[OTP] Email sent to ${toEmail}`);
    } catch (err) {
      console.error(`[OTP] Email failed for ${toEmail}:`, err.message);
      // Don't throw — OTP still valid via console
    }
  }
}

/**
 * Verify OTP.
 * @param {string} identifier
 * @param {string} code
 * @returns {{ valid: boolean, reason?: string }}
 */
function verifyOTP(identifier, code) {
  const record = otpStore.get(identifier);
  if (!record)                        return { valid: false, reason: 'not_found' };
  if (Date.now() > record.expiresAt)  return { valid: false, reason: 'expired' };
  if (record.otp !== String(code))    return { valid: false, reason: 'incorrect' };
  otpStore.delete(identifier);
  return { valid: true };
}

function canResend(identifier) {
  const record = otpStore.get(identifier);
  if (!record) return true;
  return record.resendCount < 3;
}

module.exports = { generateOTP, verifyOTP, canResend };
