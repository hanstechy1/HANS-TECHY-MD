const { jidNormalizedUser } = require("@whiskeysockets/baileys");
const config = require("../config");
const db = require("./database");
const store = require("./messageStore");
const groupCache = require("./groupCache");
const moderation = require("./moderation");
const dispatcher = require("./dispatcher");
const { footer, numOf, runtime, fetchBuffer } = require("../lib/utils");

const callNotice = new Map();
const lastBio = new Map();

function remember(set, v, max = 5000) {
  set.add(v);
  if (set.size > max) set.delete(set.values().next().value);
}

async function autoJoin(sock) {
  const done = [];
  if (config.CHANNEL_JID && typeof sock.newsletterFollow === "function") {
    try {
      await sock.newsletterFollow(config.CHANNEL_JID);
      done.push("channel");
    } catch {}
  }
  const ch = config.CHANNEL_LINK.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
  if (!done.includes("channel") && ch && typeof sock.newsletterMetadata === "function") {
    try {
      const meta = await sock.newsletterMetadata("invite", ch[1]);
      if (meta?.id) {
        await sock.newsletterFollow(meta.id);
        done.push("channel");
      }
    } catch {}
  }
  const links = [config.GROUP_LINK, config.CHANNEL_LINK].filter(Boolean);
  for (const l of links) {
    const g = l.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/i);
    if (g) {
      try {
        await sock.groupAcceptInvite(g[1]);
        done.push("group");
      } catch {}
    }
  }
  return done;
}

async function onOpen(sock, id) {
  const s = db.get(id);
  const me = jidNormalizedUser(sock.user.id);
  sock.sendPresenceUpdate(s.alwaysonline ? "available" : "unavailable").catch(() => {});
  if (!s.joined) {
    const done = await autoJoin(sock);
    s.joined = done.length > 0;
    db.save(id);
  }
  if (!s.welcomed) {
    s.welcomed = true;
    db.save(id);
    const p = s.prefix || config.PREFIX;
    await sock
      .sendMessage(me, {
        text: footer(
          `╭━━━〔 *${config.BOT_NAME}* 〕━━━╮\n┃ ✅ *Connected successfully*\n┃ 📱 *Number:* +${numOf(me)}\n┃ 🔣 *Prefix:* ${p}\n┃ 🌐 *Mode:* ${s.mode}\n╰━━━━━━━━━━━━━━━━━━━━━━╯\n\nType *${p}menu* to see all commands.\nYour session is saved automatically and stays online 24/7.${config.CHANNEL_LINK ? `\n\n📢 *Channel:* ${config.CHANNEL_LINK}` : ""}`
        ),
      })
      .catch(() => {});
  }
}

async function onParticipants(sock, id, u) {
  const gid = u.id;
  groupCache.del(gid, id);
  const s = db.get(id);
  if (!s.groups[gid]) return;
  const gs = db.group(id, gid);
  const jids = (u.participants || []).map((p) => (typeof p === "string" ? p : p.id || p.phoneNumber)).filter(Boolean);
  const botIds = [jidNormalizedUser(sock.user.id), sock.user.lid && jidNormalizedUser(sock.user.lid)].filter(Boolean);
  const meta = await groupCache.get(sock, gid).catch(() => null);
  if (!meta) return;
  const botAdmin = meta.participants.some((p) => p.admin && [p.id, p.jid, p.lid].filter(Boolean).some((j) => botIds.includes(jidNormalizedUser(j))));
  for (const j of jids) {
    if (botIds.includes(jidNormalizedUser(j))) continue;
    const tag = `@${numOf(j)}`;
    if (u.action === "add") {
      if ((gs.blacklist.includes(j) || gs.banned.includes(j)) && botAdmin) {
        await sock.groupParticipantsUpdate(gid, [j], "remove").catch(() => {});
        await sock.sendMessage(gid, { text: footer(`🚫 ${tag} is banned from this group.`), mentions: [j] });
        continue;
      }
      if (gs.welcome) await greet(sock, gid, j, meta, gs.welcomeText || "👋 Welcome @user to *@group*!\n👥 You are member number @count.\n\n📜 Please read the group rules.", "welcome");
    } else if (u.action === "remove") {
      if (gs.goodbye) await greet(sock, gid, j, meta, gs.goodbyeText || "👋 Goodbye @user. We will miss you!", "goodbye");
    } else if (u.action === "promote" || u.action === "demote") {
      moderation.log(gs, `${tag} was ${u.action}d${u.author ? ` by @${numOf(u.author)}` : ""}`);
      db.save(id);
    }
  }
}

