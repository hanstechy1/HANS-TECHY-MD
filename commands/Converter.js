const config = require("../config");
const { fetchBuffer, fetchJson } = require("../lib/utils");
const media = require("../lib/media");

const sharp = () => require("sharp");
const need = (ctx, what) => ctx.reply(`🖼️ Reply to ${what} with *${ctx.prefix}${ctx.command}*`);

async function getImage(ctx) {
  const m = await ctx.getMedia(["image", "sticker"]);
  if (!m) return null;
  return m.type === "sticker" ? media.webpToPng(m.buffer) : m.buffer;
}

function imageTool(name, aliases, fn, usage = "") {
  return {
    name,
    aliases,
    execute: async (ctx) => {
      const buf = await getImage(ctx);
      if (!buf) return need(ctx, `an image${usage ? ` (${usage})` : ""}`);
      const out = await fn(sharp()(buf, { failOn: "none" }), ctx, buf);
      await ctx.send({ image: out, caption: `✅ *${name.toUpperCase()}* done` });
    },
  };
}

async function stickerFrom(ctx, m, pack, author) {
  let webp;
  if (m.type === "image") webp = await media.imageToSticker(m.buffer);
  else if (m.type === "video") {
    if (m.seconds > 10) throw new Error("Video must be 10 seconds or less");
    webp = await media.videoToSticker(m.buffer, m.node.gifPlayback ? "mp4" : "mp4");
  } else if (m.type === "sticker") webp = m.buffer;
  else if (m.type === "document" && /image/.test(m.mime)) webp = await media.imageToSticker(m.buffer);
  else throw new Error("Unsupported media");
  return media.addExif(webp, pack, author);
}

