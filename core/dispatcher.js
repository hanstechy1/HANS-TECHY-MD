const { jidNormalizedUser, getContentType } = require("@whiskeysockets/baileys");
const config = require("../config");
const registry = require("./registry");
const db = require("./database");
const store = require("./messageStore");
const groupCache = require("./groupCache");
const moderation = require("./moderation");
const logs = require("./logs");
const Queue = require("./queue");
const { footer, pick, numOf, runtime } = require("../lib/utils");
const { unwrapMessage, isViewOnceRaw, bodyOf, contextOf, mediaKey } = require("../lib/message");
const { downloadMedia } = require("../lib/media");

const queue = new Queue(config.MAX_CONCURRENCY);
const seen = new Set();
const cooldown = new Map();
const REACTS = ["❤️", "🔥", "😂", "👍", "😍", "🥰", "😎", "🤩", "💯", "✨", "🙌", "😊"];

const remember = (set, v, max = 5000) => {
  set.add(v);
  if (set.size > max) set.delete(set.values().next().value);
};

setInterval(() => {
  const now = Date.now();
  for (const [k, t] of cooldown) if (now - t > 60000) cooldown.delete(k);
}, 60000).unref();

async function onStatus(sock, m, s, botJid) {
  if (m.key.fromMe || m.message?.protocolMessage) return;
  if (s.autoviewstatus || s.autolikestatus) await sock.readMessages([m.key]).catch(() => {});
  if (s.autolikestatus && m.key.participant) {
    await sock
      .sendMessage("status@broadcast", { react: { text: s.statusemoji || "💚", key: m.key } }, { statusJidList: [jidNormalizedUser(m.key.participant), botJid] })
      .catch(() => {});
  }
}

async function onRevoke(sock, id, msg, botJid) {
  const key = msg.protocolMessage?.key;
  const orig = key && store.get(id, key.id);
  if (!orig || orig.key.fromMe) return;
  const where = orig.key.remoteJid;
  const who = jidNormalizedUser(orig.key.participant || where);
  const chat = where.endsWith("@g.us") ? groupCache.peek(where, id)?.subject || "Group" : "Private chat";
  const head = `🗑️ *ANTI-DELETE*\n👤 *From:* @${numOf(who)}\n💬 *Chat:* ${chat}\n🕒 *Time:* ${new Date().toLocaleString("en-GB", { timeZone: config.TIMEZONE })}`;
  await sock.sendMessage(botJid, { text: footer(head), mentions: [who] });
  await sock.sendMessage(botJid, { forward: orig }).catch(async () => {
    const t = bodyOf(unwrapMessage(orig.message));
    if (t) await sock.sendMessage(botJid, { text: t });
  });
}

async function onViewOnce(sock, msg, botJid, senderNum) {
  const k = mediaKey(msg);
  if (!k) return;
  const buffer = await downloadMedia(msg);
  const cap = footer(`👁️ *ANTI-VIEWONCE*\n👤 *From:* +${senderNum}${msg[k].caption ? `\n📝 ${msg[k].caption}` : ""}`);
  if (k === "imageMessage") await sock.sendMessage(botJid, { image: buffer, caption: cap });
  else if (k === "videoMessage") await sock.sendMessage(botJid, { video: buffer, caption: cap });
  else if (k === "audioMessage") await sock.sendMessage(botJid, { audio: buffer, mimetype: "audio/mp4", ptt: !!msg[k].ptt });
}

const isBug = (body, msg) => body.length > 30000 || (body.match(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g) || []).length > 2000 || JSON.stringify(msg).length > 200000;

