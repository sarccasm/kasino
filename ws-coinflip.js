const jwt = require("jsonwebtoken");
const User = require("./models/User");
const CoinFlip = require("./models/CoinFlip");
const CasinoStats = require("./models/CasinoStats");

async function addCommission(amount) {
  let stats = await CasinoStats.findOne();
  if (!stats) stats = new CasinoStats({ totalCommission: 0 });
  stats.totalCommission += amount;
  await stats.save();
}

function setupCoinFlip(server, JWT_SECRET) {
  const WebSocket = require("ws");
  const wss = new WebSocket.Server({ server, path: "/coinflip" });

  let waitingPlayer = null;

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => (ws.isAlive = true));

    ws.on("message", async (message) => {
      try {
        const parsed = JSON.parse(message);

        if (parsed.type === "init") {
          const decoded = jwt.verify(parsed.token, JWT_SECRET);
          if (!decoded)
            return ws.send(JSON.stringify({ type: "error", msg: "Unauthorized" }));

          const user = await User.findById(decoded.id);
          if (!user) return;

          const bet = parseInt(parsed.bet);
          const side = parsed.side === "heads" ? "heads" : "tails";
          if (!bet || bet < 10 || bet > 1000)
            return ws.send(JSON.stringify({ type: "error", msg: "Ставка некоректна" }));

          ws.user = user;
          ws.bet = bet;
          ws.side = side;
          ws.send(JSON.stringify({ type: "balance", balance: user.balance }));

          // Матчмейкінг
          if (!waitingPlayer) {
            waitingPlayer = ws;
            ws.send(JSON.stringify({ type: "status", msg: "Очікування суперника..." }));
          } else {
            // Перевірка однакової ставки та різних сторін (не два орли)
            if (waitingPlayer.bet !== ws.bet) {
              ws.send(
                JSON.stringify({
                  type: "error",
                  msg: "Ставка не співпадає з суперником. Спробуйте ще раз.",
                })
              );
              waitingPlayer.send(
                JSON.stringify({
                  type: "status",
                  msg: "Суперник відмовився. Очікування нового...",
                })
              );
              waitingPlayer = ws;
              return;
            }
            if (waitingPlayer.side === ws.side) {
              ws.send(
                JSON.stringify({
                  type: "error",
                  msg: "Сторона монети не співпадає з суперником. Спробуйте ще раз.",
                })
              );
              waitingPlayer.send(
                JSON.stringify({
                  type: "status",
                  msg: "Суперник відмовився. Очікування нового...",
                })
              );
              waitingPlayer = ws;
              return;
            }

            const player1 = waitingPlayer;
            const player2 = ws;
            waitingPlayer = null;

            const players = [player1, player2];
            const bet = ws.bet;
            const fee = Math.floor(bet * 0.1);

            // Перевірка балансу
            if (player1.user.balance < bet || player2.user.balance < bet) {
              players.forEach((p) =>
                p.send(JSON.stringify({ type: "error", msg: "Недостатньо коштів." }))
              );
              return;
            }

            // Знімаємо ставку
            players.forEach((p) => (p.user.balance -= bet));
            await Promise.all(players.map((p) => p.user.save()));

            players.forEach((p, i) => {
              p.send(
                JSON.stringify({
                  type: "start",
                  msg: `Гра почалась! Ти: ${p.user.email} | Суперник: ${players[1 - i].user.email}`,
                  balance: p.user.balance,
                  opponent: players[1 - i].user.email,
                  you: players[i].user.email,
                  bet: bet,
                })
              );
            });

            // Емуляція кидка монети
            setTimeout(async () => {
              const sides = ["heads", "tails"];
              const flip = sides[Math.floor(Math.random() * 2)];
              let winner;
              let resultText = [
                player1.side === flip ? "win" : "lose",
                player2.side === flip ? "win" : "lose",
              ];

              if (player1.side === flip) {
                player1.user.balance += 2 * bet - fee;
                await addCommission(fee);
                winner = player1.user.email;
              } else {
                player2.user.balance += 2 * bet - fee;
                await addCommission(fee);
                winner = player2.user.email;
              }
              await Promise.all(players.map((p) => p.user.save()));

              // Зберігаємо гру
              const flipGame = new CoinFlip({
                player1: player1.user._id,
                player2: player2.user._id,
                side1: player1.side,
                side2: player2.side,
                winner,
                flip,
                bet,
              });
              await flipGame.save();

              // Відправляємо результат обом
              players.forEach((p, i) => {
                p.send(
                  JSON.stringify({
                    type: "result",
                    result: resultText[i],
                    flip,
                    winner,
                    side: p.side,
                    opponentSide: players[1 - i].side,
                    balance: p.user.balance,
                  })
                );
              });
            }, 1500);
          }
        }

        if (parsed.type === "history") {
          const games = await CoinFlip.find({
            $or: [{ player1: ws.user._id }, { player2: ws.user._id }],
          })
            .sort({ timestamp: -1 })
            .populate("player1", "email")
            .populate("player2", "email")
            .limit(10);

          const data = games.map((g) => ({
            player1: g.player1.email,
            player2: g.player2.email,
            side1: g.side1,
            side2: g.side2,
            winner: g.winner,
            flip: g.flip,
            bet: g.bet,
            timestamp: g.timestamp,
          }));

          ws.send(JSON.stringify({ type: "history", data }));
        }

        if (parsed.type === "leaders") {
          const topUsers = await User.find().sort({ balance: -1 }).limit(10);
          const data = topUsers.map((u, i) => ({
            rank: i + 1,
            email: u.email,
            balance: u.balance,
          }));
          ws.send(JSON.stringify({ type: "leaders", data }));
        }
      } catch (err) {
        console.error("❌ CoinFlip WebSocket error:", err.message);
      }
    });

    ws.on("close", () => {
      if (waitingPlayer === ws) waitingPlayer = null;
    });

    ws.on("error", (err) => {
      console.error("⛔ CoinFlip WebSocket помилка:", err.message);
    });
  });

  setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);
}

module.exports = setupCoinFlip;