module.exports = {
  category: "Converter",
  commands: [
    {
      name: "sticker",
      aliases: ["s", "stiker", "stick"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["image", "video", "sticker", "document"]);
        if (!m) return need(ctx, "an image or short video");
        const [pack, author] = ctx.text.split("|").map((x) => x?.trim());
        const st = await stickerFrom(ctx, m, pack || ctx.pushName, author || config.BOT_NAME);
        await ctx.sock.sendMessage(ctx.from, { sticker: st }, { quoted: ctx.m });
      },
    },
    {
      name: "take",
      aliases: ["steal", "wm"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["sticker", "image", "video"]);
        if (!m) return need(ctx, "a sticker");
        const [pack, author] = (ctx.text || `${ctx.pushName}|${config.BOT_NAME}`).split("|").map((x) => x?.trim());
        const st = await stickerFrom(ctx, m, pack || ctx.pushName, author || config.BOT_NAME);
        await ctx.sock.sendMessage(ctx.from, { sticker: st }, { quoted: ctx.m });
      },
    },
    {
      name: "toimg",
      aliases: ["toimage", "topng"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["sticker"]);
        if (!m) return need(ctx, "a sticker");
        await ctx.send({ image: await media.webpToPng(m.buffer), caption: "✅ Sticker converted to image" });
      },
    },
    {
      name: "tovideo",
      aliases: ["tomp4", "tovid"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["sticker"]);
        if (!m) return need(ctx, "an animated sticker");
        await ctx.send({ video: await media.webpToMp4(m.buffer), caption: "✅ Sticker converted to video", mimetype: "video/mp4" });
      },
    },
    {
      name: "togif",
      execute: async (ctx) => {
        const m = await ctx.getMedia(["sticker", "video"]);
        if (!m) return need(ctx, "an animated sticker or video");
        const vid = m.type === "sticker" ? await media.webpToMp4(m.buffer) : m.buffer;
        await ctx.send({ video: vid, gifPlayback: true, caption: "✅ GIF", mimetype: "video/mp4" });
      },
    },
    {
      name: "toaudio",
      aliases: ["tomusic"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["video", "audio", "document"]);
        if (!m) return need(ctx, "a video or audio");
        const out = await media.toMp3(m.buffer, media.extOf(m.mime));
        await ctx.sock.sendMessage(ctx.from, { audio: out, mimetype: "audio/mpeg" }, { quoted: ctx.m });
      },
    },
    {
      name: "tomp3",
      execute: async (ctx) => {
        const m = await ctx.getMedia(["video", "audio", "document"]);
        if (!m) return need(ctx, "a video or audio");
        const out = await media.toMp3(m.buffer, media.extOf(m.mime));
        await ctx.send({ document: out, mimetype: "audio/mpeg", fileName: `${config.BOT_NAME.replace(/\s+/g, "_")}_${Date.now()}.mp3` });
      },
    },
    {
      name: "tovn",
      aliases: ["toptt", "voicenote"],
      execute: async (ctx) => {
        const m = await ctx.getMedia(["video", "audio"]);
        if (!m) return need(ctx, "a video or audio");
        const out = await media.toOpus(m.buffer, media.extOf(m.mime));
        await ctx.sock.sendMessage(ctx.from, { audio: out, mimetype: "audio/ogg; codecs=opus", ptt: true }, { quoted: ctx.m });
      },
    },
    {
      name: "emojimix",
      aliases: ["mix"],
      execute: async (ctx) => {
        const emojis = Array.from(ctx.text.replace(/[+\s|]/g, "")).filter((c) => /\p{Extended_Pictographic}/u.test(c));
        if (emojis.length < 2) return ctx.reply(`😀 *Usage:* ${ctx.prefix}emojimix 😀+😂`);
        const q = `${emojis[0]}_${emojis[1]}`;
        let url = null;
        try {
          const j = await fetchJson(`https://tenor.googleapis.com/v2/featured?key=AIzaSyAyimkuYQYF_FXVALexPuGQctUWRURdCYQ&contentfilter=high&media_filter=png_transparent&component=proactive&collection=emoji_kitchen_v5&q=${encodeURIComponent(q)}`);
          url = j.results?.[0]?.url;
        } catch {}
        if (!url) url = `https://emojik.vercel.app/s/${encodeURIComponent(q)}?size=256`;
        const { buffer, type } = await fetchBuffer(url);
        if (!type.startsWith("image/")) throw new Error("These emojis cannot be mixed");
        const st = await media.addExif(await media.imageToSticker(buffer), config.BOT_NAME, ctx.pushName);
        await ctx.sock.sendMessage(ctx.from, { sticker: st }, { quoted: ctx.m });
      },
    },
    imageTool("resize", ["scale"], (img, ctx) => {
      const [w, h] = (ctx.args[0] || "512x512").toLowerCase().split("x").map((n) => Math.min(Math.max(parseInt(n) || 512, 16), 4096));
      return img.resize(w, h || null, { fit: "inside" }).jpeg({ quality: 90 }).toBuffer();
    }, "e.g. 800x600"),
    imageTool("compress", ["shrink"], (img, ctx) => img.jpeg({ quality: Math.min(Math.max(parseInt(ctx.args[0]) || 40, 5), 95), mozjpeg: true }).toBuffer()),
    imageTool("blur", [], (img, ctx) => img.blur(Math.min(Math.max(parseFloat(ctx.args[0]) || 8, 0.3), 100)).jpeg().toBuffer()),
    imageTool("enhance", ["hd", "upscale", "remini"], async (img) => {
      const meta = await img.metadata();
      const w = Math.min((meta.width || 512) * 2, 4096);
      return img.resize(w, null, { kernel: "lanczos3" }).sharpen({ sigma: 1.2 }).normalise().modulate({ saturation: 1.1 }).jpeg({ quality: 95 }).toBuffer();
    }),
    imageTool("crop", ["square"], async (img) => {
      const meta = await img.metadata();
      const s = Math.min(meta.width, meta.height);
      return img.extract({ left: Math.floor((meta.width - s) / 2), top: Math.floor((meta.height - s) / 2), width: s, height: s }).jpeg().toBuffer();
    }),
    imageTool("flip", [], (img) => img.flip().jpeg().toBuffer()),
    imageTool("mirror", ["flop"], (img) => img.flop().jpeg().toBuffer()),
    imageTool("rotate", [], (img, ctx) => img.rotate(parseInt(ctx.args[0]) || 90, { background: "#ffffff" }).jpeg().toBuffer()),
    imageTool("grayscale", ["greyscale", "bw"], (img) => img.grayscale().jpeg().toBuffer()),
    imageTool("invert", ["negate"], (img) => img.negate({ alpha: false }).jpeg().toBuffer()),
    imageTool("sepia", [], (img) => img.recomb([[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]).jpeg().toBuffer()),
    imageTool("circle", ["round"], async (img) => {
      const meta = await img.metadata();
      const s = Math.min(meta.width, meta.height);
      const mask = Buffer.from(`<svg width="${s}" height="${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}" fill="#fff"/></svg>`);
      return img.resize(s, s, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    }),
    {
      name: "removebg",
      aliases: ["rbg", "nobg"],
      execute: async (ctx) => {
        if (!config.REMOVEBG_API_KEY) return ctx.reply("❌ Background removal is not set up on this server yet (REMOVEBG_API_KEY is missing).");
        const buf = await getImage(ctx);
        if (!buf) return need(ctx, "an image");
        const form = new FormData();
        form.append("image_file", new Blob([buf]), "image.png");
        form.append("size", "auto");
        const r = await fetch("https://api.remove.bg/v1.0/removebg", { method: "POST", headers: { "X-Api-Key": config.REMOVEBG_API_KEY }, body: form, signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error(`remove.bg error ${r.status}`);
        const out = Buffer.from(await r.arrayBuffer());
        await ctx.send({ document: out, mimetype: "image/png", fileName: "no-background.png", caption: "✅ Background removed" });
      },
    },
  ],
};
