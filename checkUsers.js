const mongoose = require('mongoose');
const User = require('./models/User');
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://justcode790:Ankit790@cluster0forproject1.iz7lot1.mongodb.net/AntiR';

async function check() {
  await mongoose.connect(MONGO_URI);
  const users = await User.find({ email: { $in: ['hero1@test.com', 'hero2@test.com'] } });
  
  // also find whoever is marked online
  const onlineUsers = await User.find({ isOnline: true });

  const fs = require('fs');
  let out = '--- TEST HEROES ---\n';
  users.forEach(u => out += `${u.email} | Online: ${u.isOnline} | Loc: ${u.location.coordinates} | Socket: ${u.socketId}\n`);
  
  const v = onlineUsers.find(u => u.email === 'j@gmail.com');
  if (v) {
    const [lng, lat] = v.location.coordinates;
    const nearby = await User.find({
      _id: { $ne: v._id },
      isOnline: true,
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: 3000
        }
      }
    }).select('email socketId location');
    
    out += `\n--- NEARBY QUERY RESULTS --- (lng: ${lng}, lat: ${lat})\n`;
    nearby.forEach(u => out += `${u.email} | Socket: ${u.socketId}\n`);
  } else {
    out += '\nVictim j@gmail.com not online.\n';
  }
  
  fs.writeFileSync('check_out.txt', out);

  mongoose.disconnect();
}
check();
