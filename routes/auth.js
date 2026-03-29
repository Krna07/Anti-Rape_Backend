const router = require('express').Router();
const User = require('../models/User');
const { signToken, protect } = require('../middleware/auth');
const { generateOTP, verifyOTP, canResend } = require('../services/otpService');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone, role, urgentContact } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ message: 'Email already registered' });

    if (phone) {
      const phoneExists = await User.findOne({ phone });
      if (phoneExists) return res.status(400).json({ message: 'Phone number already registered' });
    }

    const user = new User({ name, email, password, phone, role, urgentContact });
    await user.save();

    const token = signToken(user._id);
    res.status(201).json({
      token,
      user: {
        _id: user._id, name: user.name, email: user.email,
        role: user.role, heroPoints: 0, savedCount: 0,
        alertsTriggered: 0, alertsResponded: 0, trustScore: 100,
        verificationLevel: 0, urgentContact: user.urgentContact || ''
      }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password required' });

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });
    if (user.isSuspended) return res.status(403).json({ message: 'Account suspended' });
    if (user.verification && user.verification.status === 'locked') {
      return res.status(403).json({ message: 'Your account has been locked due to repeated verification failures. Please contact support.' });
    }
    if (user.verification && user.verification.status === 'banned') {
      return res.status(403).json({ message: 'This account has been permanently suspended.' });
    }

    const match = await user.matchPassword(password);
    if (!match) return res.status(400).json({ message: 'Invalid credentials' });

    const token = signToken(user._id);
    res.json({
      token,
      user: {
        _id: user._id, name: user.name, email: user.email, role: user.role,
        heroPoints: user.heroPoints, savedCount: user.savedCount,
        alertsTriggered: user.alertsTriggered, alertsResponded: user.alertsResponded,
        trustScore: user.trustScore, urgentContact: user.urgentContact || ''
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: err.message });
  }
});

// GET /api/auth/me
router.get('/me', protect, (req, res) => {
  res.json(req.user);
});

// POST /api/auth/otp/send
router.post('/otp/send', protect, async (req, res) => {
  try {
    const identifier = req.user.phone || req.user._id.toString();
    if (!canResend(identifier)) {
      return res.status(429).json({ message: 'Resend limit reached. Try again later.' });
    }
    await generateOTP(identifier, req.user.email);
    res.json({ message: 'OTP sent to your email and logged in console', expiresIn: 600 });
  } catch (err) {
    console.error('OTP send error:', err);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/otp/verify
router.post('/otp/verify', protect, async (req, res) => {
  try {
    const identifier = req.user.phone || req.user._id.toString();
    const { otp } = req.body;
    const result = verifyOTP(identifier, otp);
    if (!result.valid) {
      if (result.reason === 'expired')   return res.status(400).json({ message: 'OTP expired' });
      if (result.reason === 'incorrect') return res.status(400).json({ message: 'Incorrect OTP' });
      if (result.reason === 'not_found') return res.status(400).json({ message: 'OTP not found. Request a new one.' });
    }
    await User.findByIdAndUpdate(req.user._id, { verificationLevel: 1 });
    res.json({ message: 'Phone verified ✅', verificationLevel: 1 });
  } catch (err) {
    console.error('OTP verify error:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