async function greet(sock, gid, j, meta, template, kind) {
  const text = template
    .replace(/@user/g, `@${numOf(j)}`)
    .replace(/@group/g, meta.subject || "")
    .replace(/@desc/g, meta.desc || "")
    .replace(/@count/g, String(meta.participants.length));
  let pp = null;
  try {
    pp = await sock.profilePictureUrl(j, "image");
  } catch {}
  const header = kind === "welcome" ? "🎉 *NEW MEMBER*" : "🚪 *MEMBER LEFT*";
  if (pp) await sock.sendMessage(gid, { image: { url: pp }, caption: footer(`${header}\n\n${text}`), mentions: [j] }).catch(() => sock.sendMessage(gid, { text: footer(`${header}\n\n${text}`), mentions: [j] }));
  else await sock.sendMessage(gid, { text: footer(`${header}\n\n${text}`), mentions: [j] });
}

async function onCall(sock, id, calls) {
  const s = db.get(id);
  if (!s.anticall) return;
  for (const c of calls) {
    if (c.status !== "offer") continue;
    await sock.rejectCall(c.id, c.from).catch(() => {});
    const last = callNotice.get(`${id}|${c.from}`) || 0;
    if (Date.now() - last > 60000) {
      callNotice.set(`${id}|${c.from}`, Date.now());
      await sock.sendMessage(c.from, { text: footer(`📵 Calls are not allowed. Your ${c.isVideo ? "video" : "voice"} call was rejected automatically. Please send a message instead.`) }).catch(() => {});
    }
  }
}

function bind(sock, id) {
  sock.__sent = new Set();
  const original = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, opts) => {
    const safeContent = { ...content };
    for (const key of ["image", "video", "audio", "document", "sticker"]) {
      if (safeContent[key]?.url) safeContent[key] = (await fetchBuffer(safeContent[key].url)).buffer;
    }
    const r = await original(jid, safeContent, opts);
    if (r?.key?.id) {
      remember(sock.__sent, r.key.id);
      store.trackSent(id, jid, r.key);
    }
    return r;
  };
  sock.ev.on("messages.upsert", ({ messages, type }) => {
    for (const m of messages) dispatcher.handle(sock, m, id, type);
  });
  sock.ev.on("group-participants.update", (u) => onParticipants(sock, id, u).catch(() => {}));
  sock.ev.on("groups.update", (list) => list.forEach((g) => g.id && groupCache.del(g.id, id)));
  sock.ev.on("call", (calls) => onCall(sock, id, calls).catch(() => {}));
}

function startTicker(getSockets) {
  setInterval(async () => {
    const now = Date.now();
    for (const [id, sock] of getSockets()) {
      if (!sock.user) continue;
      const s = db.get(id);
      let changed = false;
      const due = s.reminders.filter((r) => r.at <= now);
      if (due.length) {
        s.reminders = s.reminders.filter((r) => r.at > now);
        changed = true;
        for (const r of due) {
          await sock.sendMessage(r.jid, { text: footer(`⏰ *REMINDER*\n\n@${numOf(r.user)} ${r.text}`), mentions: [r.user] }).catch(() => {});
        }
      }
      for (const [gid, g] of Object.entries(s.groups)) {
        if (g.closeAt && g.closeAt <= now) {
          g.closeAt = 0;
          changed = true;
          await sock.groupSettingUpdate(gid, "announcement").then(() => sock.sendMessage(gid, { text: footer("🔒 Group closed on schedule. Only admins can send messages.") })).catch(() => {});
        }
        if (g.openAt && g.openAt <= now) {
          g.openAt = 0;
          changed = true;
          await sock.groupSettingUpdate(gid, "not_announcement").then(() => sock.sendMessage(gid, { text: footer("🔓 Group opened on schedule. Everyone can send messages.") })).catch(() => {});
        }
      }
      if (s.alwaysonline) sock.sendPresenceUpdate("available").catch(() => {});
      if (s.autobio && now - (lastBio.get(id) || 0) > 10 * 60000) {
        lastBio.set(id, now);
        const time = new Date().toLocaleTimeString("en-GB", { timeZone: config.TIMEZONE, hour: "2-digit", minute: "2-digit" });
        const bio = (s.bioText || `${config.BOT_NAME} | Online 24/7 | Uptime {uptime} | {time}`).replace(/\{uptime\}/g, runtime(process.uptime())).replace(/\{time\}/g, time);
        sock.updateProfileStatus(bio.slice(0, 139)).catch(() => {});
      }
      if (changed) db.save(id);
    }
  }, 30000).unref();
}

module.exports = { bind, onOpen, autoJoin, startTicker };
