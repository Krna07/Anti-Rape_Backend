require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

const MONGO_URI = process.env.MONGO_URI;

async function seedAdmin() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected.');

    const email = 'admin@gmail.com';
    const password = '12345678';

    const existingAdmin = await User.findOne({ email });
    if (existingAdmin) {
      console.log('Admin already exists. Updating role to admin...');
      existingAdmin.role = 'admin';
      existingAdmin.password = password; // this will be hashed by pre-save hook
      await existingAdmin.save();
      console.log('Admin account updated successfully.');
    } else {
      console.log('Creating new admin account...');
      const admin = new User({
        name: 'System Admin',
        email,
        password,
        role: 'admin',
        phone: '+91 00000 00000' // Phone is required by the schema sometimes
      });
      await admin.save();
      console.log('Admin account created successfully.');
    }
  } catch (err) {
    console.error('Error seeding admin:', err.message);
    if (err.stack) console.error(err.stack);
  } finally {
    mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

seedAdmin();
