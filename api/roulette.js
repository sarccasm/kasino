const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const User = require('../models/User');

function spinRoulette() {
  return Math.floor(Math.random() * 37); 
}

function checkWin(bet, result) {
  if (bet === 'zero') return result === 0 ? 36 : 0;
  if (bet === 'red') return [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(result) ? 2 : 0;
  if (bet === 'black') return [2,4,6,8,10,11,13,15,17,20,22,24,26,28,29,31,33,35].includes(result) ? 2 : 0;
  if (bet === 'even') return result !== 0 && result % 2 === 0 ? 2 : 0;
  if (bet === 'odd') return result % 2 === 1 ? 2 : 0;
  return 0;
}

router.post('/bet', authMiddleware, async (req, res) => {
  const { bet, sum } = req.body;
  const user = await User.findById(req.user.id);
  if (!user || user.balance < sum) {
    return res.status(400).json({ message: 'Недостатньо коштів!' });
  }
  const result = spinRoulette();
  const coeff = checkWin(bet, result);
  let win = coeff ? sum * coeff : 0;
  user.balance = user.balance - sum + win;
  await user.save();
  res.json({
    result,
    win,
    balance: user.balance,
    message: coeff ? `Випало ${result}. Ви виграли ${win}₴!` : `Випало ${result}. Ви програли.`
  });
});

module.exports = router;
