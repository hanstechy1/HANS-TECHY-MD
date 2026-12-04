const db = require("./database");
const { footer } = require("../lib/utils");

const LINK = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/)[^\s]*/i;
const DEFAULT_BAD = ["fuck", "bitch", "bastard", "asshole", "motherfucker", "dick", "pussy", "nigga", "slut", "whore"];
const flood = new Map();
const repeats = new Map();

function log(gs, text) {
  gs.modlogs.push(`[${new Date().toISOString().slice(0, 16).replace("T", " ")}] ${text}`);
  if (gs.modlogs.length > 50) gs.modlogs.shift();
}

async function punish(c, reason, mode) {
  const { sock, m, from, gs, isBotAdmin, sessionId } = c;
  const part = m.key.participant;
  const tag = `@${part.split("@")[0]}`;
  if (isBotAdmin) await sock.sendMessage(from, { delete: m.key }).catch(() => {});
  log(gs, `${reason} by ${tag} -> ${mode}`);
  db.save(sessionId);
  if (mode === "kick" && isBotAdmin) {
    await sock.groupParticipantsUpdate(from, [part], "remove").catch(() => {});
    await sock.sendMessage(from, { text: footer(`🚫 ${tag} was removed: ${reason}.`), mentions: [part] });
    return true;
  }
  if (mode === "warn" || mode === "kick") {
    const n = (gs.warns[part] || 0) + 1;
    gs.warns[part] = n;
    if (n >= gs.warnLimit && isBotAdmin) {
      delete gs.warns[part];
      await sock.groupParticipantsUpdate(from, [part], "remove").catch(() => {});
      await sock.sendMessage(from, { text: footer(`🚫 ${tag} reached ${gs.warnLimit} warnings and was removed.`), mentions: [part] });
      return true;
    }
    await sock.sendMessage(from, { text: footer(`⚠️ ${tag} warning ${n}/${gs.warnLimit}: ${reason}.`), mentions: [part] });
    return true;
  }
  await sock.sendMessage(from, { text: footer(`⚠️ ${tag} ${reason} is not allowed here.`), mentions: [part] });
  return true;
}

const isBotId = (id = "") => (id.startsWith("BAE5") && id.length === 16) || (id.startsWith("3EB0") && id.length === 12);

async function check(c) {
  const { m, gs, isAdmin, body, mtype, mentioned, from, sessionId } = c;
  const part = m.key.participant;
  if (!part) return false;
  gs.activity[part] = (gs.activity[part] || 0) + 1;
  db.save(sessionId, 15000);
  if (isAdmin) return false;
  if (gs.banned.includes(part) || gs.blacklist.includes(part)) return punish(c, "banned user", "kick");
  if (gs.antibot && isBotId(m.key.id)) return punish(c, "bot accounts", "kick");
  if (gs.antigroupmention && mtype === "groupStatusMentionMessage") return punish(c, "group status mentions", "delete");
  if (gs.antilink !== "off" && !gs.whitelist.includes(part) && LINK.test(body)) return punish(c, "sending links", gs.antilink === "on" ? "delete" : gs.antilink);
  if (gs.antibadword) {
    const words = [...DEFAULT_BAD, ...gs.badwords];
    const low = body.toLowerCase();
    if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(low))) return punish(c, "bad words", "warn");
  }
  if (gs.antitag && (mentioned.length >= 5 || (body.match(/@\d{6,}/g) || []).length >= 5)) return punish(c, "mass tagging", "delete");
  const key = `${sessionId}|${from}|${part}`;
  const now = Date.now();
  if (gs.antiflood) {
    const arr = (flood.get(key) || []).filter((t) => now - t < 10000);
    arr.push(now);
    flood.set(key, arr);
    if (arr.length > 8) {
      flood.delete(key);
      return punish(c, "flooding", "kick");
    }
  }
  if (gs.antispam && body) {
    const r = repeats.get(key);
    if (r && r.text === body && now - r.t < 30000) {
      r.n++;
      r.t = now;
      if (r.n >= 3) {
        repeats.delete(key);
        return punish(c, "spamming", "warn");
      }
    } else repeats.set(key, { text: body, n: 1, t: now });
  }
  return false;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of flood) if (!v.some((t) => now - t < 10000)) flood.delete(k);
  for (const [k, v] of repeats) if (now - v.t > 30000) repeats.delete(k);
}, 60000).unref();

module.exports = { check, log, DEFAULT_BAD };
