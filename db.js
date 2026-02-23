const mongoose = require("mongoose");

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/p2p-casino";

function connectDB() {
  mongoose.connect(MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });

  mongoose.connection.on("connected", () => {
    console.log("✅ Підключено до MongoDB");
  });

  mongoose.connection.on("error", (err) => {
    console.error("❌ Помилка MongoDB:", err);
  });
}

module.exports = connectDB;