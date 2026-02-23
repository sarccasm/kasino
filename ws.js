const WebSocket = require("ws");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Match = require("./models/Match");
const CasinoStats = require("./models/CasinoStats");

function resolve(a, b) {
  if (a === b) return "draw";
  if (
    (a === "rock" && b === "scissors") ||
    (a === "scissors" && b === "paper") ||
    (a === "paper" && b === "rock")
  ) return "win";
  return "lose";
}

function getOutcome(a, b) {
  if (a === b) return "draw";
  if (
    (a === "rock" && b === "scissors") ||
    (a === "scissors" && b === "paper") ||
    (a === "paper" && b === "rock")
  ) return "win";
  return "lose";
}

async function addCommission(amount) {
  let stats = await CasinoStats.findOne();
  if (!stats) stats = new CasinoStats({ totalCommission: 0 });
  stats.totalCommission += amount;
  await stats.save();
}

function setupWebSocket(server, JWT_SECRET) {
  const wss = new WebSocket.Server({ server });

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
          if (!bet || bet < 10 || bet > 1000)
            return ws.send(
              JSON.stringify({ type: "error", msg: "Ставка некоректна" })
            );

          ws.user = user;
          ws.bet = bet;
          ws.send(JSON.stringify({ type: "balance", balance: user.balance }));

          if (!waitingPlayer) {
            waitingPlayer = ws;
            ws.send(JSON.stringify({ type: "status", msg: "Очікування суперника..." }));
          } else {
            if (waitingPlayer.bet !== ws.bet) {
              ws.send({
                type: "error",
                msg: "Ставка не співпадає з суперником. Спробуйте ще раз.",
              });
              waitingPlayer.send({
                type: "status",
                msg: "Суперник відмовився. Очікування нового...",
              });
              waitingPlayer = ws;
              return;
            }

            const player1 = waitingPlayer;
            const player2 = ws;
            waitingPlayer = null;
            const players = [player1, player2];
            const bet = ws.bet;
            const fee = Math.floor(bet * 0.1);

            // Перевіряємо баланс
            if (player1.user.balance < bet || player2.user.balance < bet) {
              players.forEach((p) =>
                p.send(JSON.stringify({ type: "error", msg: "Недостатньо коштів." }))
              );
              return;
            }

            // Знімаємо ставку
            players.forEach((p) => (p.user.balance -= bet));
            await Promise.all(players.map((p) => p.user.save()));

            // Повідомляємо гравцям
            players.forEach((p, i) => {
              p.send(
                JSON.stringify({
                  type: "start",
                  msg: `Гра почалась. Ви Гравець ${i + 1}`,
                  balance: p.user.balance,
                  opponent: players[1 - i].user.email,
                  you: players[i].user.email,
                  bet: bet,
                })
              );
            });

            // Приймаємо ходи по черзі
            players.forEach((p, idx) => {
              p.once("message", async (msg) => {
                try {
                  const data = JSON.parse(msg);
                  if (!data.choice) return;
                  p.choice = data.choice;

                  const other = players[1 - idx];
                  if (other.choice) {
                    // Обидва вибрали
                    const result1 = resolve(player1.choice, player2.choice);
                    const result2 = resolve(player2.choice, player1.choice);

                    if (result1 === "win") {
                      player1.user.balance += 2 * bet - fee;
                      await addCommission(fee);
                    } else if (result2 === "win") {
                      player2.user.balance += 2 * bet - fee;
                      await addCommission(fee);
                    } else {
                      // Нічия
                      players.forEach((pl) => (pl.user.balance += bet));
                    }

                    const result =
                      result1 === "win"
                        ? player1.user.email
                        : result2 === "win"
                        ? player2.user.email
                        : "draw";

                    await Promise.all(players.map((pl) => pl.user.save()));

                    // Записуємо гру в історію
                    const match = new Match({
                      player1: player1.user._id,
                      player2: player2.user._id,
                      choice1: player1.choice,
                      choice2: player2.choice,
                      result,
                    });
                    await match.save();

                    // Результат обом
                    players.forEach((pl, i) => {
                      const outcome = getOutcome(pl.choice, players[1 - i].choice);
                      pl.send(
                        JSON.stringify({
                          type: "result",
                          result: outcome,
                          yourChoice: pl.choice,
                          opponentChoice: players[1 - i].choice,
                          balance: pl.user.balance,
                          opponent: players[1 - i].user.email,
                          you: pl.user.email,
                        })
                      );
                    });
                  }
                } catch (err) {
                  console.error("❌ Error in match message handler:", err.message);
                }
              });
            });
          }
        }

        // 2. Поповнення балансу
        if (parsed.type === "topup") {
          ws.user.balance += 100;
          await ws.user.save();
          ws.send(JSON.stringify({ type: "balance", balance: ws.user.balance }));
        }

        // 3. Історія ігор
        if (parsed.type === "history") {
          const matches = await Match.find({
            $or: [{ player1: ws.user._id }, { player2: ws.user._id }],
          })
            .sort({ timestamp: -1 })
            .populate("player1", "email")
            .populate("player2", "email")
            .limit(10);

          const data = matches.map((m) => ({
            player1: m.player1.email,
            player2: m.player2.email,
            choice1: m.choice1,
            choice2: m.choice2,
            result: m.result,
            timestamp: m.timestamp,
          }));

          ws.send(JSON.stringify({ type: "history", data }));
        }

        // 4. Таблиця лідерів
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
        console.error("❌ WebSocket handler error:", err.message);
      }
    });

    ws.on("close", () => {
      if (waitingPlayer === ws) waitingPlayer = null;
    });

    ws.on("error", (err) => {
      console.error("⛔ WebSocket помилка:", err.message);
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

module.exports = setupWebSocket;
