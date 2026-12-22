const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));
const servers = [
  { id: "de", name: "Германия", city: "Франкфурт", flag: "🇩🇪", type: "standard", status: "setup_required" },
  { id: "nl", name: "Нидерланды", city: "Амстердам", flag: "🇳🇱", type: "standard", status: "setup_required" },
  { id: "pl", name: "Польша", city: "Варшава", flag: "🇵🇱", type: "standard", status: "setup_required" },
  { id: "fi", name: "Финляндия", city: "Хельсинки", flag: "🇫🇮", type: "standard", status: "setup_required" },
  { id: "game", name: "Игровой сервер", city: "Германия", flag: "🎮", type: "gaming", status: "setup_required" }
];
app.get("/api/health", (_req, res) => res.json({ ok: true, app: "NERIVA VPN" }));
app.get("/api/servers", (_req, res) => res.json({ servers }));
app.post("/api/connect", (req, res) => {
  const server = servers.find(item => item.id === req.body?.serverId);
  if (!server) return res.status(400).json({ error: "Неизвестный сервер" });
  if (!process.env.VPN_CONFIG_BASE_URL) return res.status(503).json({ error: "Сервер ещё настраивается. Конфигурация подключения пока не добавлена." });
  return res.status(503).json({ error: "Провайдер VPN ещё не подключён." });
});
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`NERIVA VPN listening on ${PORT}`));
