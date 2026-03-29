const mongoose = require('mongoose');
const User = require('./models/User');

const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://justcode790:Ankit790@cluster0forproject1.iz7lot1.mongodb.net/AntiR';

async function seedUsers() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected to DB.');

    const mockUsers = [
      {
        name: 'John Rescuer',
        email: 'hero1@test.com',
        role: 'rescuer',
        phone: '+91 9999900001'
      },
      {
        name: 'Sarah Volunteer',
        email: 'hero2@test.com',
        role: 'rescuer',
        phone: '+91 9999900002'
      }
    ];

    for (const data of mockUsers) {
      const existing = await User.findOne({ email: data.email });
      if (existing) {
        console.log(`User ${data.email} already exists. Updating verification level...`);
        existing.verificationLevel = 2; // Fully verified
        existing.verification.status = 'approved';
        await existing.save();
      } else {
        console.log(`Creating test user: ${data.email}...`);
        const user = new User({
          ...data,
          password: 'password123',
          verificationLevel: 2, // Fully verified
          verification: { 
            status: 'approved',
            idNumberHash: `dummy_hash_${Date.now()}_${Math.random()}` 
          },
          trustScore: 100
        });
        await user.save();
      }
    }

    console.log('\n--- SUCCESS ---');
    console.log('Test users are ready!');
    console.log('Log into a second browser (or incognito window) with:');
    console.log('1. Email: hero1@test.com | Password: password123');
    console.log('2. Email: hero2@test.com | Password: password123');
    console.log('---------------');

  } catch (err) {
    console.error('Error seeding users:', err.message);
    if (err.stack) console.error(err.stack);
  } finally {
    mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

seedUsers();
