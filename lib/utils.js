const fs = require("fs");
const os = require("os");
const config = require("../config");
const { safeFetch } = require("./network");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function footer(text = "") {
  const t = String(text).trimEnd();
  const f = `> *${config.FOOTER_TEXT}*\n> 🌐 ${config.WEBSITE_URL}`;
  return t ? `${t}\n\n${f}` : f;
}

async function request(url, opts = {}) {
  const { timeout = 25000, headers = {}, ...rest } = opts;
  const res = await safeFetch(url, { ...rest, headers: { "user-agent": UA, ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Request failed (${res.status})`); }
  return res;
}

const fetchJson = async (url, opts = {}) => (await request(url, { ...opts, headers: { accept: "application/json", ...(opts.headers || {}) } })).json();
const fetchText = async (url, opts = {}) => (await request(url, opts)).text();

async function fetchBuffer(url, opts = {}) {
  const max = (opts.maxMb || config.MAX_DOWNLOAD_MB) * 1024 * 1024;
  const res = await request(url, { timeout: 120000, ...opts });
  const len = Number(res.headers.get("content-length") || 0);
  if (len && len > max) throw new Error(`File too large (${formatBytes(len)})`);
  const chunks = [];
  let size = 0;
  for await (const c of res.body) {
    size += c.length;
    if (size > max) throw new Error(`File too large (> ${formatBytes(max)})`);
    chunks.push(Buffer.from(c));
  }
  return { buffer: Buffer.concat(chunks), type: (res.headers.get("content-type") || "").split(";")[0], headers: res.headers, url: res.url };
}

function formatBytes(b) {
  if (!b) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(b) / Math.log(1024)), u.length - 1);
  return `${(b / 1024 ** i).toFixed(i ? 2 : 0)} ${u[i]}`;
}

function runtime(sec) {
  sec = Math.floor(sec);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${d ? d + "d " : ""}${h}h ${m}m ${s}s`;
}

function sysinfo() {
  const mem = process.memoryUsage();
  let diskTotal = 0;
  let diskUsed = 0;
  try {
    const s = fs.statfsSync(config.ROOT);
    diskTotal = s.blocks * s.bsize;
    diskUsed = (s.blocks - s.bfree) * s.bsize;
  } catch {}
  const cpus = os.cpus();
  return {
    rss: mem.rss,
    heap: mem.heapUsed,
    totalMem: os.totalmem(),
    freeMem: os.freemem(),
    diskTotal,
    diskUsed,
    cpus: cpus.length,
    cpuModel: cpus[0]?.model || "Unknown",
    platform: `${os.platform()} ${os.arch()}`,
    load: os.loadavg().map((n) => n.toFixed(2)).join(" "),
    node: process.version,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const isUrl = (s) => /^https?:\/\/\S+$/i.test(String(s || "").trim());
const toJid = (n) => `${String(n).replace(/\D/g, "")}@s.whatsapp.net`;
const numOf = (jid) => String(jid || "").split("@")[0].split(":")[0];

function parseDuration(s) {
  const m = String(s || "").trim().match(/^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr|d|day)?s?$/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const u = (m[2] || "m").toLowerCase();
  const mult = u.startsWith("s") ? 1000 : u.startsWith("h") ? 3600000 : u.startsWith("d") ? 86400000 : 60000;
  return Math.round(n * mult);
}

function hashPercent(...parts) {
  const s = parts.map((p) => String(p).toLowerCase().trim()).sort().join("|");
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 101;
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
}

function nowTz(date = new Date()) {
  return date.toLocaleString("en-GB", { timeZone: config.TIMEZONE, dateStyle: "full", timeStyle: "medium" });
}

const bar = (p, len = 10) => "█".repeat(Math.round((p / 100) * len)) + "░".repeat(len - Math.round((p / 100) * len));

module.exports = { UA, footer, request, fetchJson, fetchText, fetchBuffer, formatBytes, runtime, sysinfo, sleep, pick, isUrl, toJid, numOf, parseDuration, hashPercent, decodeHtml, nowTz, bar };
