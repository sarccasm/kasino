const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
require('dotenv').config();

async function createAdmin() {
  await mongoose.connect(process.env.MONGO_URI);

  await User.deleteMany({ role: 'admin' });

  const email = 'adminn.p2p-casino@gmail.com';
  const nickname = 'admin111'; 
  const rawPassword = 'Kata1234';
  const password = await bcrypt.hash(rawPassword, 10);

  const admin = new User({
    email,
    nickname,
    password,
    role: 'admin',
    balance: 1000
  });

  await admin.save();
  console.log('Admin created');
  process.exit();
}
createAdmin();
