const crypto = require("crypto");
const { getDevice, jidNormalizedUser } = require("@whiskeysockets/baileys");
const config = require("../config");
const { fetchBuffer, fetchJson, fetchText, isUrl, sysinfo, formatBytes, runtime, numOf } = require("../lib/utils");
const { downloadMedia, webpToPng, sharp } = require("../lib/media");
const { mediaKey } = require("../lib/message");
const fonts = require("../lib/fonts");

const inputText = (ctx) => ctx.text || ctx.quoted?.text || "";

async function revealViewOnce(ctx, toJid) {
  if (!ctx.quoted) return ctx.reply(`👁️ Reply to a view-once message with *${ctx.prefix}${ctx.command}*`);
  const qm = ctx.quoted.message;
  const k = mediaKey(qm);
  if (!k) return ctx.reply("❌ That message has no media.");
  const buffer = await downloadMedia(qm);
  const cap = `👁️ *VIEW ONCE REVEALED*${qm[k].caption ? `\n📝 ${qm[k].caption}` : ""}`;
  const opts = { jid: toJid, noQuote: toJid !== ctx.from };
  if (k === "imageMessage") await ctx.send({ image: buffer, caption: cap }, opts);
  else if (k === "videoMessage") await ctx.send({ video: buffer, caption: cap }, opts);
  else if (k === "audioMessage") await ctx.sock.sendMessage(toJid, { audio: buffer, mimetype: "audio/mp4", ptt: !!qm[k].ptt });
  else await ctx.send({ document: buffer, mimetype: qm[k].mimetype, fileName: qm[k].fileName || "file" }, opts);
  if (toJid !== ctx.from) await ctx.react("✅");
}

