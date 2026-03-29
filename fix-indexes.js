const mongoose = require('mongoose');

mongoose.connect('mongodb+srv://Tushar_110704:2dc1pkOsEx7yJyXz@cluster0.drxa4k1.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0')
  .then(async () => {
    const db = mongoose.connection.db;

    // Remove null idNumberHash so sparse index works
    const r1 = await db.collection('users').updateMany(
      { 'verification.idNumberHash': null },
      { $unset: { 'verification.idNumberHash': '' } }
    );

    // Remove null phone so sparse index works
    const r2 = await db.collection('users').updateMany(
      { phone: null },
      { $unset: { phone: '' } }
    );

    console.log('Fixed idNumberHash on', r1.modifiedCount, 'users');
    console.log('Fixed phone on', r2.modifiedCount, 'users');
    console.log('Done. Restart your server now.');
    process.exit(0);
  })
  .catch(e => { console.error(e.message); process.exit(1); });
