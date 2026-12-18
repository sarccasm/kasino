const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');

const RED_NUMS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const BLACK_NUMS = [2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35];

function spinRoulette() {
  return Math.floor(Math.random() * 37);
}

function checkWin(bet, value, result) {
  if (bet === 'number') return Number(value) === result ? 36 : 0;
  if (bet === 'zero') return result === 0 ? 36 : 0;
  if (bet === 'red') return RED_NUMS.includes(result) ? 2 : 0;
  if (bet === 'black') return BLACK_NUMS.includes(result) ? 2 : 0;
  if (bet === 'even') return result !== 0 && result % 2 === 0 ? 2 : 0;
  if (bet === 'odd') return result % 2 === 1 ? 2 : 0;
  if (bet === 'low') return result >= 1 && result <= 18 ? 2 : 0;
  if (bet === 'high') return result >= 19 && result <= 36 ? 2 : 0;
  if (bet === 'dozen1') return result >= 1 && result <= 12 ? 3 : 0;
  if (bet === 'dozen2') return result >= 13 && result <= 24 ? 3 : 0;
  if (bet === 'dozen3') return result >= 25 && result <= 36 ? 3 : 0;
  return 0;
}

router.post('/bet', authMiddleware, async (req, res) => {
  try {
    const { bet, value } = req.body;
    const sum = Math.floor(Number(req.body.sum));
    if (!Number.isFinite(sum) || sum < 10 || sum > 5000) {
      return res.status(400).json({ message: 'Некоректна сума ставки (10–5000 ₴).' });
    }
    const user = req.user;
    if (user.balance < sum) {
      return res.status(400).json({ message: 'Недостатньо коштів!' });
    }
    const result = spinRoulette();
    const coeff = checkWin(bet, value, result);
    const win = coeff ? sum * coeff : 0;
    user.balance = user.balance - sum + win;
    await user.save();
    res.json({
      result,
      win,
      balance: user.balance,
      message: coeff ? `Випало ${result}. Ви виграли ${win} ₴!` : `Випало ${result}. Ви програли.`
    });
  } catch (err) {
    res.status(500).json({ message: 'Серверна помилка.' });
  }
});

module.exports = router;