async function tts(text, lang) {
  const parts = text.match(/.{1,180}(\s|$)/g) || [text];
  const bufs = [];
  for (const p of parts.slice(0, 15)) {
    const { buffer } = await fetchBuffer(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(p.trim())}`);
    bufs.push(buffer);
  }
  return Buffer.concat(bufs);
}

module.exports = {
  category: "Tools",
  commands: [
    {
      name: "reverse",
      execute: (ctx) => {
        const t = inputText(ctx);
        return t ? ctx.reply(Array.from(t).reverse().join("")) : ctx.reply(`🔁 *Usage:* ${ctx.prefix}reverse <text>`);
      },
    },
    {
      name: "say",
      aliases: ["echo"],
      execute: (ctx) => (ctx.text ? ctx.reply(ctx.text) : ctx.reply(`💬 *Usage:* ${ctx.prefix}say <text>`)),
    },
    {
      name: "readmore",
      aliases: ["spoiler"],
      execute: (ctx) => {
        const [a, b] = ctx.text.split("|");
        if (!a) return ctx.reply(`📖 *Usage:* ${ctx.prefix}readmore visible text | hidden text`);
        return ctx.reply(`${a.trim()}${"\u200e".repeat(4001)}${(b || "").trim()}`);
      },
    },
    {
      name: "base64",
      aliases: ["encode", "b64"],
      execute: (ctx) => {
        const t = inputText(ctx);
        return t ? ctx.reply(Buffer.from(t).toString("base64")) : ctx.reply(`🔐 *Usage:* ${ctx.prefix}base64 <text>`);
      },
    },
    {
      name: "decode",
      aliases: ["unbase64"],
      execute: (ctx) => {
        const t = inputText(ctx).trim();
        if (!t) return ctx.reply(`🔓 *Usage:* ${ctx.prefix}decode <base64>`);
        if (!/^[A-Za-z0-9+/=\s_-]+$/.test(t)) return ctx.reply("❌ That is not valid Base64.");
        return ctx.reply(Buffer.from(t, "base64").toString("utf8"));
      },
    },
    {
      name: "json",
      aliases: ["rawmsg", "msgjson"],
      execute: (ctx) => {
        const obj = ctx.quoted ? ctx.quoted.raw : ctx.m.message;
        return ctx.reply("```" + JSON.stringify(obj, null, 2).slice(0, 6000) + "```");
      },
    },
    {
      name: "system",
      aliases: ["sysinfo", "server"],
      execute: (ctx) => {
        const s = sysinfo();
        return ctx.reply(`🖥️ *SYSTEM INFO*\n\n• *Platform:* ${s.platform}\n• *CPU:* ${s.cpuModel}\n• *Cores:* ${s.cpus}\n• *Load:* ${s.load}\n• *RAM used:* ${formatBytes(s.rss)}\n• *RAM total:* ${formatBytes(s.totalMem)}\n• *RAM free:* ${formatBytes(s.freeMem)}\n• *Disk:* ${formatBytes(s.diskUsed)} / ${formatBytes(s.diskTotal)}\n• *Node:* ${s.node}\n• *Uptime:* ${runtime(process.uptime())}`);
      },
    },
    {
      name: "device",
      aliases: ["getdevice"],
      execute: (ctx) => {
        if (!ctx.quoted?.key?.id) return ctx.reply(`📱 Reply to a message with *${ctx.prefix}device*`);
        return ctx.reply(`📱 *Device:* ${getDevice(ctx.quoted.key.id)}\n👤 @${numOf(ctx.quoted.sender)}`, { mentions: [ctx.quoted.sender] });
      },
    },
    {
      name: "tts",
      aliases: ["speak"],
      execute: async (ctx) => {
        let [lang, ...rest] = ctx.args;
        let text = rest.join(" ");
        if (!lang || lang.length > 5 || !/^[a-z-]+$/i.test(lang)) {
          text = ctx.text;
          lang = "en";
        }
        text = text || ctx.quoted?.text;
        if (!text) return ctx.reply(`🔊 *Usage:* ${ctx.prefix}tts <lang> <text>\nExample: ${ctx.prefix}tts sw Habari yako`);
        const audio = await tts(text, lang);
        await ctx.sock.sendMessage(ctx.from, { audio, mimetype: "audio/mpeg" }, { quoted: ctx.m });
      },
    },
    {
      name: "ss",
      aliases: ["screenshot", "ssweb"],
      execute: async (ctx) => {
        let url = ctx.text.trim();
        if (!url) return ctx.reply(`📸 *Usage:* ${ctx.prefix}ss <website link>`);
        if (!/^https?:\/\//.test(url)) url = `https://${url}`;
        const { buffer } = await fetchBuffer(`https://image.thum.io/get/width/1280/crop/900/noanimate/${url}`, { timeout: 90000 });
        await ctx.send({ image: buffer, caption: `📸 ${url}` });
      },
    },
    { name: "vv", aliases: ["viewonce", "readviewonce", "rvo"], execute: (ctx) => revealViewOnce(ctx, ctx.from) },
    { name: "vv2", aliases: ["viewonce2"], execute: (ctx) => revealViewOnce(ctx, ctx.botJid) },
    {
      name: "getpp",
      aliases: ["pp", "profilepic"],
      execute: async (ctx) => {
        const j = ctx.target() || ctx.sender;
        let url;
        try {
          url = await ctx.sock.profilePictureUrl(j, "image");
        } catch {
          return ctx.reply("❌ No profile picture or it is private.");
        }
        await ctx.send({ image: { url }, caption: `🖼️ Profile picture of @${numOf(j)}`, mentions: [j] });
      },
    },
    {
      name: "getbio",
      aliases: ["bio", "about"],
      execute: async (ctx) => {
        const j = ctx.target() || ctx.sender;
        const r = await ctx.sock.fetchStatus(j).catch(() => null);
        const st = Array.isArray(r) ? r[0]?.status : r;
        if (!st?.status) return ctx.reply("❌ No bio found or it is private.");
        await ctx.reply(`📝 *Bio of @${numOf(j)}:*\n\n${st.status}\n\n🕒 ${st.setAt ? new Date(st.setAt).toLocaleString("en-GB", { timeZone: config.TIMEZONE }) : ""}`, { mentions: [j] });
      },
    },
    {
      name: "whoami",
      aliases: ["jid", "id", "chatid"],
      execute: (ctx) => ctx.reply(`🆔 *Chat:* ${ctx.from}\n👤 *You:* ${ctx.sender}\n🤖 *Bot:* ${ctx.botJid}${ctx.quoted ? `\n💬 *Quoted:* ${ctx.quoted.sender}` : ""}`),
    },
    {
      name: "qr",
      aliases: ["qrcode", "toqr"],
      execute: async (ctx) => {
        const t = inputText(ctx);
        if (!t) return ctx.reply(`🔳 *Usage:* ${ctx.prefix}qr <text or link>`);
        const buf = await require("qrcode").toBuffer(t, { width: 600, margin: 2 });
        await ctx.send({ image: buf, caption: `🔳 QR code for:\n${t.slice(0, 200)}` });
      },
    },
    {
      name: "readqr",
      aliases: ["scanqr"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["image", "sticker"]);
        if (!m) return ctx.reply(`🔳 Reply to a QR image with *${ctx.prefix}readqr*`);
        const buf = m.type === "sticker" ? await webpToPng(m.buffer) : m.buffer;
        const { data, info } = await sharp()(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const code = require("jsqr")(new Uint8ClampedArray(data), info.width, info.height);
        await ctx.reply(code ? `🔳 *QR CONTENT:*\n\n${code.data}` : "❌ No QR code found in the image.");
      },
    },
    {
      name: "shorturl",
      aliases: ["short", "tinyurl"],
      execute: async (ctx) => {
        if (!isUrl(ctx.text)) return ctx.reply(`🔗 *Usage:* ${ctx.prefix}shorturl <link>`);
        const short = await fetchText(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(ctx.text.trim())}`);
        await ctx.reply(`🔗 *Short link:* ${short.trim()}`);
      },
    },
    {
      name: "password",
      aliases: ["genpass", "pass"],
      execute: (ctx) => {
        const len = Math.min(Math.max(parseInt(ctx.args[0]) || 16, 6), 128);
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+";
        const pass = Array.from(crypto.randomBytes(len), (b) => chars[b % chars.length]).join("");
        return ctx.reply(`🔑 *Password (${len}):*\n\n${pass}`);
      },
    },
    {
      name: "fancy",
      aliases: ["styles", "fancytext"],
      execute: (ctx) => {
        const t = inputText(ctx);
        if (!t) return ctx.reply(`✨ *Usage:* ${ctx.prefix}fancy <text>`);
        const lines = fonts.names.map((n, i) => `*${i + 1}. ${n}:* ${fonts.style(t, n)}`);
        lines.push(`*${lines.length + 1}. upside:* ${fonts.upside(t)}`);
        return ctx.reply(`✨ *FANCY TEXT*\n\n${lines.join("\n")}`);
      },
    },
    {
      name: "font",
      aliases: ["fonts"],
      execute: (ctx) => ctx.reply(`🔤 *AVAILABLE FONTS*\n\n${fonts.names.map((n) => `${ctx.prefix}${n} <text>`).join("\n")}\n${ctx.prefix}upside <text>\n\nOr use ${ctx.prefix}fancy <text> to see all.`),
    },
    {
      name: "caption",
      aliases: ["setcaption"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["image", "video"]);
        if (!m) return ctx.reply(`📝 Reply to an image or video with *${ctx.prefix}caption <text>*`);
        await ctx.send(m.type === "image" ? { image: m.buffer, caption: ctx.text } : { video: m.buffer, caption: ctx.text });
      },
    },
    {
      name: "react",
      execute: async (ctx) => {
        if (!ctx.quoted || !ctx.text) return ctx.reply(`😀 Reply to a message with *${ctx.prefix}react <emoji>*`);
        await ctx.sock.sendMessage(ctx.from, { react: { text: Array.from(ctx.text)[0], key: ctx.quoted.key } });
      },
    },
    {
      name: "forward",
      aliases: ["fwd", "quoted"],
      execute: async (ctx) => {
        if (!ctx.quoted) return ctx.reply(`↪️ Reply to a message with *${ctx.prefix}forward*`);
        await ctx.sock.sendMessage(ctx.from, { forward: { key: ctx.quoted.key, message: ctx.quoted.raw } });
      },
    },
    {
      name: "whois",
      aliases: ["domain"],
      execute: async (ctx) => {
        const d = ctx.text.replace(/^https?:\/\//, "").split("/")[0].trim();
        if (!d) return ctx.reply(`🌐 *Usage:* ${ctx.prefix}whois example.com`);
        const j = await fetchJson(`https://rdap.org/domain/${encodeURIComponent(d)}`);
        const ev = (a) => j.events?.find((e) => e.eventAction === a)?.eventDate?.slice(0, 10) || "-";
        const reg = j.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1]?.find((v) => v[0] === "fn")?.[3] || "-";
        await ctx.reply(`🌐 *WHOIS: ${d}*\n\n• *Registrar:* ${reg}\n• *Created:* ${ev("registration")}\n• *Expires:* ${ev("expiration")}\n• *Updated:* ${ev("last changed")}\n• *Status:* ${(j.status || []).join(", ")}\n• *Nameservers:* ${(j.nameservers || []).map((n) => n.ldhName).join(", ")}`);
      },
    },
    {
      name: "tourl",
      aliases: ["upload", "imgurl"],
      execute: async (ctx) => {
        const m = await ctx.getMedia();
        if (!m) return ctx.reply(`☁️ Reply to media with *${ctx.prefix}tourl*`);
        const form = new FormData();
        form.append("reqtype", "fileupload");
        form.append("fileToUpload", new Blob([m.buffer]), `file.${(m.mime.split("/")[1] || "bin").split(";")[0]}`);
        const r = await fetch("https://catbox.moe/user/api.php", { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
        const url = (await r.text()).trim();
        if (!r.ok || !isUrl(url)) throw new Error("Upload failed");
        await ctx.reply(`☁️ *Uploaded:* ${url}\n📦 ${formatBytes(m.buffer.length)}`);
      },
    },
    {
      name: "hash",
      execute: (ctx) => {
        const t = inputText(ctx);
        if (!t) return ctx.reply(`#️⃣ *Usage:* ${ctx.prefix}hash <text>`);
        const h = (a) => crypto.createHash(a).update(t).digest("hex");
        return ctx.reply(`#️⃣ *HASHES*\n\n*MD5:* ${h("md5")}\n*SHA1:* ${h("sha1")}\n*SHA256:* ${h("sha256")}`);
      },
    },
    {
      name: "mention",
      aliases: ["tag"],
      execute: (ctx) => {
        const j = ctx.target();
        if (!j) return ctx.reply(`🏷️ *Usage:* ${ctx.prefix}mention @user <text>`);
        return ctx.reply(`@${numOf(j)} ${ctx.text.replace(/@\d+/g, "").trim()}`, { mentions: [jidNormalizedUser(j)] });
      },
    },
  ],
};