async function handle(sock, m, sessionId, type) {
  try {
    if (!m?.message || !m.key?.remoteJid) return;
    if (m.key.fromMe && sock.__sent?.has(m.key.id)) return;
    if (type !== "notify" && !m.key.fromMe) return;
    const uniq = `${sessionId}:${m.key.id}`;
    if (seen.has(uniq)) return;
    remember(seen, uniq);
    const ts = Number(m.messageTimestamp || 0) * 1000;
    if (ts && Date.now() - ts > 180000) return;

    const from = m.key.remoteJid;
    const s = db.get(sessionId);
    const botJid = jidNormalizedUser(sock.user?.id || "");
    const botLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : "";

    if (from === "status@broadcast") return onStatus(sock, m, s, botJid);

    const raw = m.message;
    const viewOnce = isViewOnceRaw(raw);
    const msg = unwrapMessage(raw);
    const mtype = getContentType(msg);
    if (!mtype) return;
    const isGroup = from.endsWith("@g.us");

    if (mtype === "protocolMessage") {
      if (msg.protocolMessage?.type === 0 && s.antidelete && !m.key.fromMe) await onRevoke(sock, sessionId, msg, botJid).catch(() => {});
      return;
    }
    if (mtype === "reactionMessage" || mtype === "pollUpdateMessage") return;

    store.save(sessionId, m);
    s.stats.messages++;

    const senderRaw = m.key.fromMe ? botJid : jidNormalizedUser(isGroup ? m.key.participant || "" : from);
    const alt = m.key.participantPn || m.key.senderPn || m.key.participantAlt || m.key.remoteJidAlt || "";
    const sender = senderRaw.endsWith("@lid") && alt ? jidNormalizedUser(alt) : senderRaw;
    const senderNum = numOf(sender);
    const botNum = numOf(botJid);
    const isOwner = !!(m.key.fromMe || senderNum === botNum || (botLid && senderRaw === botLid) || s.sudo.includes(senderNum) || (config.OWNER_NUMBER && senderNum === config.OWNER_NUMBER));
    const pushName = m.pushName || (m.key.fromMe ? sock.user?.name : "") || "User";

    if (!isGroup && !m.key.fromMe && !s.contacts.includes(sender) && sender.endsWith("@s.whatsapp.net")) {
      s.contacts.push(sender);
      if (s.contacts.length > 3000) s.contacts.shift();
      db.save(sessionId, 15000);
    }

    const body = bodyOf(msg).trim();

    if (!m.key.fromMe) {
      if (s.antibug && isBug(body, msg)) {
        if (!isGroup) await sock.updateBlockStatus(from, "block").catch(() => {});
        logs.add(sessionId, `Blocked bug message from ${senderNum}`);
        return;
      }
      if (s.autoread) sock.readMessages([m.key]).catch(() => {});
      if (s.autotyping) sock.sendPresenceUpdate("composing", from).catch(() => {});
      else if (s.autorecording) sock.sendPresenceUpdate("recording", from).catch(() => {});
      if (s.autoreact) sock.sendMessage(from, { react: { text: pick(REACTS), key: m.key } }).catch(() => {});
      if (viewOnce && s.antiviewonce) onViewOnce(sock, msg, botJid, senderNum).catch(() => {});
    }

    const cInfo = contextOf(msg);
    const mentioned = (cInfo.mentionedJid || []).map((j) => jidNormalizedUser(j));
    let quoted = null;
    if (cInfo.quotedMessage) {
      const qm = unwrapMessage(cInfo.quotedMessage);
      const qSender = jidNormalizedUser(cInfo.participant || (cInfo.remoteJid && !cInfo.remoteJid.endsWith("@g.us") ? cInfo.remoteJid : from));
      const qFromMe = qSender === botJid || (!!botLid && qSender === botLid);
      quoted = {
        message: qm,
        raw: cInfo.quotedMessage,
        type: getContentType(qm),
        text: bodyOf(qm),
        sender: qSender,
        viewOnce: isViewOnceRaw(cInfo.quotedMessage),
        key: { remoteJid: from, id: cInfo.stanzaId, fromMe: qFromMe, participant: isGroup ? cInfo.participant : undefined },
      };
    }

    let meta = null;
    let isAdmin = false;
    let isBotAdmin = false;
    let gs = null;
    if (isGroup) {
      gs = db.group(sessionId, from);
      meta = await groupCache.get(sock, from).catch(() => null);
      if (meta) {
        const admins = new Set();
        for (const p of meta.participants || []) if (p.admin) for (const j of [p.id, p.jid, p.lid, p.phoneNumber]) if (j) admins.add(jidNormalizedUser(j));
        isAdmin = admins.has(sender) || admins.has(senderRaw);
        isBotAdmin = admins.has(botJid) || (!!botLid && admins.has(botLid));
      }
      if (!m.key.fromMe) {
        const blocked = await moderation.check({ sock, m, msg, mtype, body, from, sender, senderRaw, isAdmin: isAdmin || isOwner, isBotAdmin, gs, sessionId, mentioned });
        if (blocked) return;
      }
    }

    const afkKey = isGroup ? m.key.participant || sender : sender;
    if (s.afk[afkKey] && !body.toLowerCase().includes("afk")) {
      const a = s.afk[afkKey];
      delete s.afk[afkKey];
      db.save(sessionId);
      await sock.sendMessage(from, { text: footer(`👋 Welcome back @${numOf(afkKey)}! You were AFK for ${runtime((Date.now() - a.since) / 1000)}.`), mentions: [afkKey] }, { quoted: m });
    }
    const pinged = [...mentioned, quoted?.sender].filter(Boolean);
    for (const j of pinged) {
      const a = s.afk[j];
      if (a && j !== afkKey) {
        await sock.sendMessage(from, { text: footer(`💤 @${numOf(j)} is AFK${a.reason ? `: ${a.reason}` : ""}\n⏱️ Since ${runtime((Date.now() - a.since) / 1000)} ago`), mentions: [j] }, { quoted: m });
        break;
      }
    }

    const prefix = s.prefix || config.PREFIX;
    if (!body) return;

    const send = (content, opts = {}) => {
      const c = { ...content };
      if (!opts.raw) {
        if (typeof c.text === "string") c.text = footer(c.text);
        else if (typeof c.caption === "string") c.caption = footer(c.caption);
        else if ((c.image || c.video) && c.caption === undefined) c.caption = footer("");
      }
      return sock.sendMessage(opts.jid || from, c, { quoted: opts.noQuote ? undefined : m, ...(opts.options || {}) });
    };
    const reply = (text, extra = {}) => send({ text: String(text), ...extra });

    if (!body.startsWith(prefix)) {
      if (m.key.fromMe) return;
      const low = body.toLowerCase();
      if (isGroup && gs.filters[low]) return reply(gs.filters[low]);
      if (s.autoreply && !isGroup) {
        const k = Object.keys(s.replies).find((t) => low === t || low.includes(t));
        if (k) return reply(s.replies[k]);
      }
      return;
    }

    const [head, ...args] = body.slice(prefix.length).trim().split(/\s+/);
    const command = (head || "").toLowerCase();
    if (!command) return;
    const cmd = registry.get(command);
    if (!cmd) return;

    if (!isOwner) {
      if (s.mode === "private") return;
      if (s.banned.includes(senderNum) || s.banned.includes(sender)) return;
      if (isGroup && gs.banned.includes(m.key.participant)) return;
      if (s.maintenance) return reply("🛠️ The bot is under maintenance. Please try again later.");
      const ck = `${sessionId}|${sender}`;
      if (Date.now() - (cooldown.get(ck) || 0) < config.COOLDOWN_MS) return;
      cooldown.set(ck, Date.now());
    }

    const text = body.slice(prefix.length).trim().slice(head.length).trim();
    const ctx = {
      sock,
      m,
      msg,
      mtype,
      from,
      sender,
      senderRaw,
      senderNum,
      participant: isGroup ? m.key.participant : sender,
      pushName,
      isGroup,
      isOwner,
      isAdmin,
      isBotAdmin,
      meta,
      gs,
      botJid,
      botLid,
      args,
      text,
      command,
      prefix,
      sessionId,
      settings: s,
      quoted,
      mentioned,
      reply,
      send,
      save: (delay) => db.save(sessionId, delay),
      react: (emoji) => sock.sendMessage(from, { react: { text: emoji, key: m.key } }).catch(() => {}),
      target: () => {
        if (mentioned[0]) return mentioned[0];
        if (quoted?.sender) return quoted.sender;
        const n = args.join("").replace(/\D/g, "");
        return n.length >= 7 ? `${n}@s.whatsapp.net` : null;
      },
      getMedia: async (types) => {
        const ok = (mm) => {
          const k = mediaKey(mm);
          return k && (!types || types.includes(k.replace("Message", ""))) ? k : null;
        };
        const source = quoted && ok(quoted.message) ? quoted.message : ok(msg) ? msg : null;
        if (!source) return null;
        const k = mediaKey(source);
        const buffer = await downloadMedia(source);
        return { buffer, type: k.replace("Message", ""), mime: source[k].mimetype || "", node: source[k], animated: !!source[k].isAnimated, seconds: source[k].seconds || 0 };
      },
      refreshMeta: async () => {
        ctx.meta = await groupCache.get(sock, from, true);
        return ctx.meta;
      },
    };

    if (cmd.owner && !isOwner) return reply("👑 This command is for the bot owner only.");
    if (cmd.group && !isGroup) return reply("👥 This command works in groups only.");
    if (cmd.private && isGroup) return reply("💬 This command works in private chat only.");
    if (cmd.admin && !isAdmin && !isOwner) return reply("🛡️ This command is for group admins only.");
    if (cmd.botAdmin && !isBotAdmin) return reply("🤖 Make the bot an admin first to use this command.");

    s.stats.commands++;
    db.save(sessionId, 15000);
    queue.add(async () => {
      try {
        await cmd.execute(ctx);
      } catch (e) {
        logs.add(sessionId, `${prefix}${command}: ${e.message}`);
        await reply(`❌ ${prefix}${command} failed: ${e.message || "Unknown error"}`).catch(() => {});
      }
    });
  } catch (e) {
    logs.add(sessionId, `handler: ${e.message}`);
  }
}

module.exports = { handle, queue };
