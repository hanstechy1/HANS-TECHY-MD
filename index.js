const express = require("express");
const cors = require("cors");
const path = require("path");
const config = require("./src/config");
const pg = require("./src/core/pg");
const storage = require("./src/core/storage");
const db = require("./src/core/database");
const registry = require("./src/core/registry");
const sessions = require("./src/core/sessionManager");
const events = require("./src/core/events");
const { sysinfo, runtime, formatBytes } = require("./src/lib/utils");

process.on("unhandledRejection", (e) => console.error("[Unhandled]", e?.message || e));
process.on("uncaughtException", (e) => console.error("[Uncaught]", e?.message || e));

const hits = new Map();
function limit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress;
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (arr.length >= 5) return res.status(429).json({ success: false, error: "Too many requests. Wait a minute." });
  arr.push(now);
  hits.set(ip, arr);
  next();
}

function admin(req, res, next) {
  if (!config.ADMIN_KEY || req.headers["x-admin-key"] !== config.ADMIN_KEY) return res.status(401).json({ success: false, error: "Unauthorized" });
  next();
}

async function pair(req, res) {
  try {
    const number = req.body?.number || req.body?.phoneNumber || req.query.number || req.query.phone || "";
    const r = await sessions.requestPairing(number);
    if (r.status === "connected" || r.status === "reconnecting") return res.json({ success: true, status: r.status, message: "This number has a saved session and is connecting or already online." });
    return res.json({ success: true, status: "pairing", code: r.code, message: "Open WhatsApp > Linked devices > Link a device > Link with phone number instead, then enter this code." });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message || "Failed to get pairing code." });
  }
}

async function main() {
  await pg.init().then((ok) => ok && console.log("[DB] connected")).catch((e) => console.error("[DB] disabled:", e.message));
  registry.load();

  const app = express();
  app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.static(path.join(__dirname, "public")));

  app.post("/api/pair", limit, pair);
  app.get("/api/pair", limit, pair);
  app.get("/pair", limit, pair);
  app.get("/code", limit, pair);

  app.get("/api/status", (_req, res) => {
    const si = sysinfo();
    res.json({
      success: true,
      bot: config.BOT_NAME,
      version: config.VERSION,
      online: sessions.count(),
      saved: storage.list().length,
      plugins: registry.size,
      uptime: runtime(process.uptime()),
      ram: `${formatBytes(si.rss)} / ${formatBytes(si.totalMem)}`,
      storage: `${formatBytes(si.diskUsed)} / ${formatBytes(si.diskTotal)}`,
      website: config.WEBSITE_URL,
      channel: config.CHANNEL_LINK,
    });
  });

  app.get("/api/sessions", admin, (_req, res) => res.json({ success: true, online: sessions.count(), saved: storage.list().length, sessions: sessions.list() }));
  app.delete("/api/sessions/:id", admin, async (req, res) => {
    await sessions.logout(storage.safe(req.params.id));
    res.json({ success: true });
  });
  app.post("/api/sessions/:id/restart", admin, async (req, res) => {
    await sessions.restart(storage.safe(req.params.id));
    res.json({ success: true });
  });
  app.post("/api/backup", admin, async (_req, res) => {
    await storage.flushAll();
    res.json({ success: true, saved: storage.list().length });
  });

  app.get("/health", (_req, res) => res.json({ status: "ok", bot: config.BOT_NAME, uptime: process.uptime(), online: sessions.count() }));

  app.listen(config.PORT, () => console.log(`[Server] ${config.BOT_NAME} running on port ${config.PORT}`));

  await sessions.restoreAll();
  storage.startAutoBackup();
  sessions.watchdog();
  events.startTicker(() => sessions.sockets);

  if (config.APP_URL) {
    setInterval(() => fetch(`${config.APP_URL.replace(/\/$/, "")}/health`).catch(() => {}), 4 * 60000).unref();
  }

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    console.log("[Server] saving sessions before exit...");
    await sessions.flush();
    db.flush();
    await storage.flushAll().catch(() => {});
    await pg.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error("[Fatal]", e);
  process.exit(1);
});
