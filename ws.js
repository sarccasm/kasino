const WebSocket = require("ws");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Match = require("./models/Match");
const CasinoStats = require("./models/CasinoStats");

const VALID_MOVES = ["rock", "scissors", "paper"];

function resolve(a, b) {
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

function safeSend(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function setupWebSocket(server, JWT_SECRET) {
  const wss = new WebSocket.Server({ server, path: "/" });
  // Map bet amount -> waiting player socket so players match by equal stake without kicking others
  const waitingByBet = new Map();

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => (ws.isAlive = true));

    ws.on("message", async (message) => {
      try {
        const parsed = JSON.parse(message);

        if (parsed.type === "init") {
          const decoded = jwt.verify(parsed.token, JWT_SECRET);
          if (!decoded) {
            return safeSend(ws, { type: "error", msg: "Unauthorized" });
          }

          const user = await User.findById(decoded.id);
          if (!user) return;

          const bet = parseInt(parsed.bet, 10);
          if (!bet || bet < 10 || bet > 5000) {
            return safeSend(ws, { type: "error", msg: "Ставка має бути від 10 до 5 000 ₴" });
          }
          if (user.balance < bet) {
            return safeSend(ws, { type: "error", msg: "Недостатньо коштів на балансі." });
          }

          ws.user = user;
          ws.bet = bet;
          safeSend(ws, { type: "balance", balance: user.balance });

          const waitingPlayer = waitingByBet.get(bet);
          if (!waitingPlayer || waitingPlayer.readyState !== WebSocket.OPEN) {
            waitingByBet.set(bet, ws);
            safeSend(ws, { type: "status", msg: "Очікування суперника зі ставкою " + bet + " ₴..." });
          } else {
            // Prevent self-matching from two tabs of same user
            if (waitingPlayer.user._id.toString() === user._id.toString()) {
              return safeSend(ws, { type: "error", msg: "Ви вже очікуєте суперника з іншої вкладки." });
            }

            waitingByBet.delete(bet);
            const player1 = waitingPlayer;
            const player2 = ws;
            const players = [player1, player2];

            // Reload fresh balances from DB before deducting
            const [u1, u2] = await Promise.all([
              User.findById(player1.user._id),
              User.findById(player2.user._id)
            ]);
            if (!u1 || !u2 || u1.balance < bet || u2.balance < bet) {
              players.forEach((p) => safeSend(p, { type: "error", msg: "Недостатньо коштів у одного з гравців." }));
              return;
            }
            player1.user = u1;
            player2.user = u2;

            const fee = Math.max(1, Math.floor(bet * 2 * 0.05));

            u1.balance -= bet;
            u2.balance -= bet;
            await Promise.all([u1.save(), u2.save()]);

            const matchState = {
              bet,
              fee,
              players,
              choices: [null, null],
              finished: false
            };
            player1.activeMatch = matchState;
            player2.activeMatch = matchState;

            players.forEach((p, i) => {
              safeSend(p, {
                type: "start",
                msg: `Суперника знайдено! Банк: ${bet * 2} ₴`,
                balance: p.user.balance,
                opponent: players[1 - i].user.nickname,
                you: p.user.nickname,
                bet
              });
            });
          }
        }

        if (parsed.type === "choice" && ws.activeMatch && !ws.activeMatch.finished) {
          const m = ws.activeMatch;
          const idx = m.players.indexOf(ws);
          if (idx === -1 || m.choices[idx]) return;
          if (!VALID_MOVES.includes(parsed.choice)) return;

          m.choices[idx] = parsed.choice;

          if (m.choices[0] && m.choices[1]) {
            m.finished = true;
            const [p1, p2] = m.players;
            const [c1, c2] = m.choices;
            const res1 = resolve(c1, c2);
            const res2 = resolve(c2, c1);

            if (res1 === "win") {
              p1.user.balance += 2 * m.bet - m.fee;
              await addCommission(m.fee);
            } else if (res2 === "win") {
              p2.user.balance += 2 * m.bet - m.fee;
              await addCommission(m.fee);
            } else {
              p1.user.balance += m.bet;
              p2.user.balance += m.bet;
            }

            await Promise.all([p1.user.save(), p2.user.save()]);

            const winnerName =
              res1 === "win" ? p1.user.nickname : res2 === "win" ? p2.user.nickname : "draw";

            await new Match({
              player1: p1.user._id,
              player2: p2.user._id,
              choice1: c1,
              choice2: c2,
              result: winnerName
            }).save();

            [p1, p2].forEach((pl, i) => {
              pl.activeMatch = null;
              safeSend(pl, {
                type: "result",
                result: i === 0 ? res1 : res2,
                yourChoice: m.choices[i],
                opponentChoice: m.choices[1 - i],
                balance: pl.user.balance,
                opponent: m.players[1 - i].user.nickname,
                you: pl.user.nickname
              });
            });
          }
        }

        if (parsed.type === "history" && ws.user) {
          const matches = await Match.find({
            $or: [{ player1: ws.user._id }, { player2: ws.user._id }]
          })
            .sort({ timestamp: -1 })
            .populate("player1", "nickname email")
            .populate("player2", "nickname email")
            .limit(10);

          const data = matches.map((m) => ({
            player1: m.player1 ? m.player1.nickname : "Гравець",
            player2: m.player2 ? m.player2.nickname : "Гравець",
            choice1: m.choice1,
            choice2: m.choice2,
            result: m.result,
            timestamp: m.timestamp
          }));

          safeSend(ws, { type: "history", data });
        }

        if (parsed.type === "leaders") {
          const topUsers = await User.find().sort({ balance: -1 }).limit(10);
          const data = topUsers.map((u, i) => ({
            rank: i + 1,
            nickname: u.nickname,
            email: u.nickname, // Do not leak private emails to public leaderboard
            balance: u.balance
          }));
          safeSend(ws, { type: "leaders", data });
        }
      } catch (err) {
        console.error("❌ WebSocket handler error:", err.message);
      }
    });

    ws.on("close", async () => {
      if (ws.bet && waitingByBet.get(ws.bet) === ws) {
        waitingByBet.delete(ws.bet);
      }
      // If a player disconnects mid-match before both chose, award forfeit win to remaining player
      if (ws.activeMatch && !ws.activeMatch.finished) {
        const m = ws.activeMatch;
        m.finished = true;
        const other = m.players.find((p) => p !== ws);
        if (other && other.user) {
          other.user.balance += 2 * m.bet - m.fee;
          await Promise.all([other.user.save(), addCommission(m.fee)]);
          other.activeMatch = null;
          safeSend(other, {
            type: "status",
            msg: "Суперник покинув стіл — технічна перемога!"
          });
          safeSend(other, { type: "balance", balance: other.user.balance });
        }
      }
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
