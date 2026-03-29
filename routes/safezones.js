const express   = require('express');
const router    = express.Router();
const { protect } = require('../middleware/auth');
const SafeZone  = require('../models/SafeZone');

// GET /api/safezones/nearest — find nearest safe zone within 2km
router.get('/nearest', protect, async (req, res) => {
  const { lat, lng } = req.query;
  if (!lat || !lng) {
    return res.status(400).json({ message: 'lat and lng are required' });
  }
  try {
    const zone = await SafeZone.findOne({
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
          $maxDistance: 2000
        }
      }
    });
    res.json(zone);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/safezones — admin only (disabled: admin scope is KYC only)
// PUT /api/safezones/:id — admin only (disabled)
// DELETE /api/safezones/:id — admin only (disabled)

module.exports = router;
