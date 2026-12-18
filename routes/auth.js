const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const router = express.Router();
const User = require("../models/User");
const authMiddleware = require("../middleware/auth");

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_key";

router.post("/register", async (req, res) => {
  try {
    const { email, password, nickname } = req.body;
    if (!email || !password || !nickname) {
      return res.status(400).send("Усі поля обов'язкові");
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanNick = nickname.trim();
    if (cleanNick.length < 3) {
      return res.status(400).send("Нікнейм має містити щонайменше 3 символи");
    }

    const existing = await User.findOne({
      $or: [{ email: cleanEmail }, { nickname: cleanNick }]
    });
    if (existing) return res.status(400).send("Користувач з таким email або нікнеймом вже існує");

    // Password hashing is handled once by User model pre('save') hook
    const newUser = new User({
      email: cleanEmail,
      password,
      nickname: cleanNick,
      role: "user"
    });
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
    if (!identifier || !password) {
      return res.status(400).send("Введіть логін та пароль");
    }

    const cleanId = identifier.trim();
    const user = await User.findOne({
      $or: [{ email: cleanId.toLowerCase() }, { nickname: cleanId }]
    });

    if (!user) {
      return res.status(401).send("Невірний email або пароль.");
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).send("Невірний email або пароль.");
    }

    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, { expiresIn: "24h" });
    res.json({ token, nickname: user.nickname, role: user.role, balance: user.balance });
  } catch (err) {
    console.error("Login error:", err.message);
    res.status(500).send("Server error");
  }
});

// GET профіль
router.get("/profile", authMiddleware, async (req, res) => {
  const user = req.user;
  res.json({
    nickname: user.nickname,
    email: user.email,
    balance: user.balance,
    role: user.role
  });
});

// PUT профіль (без можливості підміни балансу з клієнта!)
router.put("/profile", authMiddleware, async (req, res) => {
  try {
    const user = req.user;
    const { nickname, email, oldPassword, newPassword } = req.body;

    if (nickname && nickname.trim().length >= 3 && nickname.trim() !== user.nickname) {
      const exists = await User.findOne({ nickname: nickname.trim() });
      if (exists && exists._id.toString() !== user._id.toString()) {
        return res.status(400).send("Цей нікнейм вже зайнятий");
      }
      user.nickname = nickname.trim();
    }

    if (email && email.trim().toLowerCase() !== user.email) {
      const cleanEmail = email.trim().toLowerCase();
      const exists = await User.findOne({ email: cleanEmail });
      if (exists && exists._id.toString() !== user._id.toString()) {
        return res.status(400).send("Цей email вже використовується");
      }
      user.email = cleanEmail;
    }

    if (oldPassword && newPassword) {
      const valid = await bcrypt.compare(oldPassword, user.password);
      if (!valid) return res.status(400).send("Поточний пароль невірний");
      // Assign raw newPassword so User pre('save') hook hashes it once (no double hashing!)
      user.password = newPassword;
    }

    await user.save();
    res.json({
      success: true,
      nickname: user.nickname,
      email: user.email,
      balance: user.balance,
      role: user.role
    });
  } catch (err) {
    console.error("Update profile error:", err.message);
    res.status(500).send("Server error");
  }
});

// PATCH: Зміна балансу (з перевіркою достатності коштів)
router.patch("/balance", authMiddleware, async (req, res) => {
  try {
    const diff = Math.trunc(Number(req.body.diff));
    if (!Number.isFinite(diff)) return res.status(400).json({ error: "Invalid diff" });
    if (diff < 0 && req.user.balance + diff < 0) {
      return res.status(400).json({ error: "Недостатньо коштів" });
    }

    req.user.balance += diff;
    await req.user.save();

    res.json({ balance: req.user.balance });
  } catch (err) {
    res.status(500).json({ error: "Balance error" });
  }
});

module.exports = router;
