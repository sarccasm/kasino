/**
 * P2P Казино — Shared Account, Wallet, Ledger & Live Feed Engine
 * Works seamlessly on static hosts (GitHub Pages) and syncs with Node/Express backend when available.
 */
(function () {
  const ACCOUNTS_KEY = "casino_accounts_v2";
  const SESSION_KEY = "casino_active_email";
  const TX_KEY = "casino_transactions_v2";
  const COMMISSION_KEY = "totalCommission";

  const BOT_NAMES = [
    "VegasPro",
    "RoyalAce",
    "LuckyKing",
    "CryptoWolf",
    "MonteCarlo",
    "BlackDiamond",
    "GoldenFox",
    "HighRoller_UA",
    "avel_777",
    "Baron_K"
  ];

  const GAME_LABELS = [
    "Європейська Рулетка",
    "Blackjack 21",
    "Колесо Фортуни",
    "Дуель у кубиках",
    "Підкидання монети",
    "Камінь-Ножиці-Папір"
  ];

  function hashPin(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "h_" + (h >>> 0).toString(16);
  }

  function isStaticEnv() {
    const token = localStorage.getItem("jwt") || "";
    return (
      location.hostname.endsWith("github.io") ||
      location.protocol === "file:" ||
      !token ||
      token.startsWith("demo_token_")
    );
  }

  function getAccounts() {
    try {
      const raw = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
      if (Array.isArray(raw) && raw.length > 0) return raw;
    } catch {}

    // Seed default admin + migrate any legacy demoUsers
    const seeded = [
      {
        id: "acc_admin",
        email: "admin@p2p-casino.ua",
        nickname: "Admin",
        phone: "+380 (99) 000-00-00",
        passwordHash: hashPin("Admin1234"),
        role: "admin",
        balance: 10000,
        avatarIndex: 0,
        createdAt: Date.now() - 86400000 * 7
      }
    ];

    try {
      const legacy = JSON.parse(localStorage.getItem("demoUsers") || "[]");
      legacy.forEach((u, idx) => {
        if (u && u.email && !seeded.some(s => s.email.toLowerCase() === u.email.toLowerCase())) {
          seeded.push({
            id: "acc_leg_" + idx,
            email: u.email.trim().toLowerCase(),
            nickname: u.nickname || u.email.split("@")[0] || "Гравець",
            phone: u.phone || "",
            passwordHash: u.passwordHash || "",
            role: u.email.toLowerCase().includes("admin") ? "admin" : "user",
            balance: 1000,
            avatarIndex: 0,
            createdAt: Date.now()
          });
        }
      });
    } catch {}

    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded));
    return seeded;
  }

  function saveAccounts(list) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  }

  function ensureGuestOrActiveUser() {
    const accounts = getAccounts();
    let activeEmail = (localStorage.getItem(SESSION_KEY) || localStorage.getItem("email") || "").toLowerCase();
    let user = accounts.find(a => a.email.toLowerCase() === activeEmail);

    if (!user) {
      // Check if guest account already exists
      user = accounts.find(a => a.email === "guest@p2p-casino.ua");
      if (!user) {
        const existingBal = parseInt(localStorage.getItem("balance"), 10);
        const startBal = Number.isFinite(existingBal) && existingBal >= 0 ? existingBal : 1000;
        user = {
          id: "acc_guest",
          email: "guest@p2p-casino.ua",
          nickname: localStorage.getItem("name") || "Гість",
          phone: "",
          passwordHash: "",
          role: "user",
          balance: startBal,
          avatarIndex: parseInt(localStorage.getItem("avatarIndex") || "0", 10) || 0,
          isGuest: true,
          createdAt: Date.now()
        };
        accounts.push(user);
        saveAccounts(accounts);
      }
      localStorage.setItem(SESSION_KEY, user.email);
    }

    // Keep legacy localStorage keys synchronized
    localStorage.setItem("balance", String(Math.max(0, Math.floor(user.balance))));
    localStorage.setItem("name", user.nickname);
    localStorage.setItem("email", user.email);
    localStorage.setItem("role", user.role || "user");
    return user;
  }

  function getCurrentUser() {
    return ensureGuestOrActiveUser();
  }

  function isAuthenticated() {
    const token = localStorage.getItem("jwt");
    const user = getCurrentUser();
    return Boolean(token) && !user.isGuest;
  }

  function getBalance() {
    const user = getCurrentUser();
    return Math.max(0, Math.floor(user.balance));
  }

  function recordTransaction(entry) {
    try {
      const list = JSON.parse(localStorage.getItem(TX_KEY) || "[]");
      list.unshift({
        id: "tx_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        time: Date.now(),
        user: getCurrentUser().nickname,
        email: getCurrentUser().email,
        ...entry
      });
      if (list.length > 100) list.length = 100;
      localStorage.setItem(TX_KEY, JSON.stringify(list));
    } catch {}
  }

  function getTransactions(filterEmail) {
    try {
      const list = JSON.parse(localStorage.getItem(TX_KEY) || "[]");
      if (!filterEmail) return list;
      return list.filter(t => (t.email || "").toLowerCase() === filterEmail.toLowerCase());
    } catch {
      return [];
    }
  }

  function setBalance(newBalance, meta) {
    const clean = Math.max(0, Math.floor(Number(newBalance) || 0));
    const accounts = getAccounts();
    const current = getCurrentUser();
    const idx = accounts.findIndex(a => a.email.toLowerCase() === current.email.toLowerCase());
    const prev = idx >= 0 ? accounts[idx].balance : clean;

    if (idx >= 0) {
      accounts[idx].balance = clean;
      saveAccounts(accounts);
    }
    localStorage.setItem("balance", String(clean));

    if (meta && meta.game) {
      recordTransaction({
        type: meta.type || (clean >= prev ? "win" : "bet"),
        game: meta.game,
        delta: clean - prev,
        balanceAfter: clean,
        note: meta.note || ""
      });
    }

    window.dispatchEvent(new CustomEvent("casino:balance", { detail: { balance: clean } }));
    return clean;
  }

  async function adjustBalance(delta, meta) {
    const diff = Math.trunc(Number(delta) || 0);
    const currentBal = getBalance();
    if (diff < 0 && currentBal + diff < 0) {
      throw new Error("Недостатньо коштів на балансі");
    }

    // Sync with backend if live JWT exists
    const token = localStorage.getItem("jwt");
    if (token && !isStaticEnv()) {
      try {
        const res = await fetch("/auth/balance", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token
          },
          body: JSON.stringify({ diff })
        });
        if (res.ok) {
          const data = await res.json();
          return setBalance(data.balance, meta);
        }
      } catch {}
    }

    return setBalance(currentBal + diff, meta);
  }

  function addCommission(amount) {
    const fee = Math.max(0, Math.floor(Number(amount) || 0));
    if (!fee) return;
    const prev = parseInt(localStorage.getItem(COMMISSION_KEY) || "0", 10) || 0;
    localStorage.setItem(COMMISSION_KEY, String(prev + fee));
  }

  function registerAccount({ email, password, phone, nickname, promo }) {
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail) throw new Error("Введіть електронну пошту");
    const accounts = getAccounts();

    if (accounts.some(a => !a.isGuest && a.email.toLowerCase() === cleanEmail)) {
      throw new Error("Користувач з таким email вже зареєстрований");
    }

    let baseNick = (nickname || cleanEmail.split("@")[0] || "Player").trim();
    if (baseNick.length < 3) baseNick = baseNick + "_vip";
    if (accounts.some(a => !a.isGuest && a.nickname.toLowerCase() === baseNick.toLowerCase())) {
      baseNick = baseNick + Math.floor(10 + Math.random() * 89);
    }

    const bonus = promo && promo.trim().length >= 3 ? 500 : 0;
    const startBalance = 1000 + bonus;
    const role = cleanEmail.includes("admin") ? "admin" : "user";

    const newAcc = {
      id: "acc_" + Date.now(),
      email: cleanEmail,
      nickname: baseNick,
      phone: phone || "",
      passwordHash: hashPin(password),
      role,
      balance: startBalance,
      avatarIndex: 0,
      isGuest: false,
      createdAt: Date.now()
    };

    accounts.push(newAcc);
    saveAccounts(accounts);

    // Auto-login immediately
    localStorage.setItem(SESSION_KEY, newAcc.email);
    localStorage.setItem("jwt", "demo_token_" + newAcc.id);
    localStorage.setItem("name", newAcc.nickname);
    localStorage.setItem("email", newAcc.email);
    localStorage.setItem("role", newAcc.role);
    localStorage.setItem("balance", String(newAcc.balance));

    recordTransaction({
      type: "bonus",
      game: "Вітальний бонус",
      delta: startBalance,
      balanceAfter: startBalance,
      note: bonus ? `Стартовий баланс + промокод (+${bonus} ₴)` : "Стартовий баланс нового гравця"
    });

    return newAcc;
  }

  function loginAccount(identifier, password) {
    const cleanId = (identifier || "").trim().toLowerCase();
    const accounts = getAccounts();
    const found = accounts.find(
      a =>
        !a.isGuest &&
        (a.email.toLowerCase() === cleanId || a.nickname.toLowerCase() === cleanId)
    );

    if (!found) {
      throw new Error("Акаунт не знайдено. Зареєструйтеся або перевірте email.");
    }

    if (found.passwordHash && found.passwordHash !== hashPin(password)) {
      throw new Error("Невірний пароль. Перевірте дані та спробуйте ще раз.");
    }

    if (!found.passwordHash) {
      found.passwordHash = hashPin(password);
      saveAccounts(accounts);
    }

    localStorage.setItem(SESSION_KEY, found.email);
    localStorage.setItem("jwt", "demo_token_" + found.id);
    localStorage.setItem("name", found.nickname);
    localStorage.setItem("email", found.email);
    localStorage.setItem("role", found.role || "user");
    localStorage.setItem("balance", String(found.balance));
    localStorage.setItem("avatarIndex", String(found.avatarIndex || 0));
    return found;
  }

  function updateAccountProfile({ nickname, email, oldPassword, newPassword, avatarIndex }) {
    const accounts = getAccounts();
    const current = getCurrentUser();
    const idx = accounts.findIndex(a => a.email.toLowerCase() === current.email.toLowerCase());
    if (idx < 0) throw new Error("Профіль не знайдено");

    const acc = accounts[idx];

    if (nickname && nickname.trim().length >= 3 && nickname.trim() !== acc.nickname) {
      const taken = accounts.some(
        (a, i) => i !== idx && !a.isGuest && a.nickname.toLowerCase() === nickname.trim().toLowerCase()
      );
      if (taken) throw new Error("Цей нікнейм вже зайнятий");
      acc.nickname = nickname.trim();
    }

    if (email && email.trim() && email.trim().toLowerCase() !== acc.email.toLowerCase()) {
      const cleanMail = email.trim().toLowerCase();
      const taken = accounts.some((a, i) => i !== idx && a.email.toLowerCase() === cleanMail);
      if (taken) throw new Error("Цей email вже використовується");
      acc.email = cleanMail;
      acc.isGuest = false;
      localStorage.setItem(SESSION_KEY, cleanMail);
    }

    if (newPassword) {
      if (acc.passwordHash && (!oldPassword || hashPin(oldPassword) !== acc.passwordHash)) {
        throw new Error("Поточний пароль введено невірно");
      }
      if (newPassword.length < 6) {
        throw new Error("Новий пароль має містити щонайменше 6 символів");
      }
      acc.passwordHash = hashPin(newPassword);
    }

    if (typeof avatarIndex === "number") {
      acc.avatarIndex = avatarIndex;
      localStorage.setItem("avatarIndex", String(avatarIndex));
    }

    saveAccounts(accounts);
    localStorage.setItem("name", acc.nickname);
    localStorage.setItem("email", acc.email);
    return acc;
  }

  function logoutAccount() {
    localStorage.removeItem("jwt");
    localStorage.setItem(SESSION_KEY, "guest@p2p-casino.ua");
    const guest = ensureGuestOrActiveUser();
    return guest;
  }

  function generateLiveFeedItem() {
    const bot = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    const game = GAME_LABELS[Math.floor(Math.random() * GAME_LABELS.length)];
    const bets = [50, 100, 150, 200, 250, 500, 750, 1000];
    const bet = bets[Math.floor(Math.random() * bets.length)];
    const mults = [2, 2, 2, 2.5, 3, 6, 11, 36];
    const mult = mults[Math.floor(Math.random() * mults.length)];
    const payout = Math.floor(bet * mult);
    return { player: bot, game, bet, mult, payout, time: new Date() };
  }

  // Sound toggle helper
  function isMuted() {
    return localStorage.getItem("casino_muted") === "1";
  }

  function setMuted(val) {
    localStorage.setItem("casino_muted", val ? "1" : "0");
  }

  function playSound(audioOrId) {
    if (isMuted()) return;
    try {
      const el = typeof audioOrId === "string" ? document.getElementById(audioOrId) : audioOrId;
      if (el) {
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    } catch {}
  }

  // Initialize state immediately
  ensureGuestOrActiveUser();

  window.CasinoEngine = {
    isStaticEnv,
    getAccounts,
    getCurrentUser,
    isAuthenticated,
    getBalance,
    setBalance,
    adjustBalance,
    addCommission,
    recordTransaction,
    getTransactions,
    registerAccount,
    loginAccount,
    updateAccountProfile,
    logoutAccount,
    generateLiveFeedItem,
    isMuted,
    setMuted,
    playSound
  };
})();
