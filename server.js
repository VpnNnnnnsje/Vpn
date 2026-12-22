const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
}) : null;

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

function validateTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData) return { user: null, reason: "missing_init_data" };
  if (initData.length > 16384) return { user: null, reason: "payload_too_large" };
  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return { user: null, reason: "duplicate_fields" };
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return { user: null, reason: "hash_missing_or_invalid" };
  if (!Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 86400) return { user: null, reason: "auth_date_invalid_or_expired" };
  params.delete("hash");
  const dataCheckString = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest();
  const expectedHash = Buffer.from(receivedHash, "hex");
  if (expectedHash.length !== calculatedHash.length || !crypto.timingSafeEqual(expectedHash, calculatedHash)) return { user: null, reason: "hash_mismatch" };
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !Number.isSafeInteger(user.id)) return { user: null, reason: "user_invalid" };
    return { user: { id: user.id, first_name: String(user.first_name || "").slice(0, 64), username: String(user.username || "").slice(0, 64) }, reason: null };
  } catch { return { user: null, reason: "user_invalid" }; }
}

function requireTelegramAuth(req, res, next) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return res.status(503).json({ error: "Авторизация Telegram не настроена." });
  const validation = validateTelegramInitData(req.get("X-Telegram-Init-Data"), process.env.TELEGRAM_BOT_TOKEN);
  if (!validation.user) {
    console.warn("Telegram auth rejected:", validation.reason);
    return res.status(401).json({ error: "Сессия Telegram недействительна.", reason: validation.reason });
  }
  req.telegramUser = validation.user;
  next();
}
function requireDatabase(req, res, next) {
  if (!pool) return res.status(503).json({ error: "База аккаунтов ещё не подключена." });
  next();
}
async function ensureSchema() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS neriva_accounts (
      telegram_id BIGINT PRIMARY KEY,
      first_name TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      trial_granted_at TIMESTAMPTZ,
      access_until TIMESTAMPTZ,
      subscription_source TEXT
    )
  `);
}

app.get("/privacy", (_req, res) => res.sendFile(path.join(__dirname, "public", "privacy.html")));
app.get("/faq", (_req, res) => res.sendFile(path.join(__dirname, "public", "faq.html")));
app.get("/api/health", (_req, res) => res.json({ ok: true, app: "NERIVA VPN" }));
app.get("/api/telegram-bot-check", async (_req, res) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(503).json({ configured: false, error: "Bot token is not configured" });
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/getMe", { signal: AbortSignal.timeout(8000) });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok || !data.result?.is_bot) {
      console.warn("Telegram bot identity check rejected:", { httpStatus: response.status, errorCode: data?.error_code || null });
      return res.status(502).json({ configured: true, valid: false, reason: response.status === 401 ? "token_rejected" : "telegram_api_error" });
    }
    return res.json({ configured: true, valid: true, username: data.result.username || null });
  } catch (error) {
    console.warn("Telegram bot identity check network failure:", error?.name || "unknown");
    return res.status(502).json({ configured: true, valid: false, reason: "telegram_unreachable" });
  }
});
app.get("/api/servers", (_req, res) => res.json({ servers }));

app.post("/api/session", (req, res) => {
  if (!process.env.TELEGRAM_BOT_TOKEN) return res.status(503).json({ authenticated: false, error: "Авторизация Telegram пока не настроена." });
  const validation = validateTelegramInitData(req.body?.initData, process.env.TELEGRAM_BOT_TOKEN);
  if (!validation.user) {
    console.warn("Telegram session rejected:", validation.reason);
    return res.status(401).json({ authenticated: false, error: "Не удалось подтвердить профиль Telegram.", reason: validation.reason });
  }
  const user = validation.user;
  return res.json({ authenticated: true, user: { id: user.id, first_name: user.first_name } });
});

app.get("/api/account", requireTelegramAuth, requireDatabase, async (req, res) => {
  try {
    await pool.query("INSERT INTO neriva_accounts (telegram_id, first_name, username) VALUES ($1, $2, $3) ON CONFLICT (telegram_id) DO UPDATE SET first_name = EXCLUDED.first_name, username = EXCLUDED.username",
      [String(req.telegramUser.id), req.telegramUser.first_name, req.telegramUser.username]);
    const result = await pool.query("SELECT telegram_id, first_name, username, created_at, trial_granted_at, access_until FROM neriva_accounts WHERE telegram_id = $1", [String(req.telegramUser.id)]);
    const row = result.rows[0];
    res.json({ account: { id: String(row.telegram_id), firstName: row.first_name, username: row.username, createdAt: row.created_at }, subscription: { active: !!row.access_until && new Date(row.access_until) > new Date(), accessUntil: row.access_until, trialAlreadyGranted: !!row.trial_granted_at }, channel: { configured: !!(process.env.REQUIRED_CHANNEL_ID && process.env.REQUIRED_CHANNEL_URL), url: process.env.REQUIRED_CHANNEL_URL || null } });
  } catch (error) {
    console.error("account endpoint failed:", error.message);
    res.status(503).json({ error: "Не удалось загрузить аккаунт. Попробуй позже." });
  }
});

app.post("/api/claim-subscription", requireTelegramAuth, requireDatabase, async (req, res) => {
  const channelId = process.env.REQUIRED_CHANNEL_ID;
  const channelUrl = process.env.REQUIRED_CHANNEL_URL;
  if (!channelId || !channelUrl) return res.status(503).json({ error: "Обязательный Telegram-канал ещё не настроен." });
  const tgResponse = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getChatMember`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: channelId, user_id: req.telegramUser.id })
  });
  const tgData = await tgResponse.json().catch(() => null);
  if (!tgResponse.ok || !tgData?.ok) return res.status(502).json({ error: "Telegram не смог проверить подписку. Убедись, что бот добавлен в канал и имеет право проверять участников." });
  const status = tgData.result?.status;
  if (!["creator", "administrator", "member"].includes(status) && !(status === "restricted" && tgData.result?.is_member)) {
    return res.status(403).json({ error: "Сначала подпишись на обязательный канал.", channelUrl });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO neriva_accounts (telegram_id, first_name, username) VALUES ($1, $2, $3) ON CONFLICT (telegram_id) DO NOTHING",
      [String(req.telegramUser.id), req.telegramUser.first_name, req.telegramUser.username]);
    const result = await client.query("UPDATE neriva_accounts SET trial_granted_at = NOW(), access_until = NOW() + INTERVAL '30 days', subscription_source = 'telegram_channel' WHERE telegram_id = $1 AND trial_granted_at IS NULL RETURNING access_until",
      [String(req.telegramUser.id)]);
    if (!result.rowCount) {
      const existing = await client.query("SELECT access_until FROM neriva_accounts WHERE telegram_id = $1", [String(req.telegramUser.id)]);
      await client.query("COMMIT");
      return res.status(409).json({ granted: false, error: "Пробный месяц уже выдавался этому аккаунту.", accessUntil: existing.rows[0]?.access_until || null });
    }
    await client.query("COMMIT");
    return res.json({ granted: true, days: 30, accessUntil: result.rows[0].access_until });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("subscription claim failed:", error.message);
    return res.status(503).json({ error: "Не удалось оформить подписку. Попробуй позже." });
  } finally { client.release(); }
});

app.post("/api/connect", requireTelegramAuth, (req, res) => {
  const server = servers.find(item => item.id === req.body?.serverId);
  if (!server) return res.status(400).json({ error: "Неизвестный сервер" });
  return res.status(503).json({ error: "Подключение ещё не готово: VPN-серверы и персональные HAPP-конфигурации пока не подключены." });
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
ensureSchema().then(() => app.listen(PORT, "0.0.0.0", () => console.log(`NERIVA VPN listening on ${PORT}`))).catch(error => {
  console.error("Database initialization failed:", error.message);
  process.exit(1);
});
