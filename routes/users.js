const router = require('express').Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// GET /api/users/leaderboard
router.get('/leaderboard', protect, async (req, res) => {
  try {
    const users = await User.find({})
      .select('name heroPoints savedCount alertsResponded role')
      .sort({ heroPoints: -1 })
      .limit(20);
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/users/profile
router.patch('/profile', protect, async (req, res) => {
  try {
    const updates = {};
    if (req.body.urgentContact !== undefined) {
      updates.urgentContact = req.body.urgentContact;
    }
    const updatedUser = await User.findByIdAndUpdate(req.user._id, updates, { new: true });
    res.json({ urgentContact: updatedUser.urgentContact });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
