const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const router = express.Router();
const User = require("../models/User");
const authMiddleware = require("../middleware/auth");

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_key";

router.post("/register", async (req, res) => {
  try {
    const { email, password, nickname } = req.body;
    if (!email || !password || !nickname) return res.status(400).send("All fields are required");

    const existing = await User.findOne({ $or: [{ email }, { nickname }] });
    if (existing) return res.status(400).send("User already exists");

    const newUser = new User({ email, password, nickname, role: "user" }); 
    await newUser.save();

    res.status(200).send("Registration successful");
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

router.post("/login", async (req, res) => {
  try {
    const { identifier, password } = req.body;

    const user = await User.findOne({
      $or: [
        { email: identifier },
        { nickname: identifier }
      ]
    });

    if (!user) return res.status(401).send("Вибачте, ваш пароль неправильний. Будь ласка, перевірте свій пароль ще раз.");

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).send("Вибачте, ваш пароль неправильний. Будь ласка, перевірте свій пароль ще раз.");

    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: "24h" });
    res.json({ token, nickname: user.nickname, role: user.role });
  } catch (err) {
    console.error("Login error:", err.message);
    res.status(500).send("Server error");
  }
});

// GET профіль
router.get("/profile", authMiddleware, async (req, res) => {
  const user = req.user;
  res.json({ nickname: user.nickname, email: user.email, balance: user.balance, role: user.role });
});

// PUT профіль (оновлення)
router.put("/profile", authMiddleware, async (req, res) => {
  try {
    const user = req.user;
    const { nickname, email, oldPassword, newPassword, balance } = req.body;

    if (nickname && nickname.length >= 3 && nickname !== user.nickname) {
      const exists = await User.findOne({ nickname });
      if (exists && exists._id.toString() !== user._id.toString()) return res.status(400).send("Nickname already taken");
      user.nickname = nickname;
    }

    if (email && email !== user.email) {
      const exists = await User.findOne({ email });
      if (exists && exists._id.toString() !== user._id.toString()) return res.status(400).send("Email already in use");
      user.email = email;
    }

    if (oldPassword && newPassword) {
      const valid = await bcrypt.compare(oldPassword, user.password);
      if (!valid) return res.status(400).send("Incorrect current password");
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(newPassword, salt);
    }

    if (typeof balance === "number") {
      user.balance = balance;
    }

    await user.save();
    res.json({ success: true, nickname: user.nickname, email: user.email, balance: user.balance, role: user.role });
  } catch (err) {
    console.error("Update profile error:", err.message);
    res.status(500).send("Server error");
  }
});

// PATCH: Зміна балансу (тільки баланс!)
router.patch("/balance", authMiddleware, async (req, res) => {
  try {
    const diff = Number(req.body.diff);
    if (isNaN(diff)) return res.status(400).json({ error: "Invalid diff" });

    req.user.balance += diff;
    if (req.user.balance < 0) req.user.balance = 0;
    await req.user.save();

    res.json({ balance: req.user.balance });
  } catch (err) {
    res.status(500).json({ error: "Balance error" });
  }
});

module.exports = router;
