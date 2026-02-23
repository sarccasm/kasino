const mongoose = require("mongoose");
const CoinFlipSchema = new mongoose.Schema({
  player1: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  player2: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  side1: String,
  side2: String,
  winner: String,
  flip: String,
  bet: Number,
  timestamp: { type: Date, default: Date.now }
});
module.exports = mongoose.model("CoinFlip", CoinFlipSchema);
