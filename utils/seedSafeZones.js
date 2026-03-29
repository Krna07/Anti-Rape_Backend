const mongoose = require('mongoose');
const SafeZone = require('../models/SafeZone');

const safeZones = [
  {
    name: 'Dharavi Police Station',
    category: 'police_station',
    location: { type: 'Point', coordinates: [72.8543, 19.0422] }
  },
  {
    name: 'KEM Hospital',
    category: 'hospital',
    location: { type: 'Point', coordinates: [72.8397, 19.0002] }
  },
  {
    name: 'Bandra Station',
    category: 'public_area',
    location: { type: 'Point', coordinates: [72.8394, 19.0544] }
  },
  {
    name: 'Andheri Police Station',
    category: 'police_station',
    location: { type: 'Point', coordinates: [72.8479, 19.1136] }
  },
  {
    name: 'Lilavati Hospital',
    category: 'hospital',
    location: { type: 'Point', coordinates: [72.8264, 19.0507] }
  }
];

async function seedSafeZones() {
  try {
    await SafeZone.deleteMany({});
    const inserted = await SafeZone.insertMany(safeZones);
    console.log(`Seeded ${inserted.length} safe zones.`);
  } catch (err) {
    console.error('Error seeding safe zones:', err);
  }
}

module.exports = seedSafeZones;

// Run directly: node backend/utils/seedSafeZones.js
if (require.main === module) {
  const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/nri';
  mongoose.connect(MONGO_URI)
    .then(async () => {
      await seedSafeZones();
      await mongoose.disconnect();
    })
    .catch(err => {
      console.error('DB connection error:', err);
      process.exit(1);
    });
}
