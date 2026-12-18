require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");

const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");
const connectDB = require("./db");
const setupWebSocket = require("./ws");
const setupCoinFlip = require("./ws-coinflip");
const topupRoutes = require("./routes/topup");
const wayforpayRoutes = require("./api/wayforpay");
const rouletteRoutes = require("./api/roulette");

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_key";
const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);

connectDB();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use("/api/topup", topupRoutes);
app.use("/api/wayforpay", wayforpayRoutes);
app.use("/api/roulette", rouletteRoutes); 

app.get("/", (req, res) => {
  res.redirect("/lobbi.html");
});

setupWebSocket(server, JWT_SECRET);
setupCoinFlip(server, JWT_SECRET);

server.listen(PORT, () => {
  console.log(`✅ Сервер запущено на http://localhost:${PORT}`);
});
