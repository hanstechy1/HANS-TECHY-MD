const config = require("../config");

let pool = null;

async function init() {
  if (!config.DATABASE_URL) return false;
  const { Pool } = require("pg");
  const local = /localhost|127\.0\.0\.1/.test(config.DATABASE_URL);
  pool = new Pool({
    connectionString: config.DATABASE_URL,
    ssl: local ? false : { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30000,
  });
  pool.on("error", (e) => console.error("[DB]", e.message));
  await pool.query(
    "CREATE TABLE IF NOT EXISTS hans_sessions (session_id TEXT NOT NULL, file_name TEXT NOT NULL, data TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (session_id, file_name))"
  );
  await pool.query(
    "CREATE TABLE IF NOT EXISTS hans_settings (session_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
  );
  return true;
}

const enabled = () => !!pool;

async function saveFiles(id, files, removed) {
  if (!pool) return;
  if (files.length) {
    await pool.query(
      "INSERT INTO hans_sessions (session_id, file_name, data, updated_at) SELECT $1, f, d, NOW() FROM unnest($2::text[], $3::text[]) AS t(f, d) ON CONFLICT (session_id, file_name) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()",
      [id, files.map((f) => f[0]), files.map((f) => f[1])]
    );
  }
  if (removed.length) {
    await pool.query("DELETE FROM hans_sessions WHERE session_id = $1 AND file_name = ANY($2::text[])", [id, removed]);
  }
}

async function loadSessions() {
  if (!pool) return new Map();
  const { rows } = await pool.query("SELECT session_id, file_name, data FROM hans_sessions");
  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.session_id)) out.set(r.session_id, []);
    out.get(r.session_id).push([r.file_name, r.data]);
  }
  return out;
}

async function deleteSession(id) {
  if (!pool) return;
  await pool.query("DELETE FROM hans_sessions WHERE session_id = $1", [id]);
  await pool.query("DELETE FROM hans_settings WHERE session_id = $1", [id]);
}

async function saveSettings(id, data) {
  if (!pool) return;
  await pool.query(
    "INSERT INTO hans_settings (session_id, data, updated_at) VALUES ($1, $2, NOW()) ON CONFLICT (session_id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()",
    [id, data]
  );
}

async function loadSettings() {
  if (!pool) return [];
  const { rows } = await pool.query("SELECT session_id, data FROM hans_settings");
  return rows;
}

async function close() {
  if (pool) await pool.end().catch(() => {});
}

module.exports = { init, enabled, saveFiles, loadSessions, deleteSession, saveSettings, loadSettings, close };
