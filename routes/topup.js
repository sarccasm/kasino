const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');

router.post('/', authMiddleware, async (req, res) => {
  const amount = Math.floor(Number(req.body.amount));
  if (!Number.isFinite(amount) || amount < 10 || amount > 14999) {
    return res.status(400).json({ message: 'Сума має бути від 10 до 14 999 ₴.' });
  }
  try {
    req.user.balance += amount;
    await req.user.save();
    res.json({ message: 'Баланс поповнено!', balance: req.user.balance });
  } catch (err) {
    res.status(500).json({ message: 'Серверна помилка.' });
  }
});

module.exports = router;
