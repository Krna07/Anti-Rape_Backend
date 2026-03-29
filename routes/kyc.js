'use strict';

const express = require('express');
const crypto  = require('crypto');
const multer  = require('multer');

const { protect }         = require('../middleware/auth');
const requireVerification = require('../middleware/requireVerification');
const User                = require('../models/User');
const { uploadPhoto }     = require('../services/cloudinaryService');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// ── ID format regexes ────────────────────────────────────────────────────────
const ID_PATTERNS = {
  aadhaar:         /^\d{12}$/,
  pan:             /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  voter_id:        /^[A-Z]{3}[0-9]{7}$/,
  passport:        /^[A-Z][1-9][0-9]{7}$/,
  driving_license: /^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{11}$/,
};

const VALID_ID_TYPES = Object.keys(ID_PATTERNS);

function normalizeId(idNumber) {
  return idNumber.toUpperCase().replace(/\s+/g, '');
}

function hashId(normalized) {
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function calcAge(dob) {
  const now  = new Date();
  const born = new Date(dob);
  let age = now.getFullYear() - born.getFullYear();
  const m = now.getMonth() - born.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < born.getDate())) age--;
  return age;
}

// ── POST /id-check ────────────────────────────────────────────────────────────
router.post('/id-check', protect, requireVerification(1), async (req, res) => {
  try {
    const { idType, idNumber, dob, idName, expiryDate } = req.body;

    if (!VALID_ID_TYPES.includes(idType)) {
      return res.status(400).json({ message: 'Invalid idType' });
    }

    const normalized = normalizeId(idNumber || '');

    if (!normalized || !ID_PATTERNS[idType].test(normalized)) {
      return res.status(400).json({ message: `Invalid ${idType} number format` });
    }

    const hash = hashId(normalized);
    const existing = await User.findOne({ 'verification.idNumberHash': hash });
    if (existing) {
      return res.status(400).json({ message: 'This ID has already been registered' });
    }

    if (!dob) return res.status(400).json({ message: 'Date of birth is required' });
    if (calcAge(dob) < 18) {
      return res.status(400).json({ message: 'You must be 18 or older to register' });
    }

    if (['passport', 'driving_license'].includes(idType) && expiryDate) {
      if (new Date(expiryDate) < new Date()) {
        return res.status(400).json({ message: 'ID document has expired' });
      }
    }

    return res.json({ valid: true });
  } catch (err) {
    console.error('id-check error:', err);
    return res.status(500).json({ message: err.message });
  }
});

// ── POST /upload ──────────────────────────────────────────────────────────────
router.post('/upload', protect, requireVerification(1), upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const folder = req.body.folder || 'kyc';
    const url = await uploadPhoto(req.file.buffer, folder);
    return res.json({ url });
  } catch (err) {
    console.error('upload error:', err);
    return res.status(500).json({ message: err.message });
  }
});

// ── POST /submit ──────────────────────────────────────────────────────────────
router.post('/submit', protect, requireVerification(1), async (req, res) => {
  try {
    const { idType, idNumber, dob, idName, selfieUrl, idInHandUrl, consentAt, manualReviewFlag } = req.body;

    if (!consentAt) {
      return res.status(400).json({ message: 'You must accept the terms to proceed' });
    }

    if (!selfieUrl || !idInHandUrl) {
      return res.status(400).json({ message: 'Photo uploads are required' });
    }

    if (!VALID_ID_TYPES.includes(idType)) {
      return res.status(400).json({ message: 'Invalid idType' });
    }

    const normalized = normalizeId(idNumber || '');
    const hash = hashId(normalized);

    await User.findByIdAndUpdate(req.user._id, {
      'verification.idType':          idType,
      'verification.idNumberHash':    hash,
      'verification.idNameAsEntered': idName,
      'verification.dob':             new Date(dob),
      'verification.selfieUrl':       selfieUrl,
      'verification.idInHandUrl':     idInHandUrl,
      'verification.consentAt':       new Date(consentAt),
      'verification.status':          'pending',
      'verification.submittedAt':     new Date(),
      ...(manualReviewFlag !== undefined && { 'verification.manualReviewFlag': manualReviewFlag }),
    });

    return res.json({ message: 'KYC submitted for review', status: 'pending' });
  } catch (err) {
    console.error('submit error:', err);
    return res.status(500).json({ message: err.message });
  }
});

// ── GET /pending (admin) ──────────────────────────────────────────────────────
router.get('/pending', protect, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  try {
    const users = await User.find({ 'verification.status': 'pending' })
      .select('_id name email createdAt verification')
      .lean();

    // Strip idNumberHash from response
    const sanitized = users.map(u => {
      if (u.verification) delete u.verification.idNumberHash;
      return u;
    });

    return res.json(sanitized);
  } catch (err) {
    console.error('pending error:', err);
    return res.status(500).json({ message: err.message });
  }
});

// ── POST /review/:userId (admin) ──────────────────────────────────────────────
router.post('/review/:userId', protect, async (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  try {
    const { action, reason } = req.body;
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (action === 'approve') {
      user.verificationLevel          = 2;
      user.verification.status        = 'approved';
      user.verification.reviewedBy    = req.user._id;
      user.verification.reviewedAt    = new Date();
      await user.save();
      return res.json({ message: 'User approved', verificationLevel: 2 });
    }

    if (action === 'reject') {
      if (!reason || !reason.trim()) {
        return res.status(400).json({ message: 'Rejection reason is required' });
      }
      user.verification.rejectionCount  = (user.verification.rejectionCount || 0) + 1;
      user.verification.rejectionReason = reason;
      user.verification.reviewedBy      = req.user._id;
      user.verification.reviewedAt      = new Date();

      const count = user.verification.rejectionCount;
      if (count === 1)      user.verification.status = 'rejected';
      else if (count === 2) user.verification.status = 'locked';
      else                  user.verification.status = 'banned';

      await user.save();
      return res.json({ message: `User ${user.verification.status}` });
    }

    return res.status(400).json({ message: 'Invalid action. Use "approve" or "reject".' });
  } catch (err) {
    console.error('review error:', err);
    return res.status(500).json({ message: err.message });
  }
});

module.exports = router;
