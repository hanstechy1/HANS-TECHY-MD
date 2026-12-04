const fs = require("fs");
const path = require("path");
const config = require("../config");
const pg = require("./pg");

const defaults = () => ({
  mode: config.DEFAULT_MODE,
  prefix: "",
  sudo: [],
  banned: [],
  autoread: false,
  autoreact: false,
  autotyping: false,
  autorecording: false,
  alwaysonline: false,
  autoviewstatus: false,
  autolikestatus: false,
  statusemoji: "💚",
  anticall: false,
  antidelete: false,
  antiviewonce: false,
  antibug: true,
  autobio: false,
  bioText: "",
  autoreply: false,
  replies: {},
  maintenance: false,
  menuImage: "",
  theme: 1,
  welcomed: false,
  joined: false,
  groups: {},
  reminders: [],
  afk: {},
  points: {},
  contacts: [],
  stats: { messages: 0, commands: 0 },
});

const groupDefaults = () => ({
  antilink: "off",
  antibadword: false,
  badwords: [],
  antispam: false,
  antiflood: false,
  antibot: false,
  antitag: false,
  antigroupmention: false,
  welcome: false,
  goodbye: false,
  welcomeText: "",
  goodbyeText: "",
  rules: "",
  filters: {},
  whitelist: [],
  blacklist: [],
  banned: [],
  warns: {},
  warnLimit: 3,
  modlogs: [],
  activity: {},
  closeAt: 0,
  openAt: 0,
});

const cache = new Map();
const timers = new Map();
const file = (id) => path.join(config.DATA_DIR, `${String(id).replace(/[^a-zA-Z0-9_-]/g, "")}.json`);

function merge(base, data) {
  for (const k of Object.keys(data || {})) base[k] = data[k];
  return base;
}

function get(id) {
  if (cache.has(id)) return cache.get(id);
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file(id), "utf8"));
  } catch {}
  const s = merge(defaults(), data);
  s.stats = merge({ messages: 0, commands: 0 }, s.stats);
  cache.set(id, s);
  return s;
}

function group(id, jid) {
  const s = get(id);
  if (!s.groups[jid]) s.groups[jid] = groupDefaults();
  else s.groups[jid] = merge(groupDefaults(), s.groups[jid]);
  return s.groups[jid];
}

function writeNow(id) {
  const s = cache.get(id);
  if (!s) return;
  const json = JSON.stringify(s);
  try {
    fs.mkdirSync(config.DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file(id) + ".tmp", json, { mode: 0o600 });
    fs.renameSync(file(id) + ".tmp", file(id));
  } catch {}
  if (pg.enabled()) pg.saveSettings(id, json).catch(() => {});
}

function save(id, delay = 2000) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      writeNow(id);
    }, delay)
  );
}

async function loadFromDb() {
  if (!pg.enabled()) return 0;
  const rows = await pg.loadSettings();
  for (const r of rows) {
    if (!fs.existsSync(file(r.session_id))) fs.writeFileSync(file(r.session_id), r.data);
  }
  return rows.length;
}

function remove(id) {
  clearTimeout(timers.get(id));
  cache.delete(id);
  fs.rmSync(file(id), { force: true });
}

function flush() {
  for (const id of cache.keys()) { clearTimeout(timers.get(id)); timers.delete(id); writeNow(id); }
}

module.exports = { get, group, save, loadFromDb, remove, flush, defaults, groupDefaults };
