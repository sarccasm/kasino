const express = require('express');
const router = express.Router();
const CasinoStats = require('../models/CasinoStats');
const authMiddleware = require('../middleware/auth');

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Доступ заборонено' });
  }
  next();
}

router.get('/stats', authMiddleware, adminOnly, async (req, res) => {
  try {
    const stats = await CasinoStats.findOne();
    if (!stats) {
      return res.status(404).json({ error: 'Статистика не знайдена' });
    }
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Внутрішня помилка сервера' });
  }
});

module.exports = router;
