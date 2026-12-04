require("dotenv").config();
const path = require("path");

const root = path.resolve(__dirname, "..");
const LOCKED_NAME = Buffer.from("SEFOUyBURUNIWSAgTUQ=", "base64").toString("utf8");
const LOCKED_FOOTER = Buffer.from("UG93ZXJlZCBieSBIQU5TIFRFQ0hZ", "base64").toString("utf8");
const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
const dir = (v, d) => path.resolve(root, v || d);
const env = (k, d = "") => (process.env[k] || d).trim();

module.exports = Object.freeze({
  BOT_NAME: LOCKED_NAME,
  FOOTER_TEXT: LOCKED_FOOTER,
  VERSION: "2.0.0",
  ROOT: root,
  PORT: int(process.env.PORT, 3000),
  PREFIX: env("PREFIX", "."),
  DEFAULT_MODE: env("DEFAULT_MODE", "public") === "private" ? "private" : "public",
  TIMEZONE: env("TIMEZONE", "Africa/Dar_es_Salaam"),
  WEBSITE_URL: env("WEBSITE_URL"),
  CHANNEL_LINK: env("CHANNEL_LINK"),
  CHANNEL_JID: env("CHANNEL_JID"),
  GROUP_LINK: env("GROUP_LINK"),
  OWNER_NUMBER: env("OWNER_NUMBER").replace(/\D/g, ""),
  OWNER_NAME: env("OWNER_NAME", "HANS TECHY"),
  ADMIN_KEY: env("ADMIN_KEY"),
  DATABASE_URL: env("DATABASE_URL"),
  APP_URL: env("APP_URL") || env("RENDER_EXTERNAL_URL"),
  SESSIONS_DIR: dir(process.env.SESSIONS_DIR, "sessions"),
  VAULT_DIR: dir(process.env.VAULT_DIR, "session_vault"),
  BACKUP_DIR: dir(process.env.BACKUP_DIR, "backups"),
  DATA_DIR: dir(process.env.DATA_DIR, "data"),
  BACKUP_INTERVAL_MINUTES: Math.max(int(process.env.BACKUP_INTERVAL_MINUTES, 10), 2),
  MAX_SESSIONS: Math.max(1, int(process.env.MAX_SESSIONS, 500)),
  MAX_CONCURRENCY: Math.max(1, int(process.env.MAX_CONCURRENCY, 50)),
  COOLDOWN_MS: int(process.env.COOLDOWN_MS, 1500),
  MAX_DOWNLOAD_MB: int(process.env.MAX_DOWNLOAD_MB, 100),
  AI_API_KEY: env("AI_API_KEY"),
  AI_BASE_URL: env("AI_BASE_URL", "https://api.openai.com/v1"),
  AI_MODEL: env("AI_MODEL", "gpt-4o-mini"),
  REMOVEBG_API_KEY: env("REMOVEBG_API_KEY"),
  YT_COOKIES: env("YT_COOKIES"),
});

