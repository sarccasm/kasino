const mongoose = require('mongoose');
const User = require('./models/User');
require('dotenv').config();

async function createAdmin() {
  await mongoose.connect(process.env.MONGO_URI);

  await User.deleteMany({ role: 'admin' });

  const email = 'adminn.p2p-casino@gmail.com';
  const nickname = 'admin111';
  const rawPassword = process.env.ADMIN_PASSWORD || 'Kata1234';

  // Pass raw password so User pre('save') hook hashes it once (no double hashing!)
  const admin = new User({
    email,
    nickname,
    password: rawPassword,
    role: 'admin',
    balance: 10000
  });

  await admin.save();
  console.log('Admin created:', email);
  process.exit();
}
createAdmin();
