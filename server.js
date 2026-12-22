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

function getTelegramBotToken() {
  let token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  token = token.replace(/^["'`]|["'`]$/g, "");
  token = token.replace(/^https?:\/\/api\.telegram\.org\/bot/i, "");
  token = token.replace(/^bot(?=\d+:)/i, "");
  token = token.replace(/\/(?:getMe|setChatMenuButton|getChatMember).*$/i, "");
  return token.trim();
}

function requireTelegramAuth(req, res, next) {
  if (!getTelegramBotToken()) return res.status(503).json({ error: "Авторизация Telegram не настроена." });
  const validation = validateTelegramInitData(req.get("X-Telegram-Init-Data"), getTelegramBotToken());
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
      account_code TEXT,
      referral_code TEXT,
      referred_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      trial_granted_at TIMESTAMPTZ,
      access_until TIMESTAMPTZ,
      subscription_source TEXT
    )
  `);
  await pool.query("ALTER TABLE neriva_accounts ADD COLUMN IF NOT EXISTS account_code TEXT");
  await pool.query("ALTER TABLE neriva_accounts ADD COLUMN IF NOT EXISTS referral_code TEXT");
  await pool.query("ALTER TABLE neriva_accounts ADD COLUMN IF NOT EXISTS referred_by TEXT");
  const missingCodes = await pool.query("SELECT telegram_id FROM neriva_accounts WHERE account_code IS NULL OR referral_code IS NULL");
  for (const row of missingCodes.rows) {
    await pool.query(
      "UPDATE neriva_accounts SET account_code = COALESCE(account_code, $2), referral_code = COALESCE(referral_code, $3) WHERE telegram_id = $1",
      [String(row.telegram_id), "NVR-" + crypto.randomBytes(4).toString("hex").toUpperCase(), crypto.randomBytes(5).toString("hex").toUpperCase()]
    );
  }
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS neriva_accounts_account_code_uq ON neriva_accounts(account_code)");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS neriva_accounts_referral_code_uq ON neriva_accounts(referral_code)");
}

async function configureTelegramMenuButton() {
  const token = getTelegramBotToken();
  if (!token) {
    console.warn("Telegram bot setup skipped: token_missing");
    return;
  }
  try {
    const meResponse = await fetch("https://api.telegram.org/bot" + token + "/getMe", { signal: AbortSignal.timeout(8000) });
    const me = await meResponse.json().catch(() => null);
    if (!meResponse.ok || !me?.ok || !me.result?.is_bot) {
      console.warn("Telegram bot setup rejected:", { httpStatus: meResponse.status, errorCode: me?.error_code || null });
      return;
    }
    if (me.result.username !== "NerivaVPN_bot") {
      console.warn("Telegram bot setup skipped: unexpected_bot_identity");
      return;
    }
    const menuResponse = await fetch("https://api.telegram.org/bot" + token + "/setChatMenuButton", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ menu_button: {
        type: "web_app",
        text: "Открыть NERIVA",
        web_app: { url: "https://neriva-vpn-production.up.railway.app/" }
      } }),
      signal: AbortSignal.timeout(8000)
    });
    const menuData = await menuResponse.json().catch(() => null);
    if (!menuResponse.ok || !menuData?.ok) {
      console.warn("Telegram menu button setup rejected:", { httpStatus: menuResponse.status, errorCode: menuData?.error_code || null });
      return;
    }
    console.log("Telegram Mini App menu button configured for NerivaVPN_bot");
  } catch (error) {
    console.warn("Telegram bot setup network failure:", error?.name || "unknown");
  }
}

app.get("/privacy", (_req, res) => res.sendFile(path.join(__dirname, "public", "privacy.html")));
app.get("/faq", (_req, res) => res.sendFile(path.join(__dirname, "public", "faq.html")));
app.get("/api/health", (_req, res) => res.json({ ok: true, app: "NERIVA VPN" }));
app.get("/api/servers", (_req, res) => res.json({ servers }));

app.post("/api/session", (req, res) => {
  if (!getTelegramBotToken()) return res.status(503).json({ authenticated: false, error: "Авторизация Telegram пока не настроена." });
  const validation = validateTelegramInitData(req.body?.initData, getTelegramBotToken());
  if (!validation.user) {
    console.warn("Telegram session rejected:", validation.reason);
    return res.status(401).json({ authenticated: false, error: "Не удалось подтвердить профиль Telegram.", reason: validation.reason });
  }
  const user = validation.user;
  return res.json({ authenticated: true, user: { id: user.id, first_name: user.first_name } });
});

app.get("/api/account", requireTelegramAuth, requireDatabase, async (req, res) => {
  try {
    await pool.query("INSERT INTO neriva_accounts (telegram_id, first_name, username, account_code, referral_code) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (telegram_id) DO UPDATE SET first_name = EXCLUDED.first_name, username = EXCLUDED.username, account_code = COALESCE(neriva_accounts.account_code, EXCLUDED.account_code), referral_code = COALESCE(neriva_accounts.referral_code, EXCLUDED.referral_code)",
      [String(req.telegramUser.id), req.telegramUser.first_name, req.telegramUser.username, "NVR-" + crypto.randomBytes(4).toString("hex").toUpperCase(), crypto.randomBytes(5).toString("hex").toUpperCase()]);
    const result = await pool.query("SELECT telegram_id, first_name, username, account_code, referral_code, created_at, trial_granted_at, access_until FROM neriva_accounts WHERE telegram_id = $1", [String(req.telegramUser.id)]);
    const row = result.rows[0];
    const referralUrl = "https://t.me/NerivaVPN_bot?start=ref_" + row.referral_code;
    res.json({ account: { id: row.account_code, telegramId: String(row.telegram_id), firstName: row.first_name, username: row.username, createdAt: row.created_at }, subscription: { active: !!row.access_until && new Date(row.access_until) > new Date(), accessUntil: row.access_until, trialAlreadyGranted: !!row.trial_granted_at }, referral: { code: row.referral_code, url: referralUrl, trackingEnabled: false }, channel: { configured: true, url: process.env.REQUIRED_CHANNEL_URL || "https://t.me/NerivaVPN" } });
  } catch (error) {
    console.error("account endpoint failed:", error.message);
    res.status(503).json({ error: "Не удалось загрузить аккаунт. Попробуй позже." });
  }
});

app.post("/api/claim-subscription", requireTelegramAuth, requireDatabase, async (req, res) => {
  const channelId = process.env.REQUIRED_CHANNEL_ID || "@NerivaVPN";
  const channelUrl = process.env.REQUIRED_CHANNEL_URL || "https://t.me/NerivaVPN";
  let tgData;
  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${getTelegramBotToken()}/getChatMember`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: channelId, user_id: req.telegramUser.id }),
      signal: AbortSignal.timeout(8000)
    });
    tgData = await tgResponse.json().catch(() => null);
    if (!tgResponse.ok || !tgData?.ok) {
      console.warn("Telegram membership check rejected:", tgData?.error_code || tgResponse.status);
      return res.status(502).json({ error: "Telegram не смог проверить подписку. Попробуй ещё раз позже." });
    }
  } catch (telegramError) {
    console.warn("Telegram membership check failed:", telegramError?.name || "unknown");
    return res.status(502).json({ error: "Сервис Telegram временно недоступен. Попробуй ещё раз позже." });
  }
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
    let notificationSent = false;
    try {
      const notifyResponse = await fetch("https://api.telegram.org/bot" + getTelegramBotToken() + "/sendMessage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: req.telegramUser.id,
          text: "🔥 Поздравляем! Тебе активирована бесплатная подписка NERIVA на 30 дней.\n\nДоступ действует до: " + new Date(result.rows[0].access_until).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }) + "\n\nСпасибо, что подписался на @NerivaVPN!"
        }),
        signal: AbortSignal.timeout(8000)
      });
      const notifyData = await notifyResponse.json().catch(() => null);
      notificationSent = !!(notifyResponse.ok && notifyData?.ok);
      if (!notificationSent) console.warn("Trial notification was not delivered:", notifyData?.error_code || notifyResponse.status);
    } catch (notifyError) {
      console.warn("Trial notification failed:", notifyError?.name || "unknown");
    }
    return res.json({ granted: true, days: 30, accessUntil: result.rows[0].access_until, notificationSent });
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
ensureSchema().then(async () => {
  await configureTelegramMenuButton();
  app.listen(PORT, "0.0.0.0", () => console.log(`NERIVA VPN listening on ${PORT}`));
}).catch(error => {
  console.error("Database initialization failed:", error.message);
  process.exit(1);
});
