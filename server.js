const express = require("express");
const path = require("path");
const crypto = require("crypto");
const app = express();
const PORT = process.env.PORT || 3000;
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' https://telegram.org; connect-src 'self'; img-src 'self' data:; style-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(express.static(path.join(__dirname, "public")));

const servers = [
  { id: "de", name: "Германия", city: "Франкфурт", flag: "🇩🇪", type: "standard", status: "setup_required" },
  { id: "nl", name: "Нидерланды", city: "Амстердам", flag: "🇳🇱", type: "standard", status: "setup_required" },
  { id: "pl", name: "Польша", city: "Варшава", flag: "🇵🇱", type: "standard", status: "setup_required" },
  { id: "fi", name: "Финляндия", city: "Хельсинки", flag: "🇫🇮", type: "standard", status: "setup_required" },
  { id: "game", name: "Игровой сервер", city: "Германия", flag: "🎮", type: "gaming", status: "setup_required" }
];

function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData || initData.length > 4096) return null;
  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return null;
  if (!Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 86400) return null;
  params.delete("hash");
  params.delete("signature");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest();
  const expectedHash = Buffer.from(receivedHash, "hex");
  if (expectedHash.length !== calculatedHash.length || !crypto.timingSafeEqual(expectedHash, calculatedHash)) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !Number.isInteger(user.id)) return null;
    return { id: user.id, first_name: String(user.first_name || "").slice(0, 64) };
  } catch {
    return null;
  }
}

app.get("/privacy", (_req, res) => res.sendFile(path.join(__dirname, "public", "privacy.html")));
app.get("/faq", (_req, res) => res.sendFile(path.join(__dirname, "public", "faq.html")));

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "NERIVA VPN" }));
app.get("/api/servers", (_req, res) => res.json({ servers }));

app.post("/api/session", (req, res) => {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    return res.status(503).json({ authenticated: false, error: "Авторизация Telegram пока не настроена." });
  }
  const user = verifyTelegramInitData(req.body?.initData, process.env.TELEGRAM_BOT_TOKEN);
  if (!user) return res.status(401).json({ authenticated: false, error: "Не удалось подтвердить профиль Telegram. Открой приложение через бота." });
  return res.json({ authenticated: true, user });
});

function requireTelegramAuth(req, res, next) {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    return res.status(503).json({ error: "Авторизация Telegram пока не настроена." });
  }
  const initData = req.get("X-Telegram-Init-Data");
  const user = verifyTelegramInitData(initData, process.env.TELEGRAM_BOT_TOKEN);
  if (!user) {
    return res.status(401).json({ error: "Сначала открой NERIVA через Telegram-бота." });
  }
  req.telegramUser = user;
  next();
}

app.post("/api/connect", requireTelegramAuth, (req, res) => {
  const server = servers.find(item => item.id === req.body?.serverId);
  if (!server) return res.status(400).json({ error: "Неизвестный сервер" });
  return res.status(503).json({ error: "Подключение ещё не готово: VPN-инфраструктура и персональные конфигурации не подключены." });
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`NERIVA VPN listening on ${PORT}`));
