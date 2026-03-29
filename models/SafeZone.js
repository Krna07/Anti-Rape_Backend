const mongoose = require('mongoose');

const safeZoneSchema = new mongoose.Schema({
  name:     { type: String, required: true },
  category: { type: String, enum: ['police_station','hospital','public_area'], required: true },
  location: {
    type:        { type: String, default: 'Point' },
    coordinates: { type: [Number], required: true }  // [lng, lat]
  }
}, { timestamps: true });

safeZoneSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('SafeZone', safeZoneSchema);
