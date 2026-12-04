const fs = require("fs");
const path = require("path");
const config = require("../config");
const pg = require("./pg");

const safe = (id) => { const value = String(id); if (!/^[a-zA-Z0-9_-]{1,64}$/.test(value)) throw new Error("Invalid session ID."); return value; };
const ensure = (d) => {
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
};
[config.SESSIONS_DIR, config.VAULT_DIR, config.BACKUP_DIR, config.DATA_DIR].forEach(ensure);

const synced = new Map();
const timers = new Map();

function validJson(file) {
  try {
    const s = fs.readFileSync(file, "utf8");
    return s.length > 20 && !!JSON.parse(s);
  } catch {
    return false;
  }
}

function linkedIn(dirPath) {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dirPath, "creds.json"), "utf8"));
    return !!c.me;
  } catch {
    return false;
  }
}

const sessionPath = (id) => ensure(path.join(config.SESSIONS_DIR, safe(id)));
const vaultPath = (id) => ensure(path.join(config.VAULT_DIR, safe(id)));
const isLinked = (id) => linkedIn(path.join(config.SESSIONS_DIR, safe(id)));

function list() {
  if (!fs.existsSync(config.SESSIONS_DIR)) return [];
  return fs.readdirSync(config.SESSIONS_DIR).filter((d) => {
    const p = path.join(config.SESSIONS_DIR, d);
    return fs.statSync(p).isDirectory() && linkedIn(p);
  });
}

async function sync(id) {
  const src = path.join(config.SESSIONS_DIR, safe(id));
  if (!validJson(path.join(src, "creds.json"))) return false;
  const prev = synced.get(id) || new Map();
  const now = new Map();
  const changed = [];
  for (const f of fs.readdirSync(src)) {
    const p = path.join(src, f);
    const st = fs.statSync(p);
    if (!st.isFile()) continue;
    now.set(f, st.mtimeMs);
    if (prev.get(f) !== st.mtimeMs) changed.push(f);
  }
  const removed = [...new Set([...prev.keys(), ...fs.readdirSync(vaultPath(id)).filter(f => f !== "_meta.json")])].filter((f) => !now.has(f));
  const vdir = vaultPath(id);
  const payload = [];
  for (const f of changed) {
    try {
      const data = fs.readFileSync(path.join(src, f), "utf8");
      fs.writeFileSync(path.join(vdir, f), data, { mode: 0o600 });
      payload.push([f, data]);
    } catch {}
  }
  for (const f of removed) fs.rmSync(path.join(vdir, f), { force: true });
  fs.writeFileSync(path.join(vdir, "_meta.json"), JSON.stringify({ id, at: new Date().toISOString() }));
  if (pg.enabled()) await pg.saveFiles(id, payload, removed).catch((e) => console.error("[DB] sync", id, e.message));
  synced.set(id, now);
  return true;
}

function scheduleSync(id, delay = 4000) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      sync(id).catch(() => {});
    }, delay)
  );
}

async function restoreFromDb() {
  if (!pg.enabled()) return 0;
  const all = await pg.loadSessions();
  let n = 0;
  for (const [id, files] of all) {
    if (isLinked(id)) continue;
    const dir = sessionPath(id);
    for (const [name, data] of files) fs.writeFileSync(path.join(dir, path.basename(name)), data);
    n++;
  }
  return n;
}

function recoverFromVault() {
  let n = 0;
  if (!fs.existsSync(config.VAULT_DIR)) return 0;
  for (const id of fs.readdirSync(config.VAULT_DIR)) {
    const v = path.join(config.VAULT_DIR, id);
    if (!fs.statSync(v).isDirectory() || !linkedIn(v) || isLinked(id)) continue;
    const dst = sessionPath(id);
    for (const f of fs.readdirSync(v)) {
      if (f === "_meta.json") continue;
      const s = path.join(v, f);
      if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(dst, f));
    }
    n++;
  }
  return n;
}

function snapshot() {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(config.BACKUP_DIR, `snapshot-${stamp}.json`);
    const data = {};
    for (const id of list()) {
      const dir = path.join(config.SESSIONS_DIR, id);
      const files = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
      let settings = null;
      try { settings = fs.readFileSync(path.join(config.DATA_DIR, id + ".json"), "utf8"); } catch {}
      data[id] = { files, settings, at: new Date().toISOString() };
    }
    fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
    const old = fs.readdirSync(config.BACKUP_DIR).filter((f) => f.startsWith("snapshot-")).sort().reverse().slice(10);
    for (const f of old) fs.rmSync(path.join(config.BACKUP_DIR, f), { force: true });
    return file;
  } catch (e) {
    console.error("[Backup] snapshot", e.message);
    return null;
  }
}

async function remove(id) {
  const s = safe(id);
  clearTimeout(timers.get(s));
  synced.delete(s);
  fs.rmSync(path.join(config.SESSIONS_DIR, s), { recursive: true, force: true });
  fs.rmSync(path.join(config.VAULT_DIR, s), { recursive: true, force: true });
  if (pg.enabled()) await pg.deleteSession(s).catch(() => {});
}

function storageSize() {
  let total = 0;
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else total += fs.statSync(p).size;
    }
  };
  walk(config.SESSIONS_DIR);
  return total;
}

function startAutoBackup() {
  setInterval(async () => {
    for (const id of list()) await sync(id).catch(() => {});
    snapshot();
  }, config.BACKUP_INTERVAL_MINUTES * 60000).unref();
}

async function flushAll() {
  for (const id of list()) await sync(id).catch(() => {});
  snapshot();
}

module.exports = { safe, sessionPath, isLinked, list, sync, scheduleSync, restoreFromDb, recoverFromVault, snapshot, remove, storageSize, startAutoBackup, flushAll };
