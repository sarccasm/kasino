const mongoose = require("mongoose");
const User = require("./models/User");
require("dotenv").config();

async function showUsers() {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await User.find();
  users.forEach(u => {
    console.log(`${u.email} (${u.nickname}) — role: ${u.role}`);
  });
  process.exit();
}

showUsers();