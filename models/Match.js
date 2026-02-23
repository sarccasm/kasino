const mongoose = require("mongoose");

const matchSchema = new mongoose.Schema({
  player1: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  player2: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  choice1: String,
  choice2: String,
  result: String,
  timestamp: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Match", matchSchema);