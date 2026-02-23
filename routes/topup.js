const express = require('express');
const router = express.Router();
const User = require('../models/User');
router.post('/', async (req, res) => {
  const { amount, userId } = req.body;
  if (!amount || amount < 1) return res.status(400).json({ message: 'Невірна сума.' });
  try {
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'Не знайдено користувача.' });
    user.balance += amount;
    await user.save();
    res.json({ message: 'Баланс поповнено!', balance: user.balance });
  } catch (err) {
    res.status(500).json({ message: 'Серверна помилка.' });
  }
});

module.exports = router;
