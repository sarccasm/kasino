const mongoose = require("mongoose");

const casinoStatsSchema = new mongoose.Schema({
  totalCommission: { type: Number, default: 0 }
});

module.exports = mongoose.model("CasinoStats", casinoStatsSchema);
