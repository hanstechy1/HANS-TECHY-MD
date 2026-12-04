const yts = require("yt-search");
const ytdl = require("@distube/ytdl-core");
const config = require("../config");
const { fetchJson, fetchText, fetchBuffer, isUrl, formatBytes } = require("../lib/utils");
const { toMp3 } = require("../lib/media");

const MAX = config.MAX_DOWNLOAD_MB * 1024 * 1024;
let agent;
try {
  agent = config.YT_COOKIES ? ytdl.createAgent(JSON.parse(config.YT_COOKIES)) : undefined;
} catch {}

async function streamToBuffer(stream) {
  const chunks = [];
  let size = 0;
  for await (const c of stream) {
    size += c.length;
    if (size > MAX) {
      stream.destroy();
      throw new Error(`File too large (> ${formatBytes(MAX)})`);
    }
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function findVideo(q) {
  if (ytdl.validateURL(q)) {
    const info = await ytdl.getBasicInfo(q, { agent });
    const d = info.videoDetails;
    return { url: d.video_url, title: d.title, timestamp: new Date(+d.lengthSeconds * 1000).toISOString().slice(11, 19), views: +d.viewCount, author: { name: d.author?.name }, thumbnail: d.thumbnails?.pop()?.url, seconds: +d.lengthSeconds };
  }
  const r = await yts(q);
  const v = r.videos[0];
  if (!v) throw new Error("No results found");
  return v;
}

async function ytAudio(url) {
  const info = await ytdl.getInfo(url, { agent });
  const formats = ytdl.filterFormats(info.formats, "audioonly");
  const m4a = formats.filter((f) => f.container === "mp4").sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0];
  const fmt = m4a || ytdl.chooseFormat(formats, { quality: "highestaudio" });
  const buf = await streamToBuffer(ytdl.downloadFromInfo(info, { format: fmt, agent }));
  if (fmt.container === "mp4") return { buffer: buf, mimetype: "audio/mp4" };
  return { buffer: await toMp3(buf, fmt.container || "webm"), mimetype: "audio/mpeg" };
}

async function ytVideo(url) {
  const info = await ytdl.getInfo(url, { agent });
  const fmts = info.formats.filter((f) => f.hasAudio && f.hasVideo && f.container === "mp4").sort((a, b) => (parseInt(b.qualityLabel) || 0) - (parseInt(a.qualityLabel) || 0));
  const fmt = fmts.find((f) => (parseInt(f.qualityLabel) || 0) <= 720) || fmts[0];
  if (!fmt) throw new Error("No downloadable format found");
  return { buffer: await streamToBuffer(ytdl.downloadFromInfo(info, { format: fmt, agent })), quality: fmt.qualityLabel };
}

const card = (v) => `🎵 *${v.title}*\n\n👤 *Channel:* ${v.author?.name || "-"}\n⏱️ *Duration:* ${v.timestamp || "-"}\n👁️ *Views:* ${(v.views || 0).toLocaleString()}\n🔗 ${v.url}`;

async function sendAudio(ctx, asDoc) {
  if (!ctx.text) return ctx.reply(`🎵 *Usage:* ${ctx.prefix}${ctx.command} <song name or YouTube link>`);
  await ctx.react("⏳");
  const v = await findVideo(ctx.text);
  if (v.seconds > 1800) return ctx.reply("❌ Audio longer than 30 minutes is not supported.");
  await ctx.send(v.thumbnail ? { image: { url: v.thumbnail }, caption: `${card(v)}\n\n⏳ Downloading audio...` } : { text: card(v) });
  const a = await ytAudio(v.url);
  if (asDoc) await ctx.sock.sendMessage(ctx.from, { document: a.buffer, mimetype: a.mimetype, fileName: `${v.title.replace(/[\\/:*?"<>|]/g, "")}.${a.mimetype === "audio/mp4" ? "m4a" : "mp3"}` }, { quoted: ctx.m });
  else await ctx.sock.sendMessage(ctx.from, { audio: a.buffer, mimetype: a.mimetype }, { quoted: ctx.m });
  await ctx.react("✅");
}

async function sendVideo(ctx) {
  if (!ctx.text) return ctx.reply(`🎬 *Usage:* ${ctx.prefix}${ctx.command} <video name or YouTube link>`);
  await ctx.react("⏳");
  const v = await findVideo(ctx.text);
  if (v.seconds > 1200) return ctx.reply("❌ Videos longer than 20 minutes are not supported.");
  const r = await ytVideo(v.url);
  await ctx.send({ video: r.buffer, caption: `🎬 *${v.title}*\n📺 ${r.quality}\n🔗 ${v.url}`, mimetype: "video/mp4" });
  await ctx.react("✅");
}

async function sendUrlMedia(ctx, url, caption = "") {
  const r = await fetchBuffer(url);
  const t = r.type;
  if (t.startsWith("image/")) return ctx.send({ image: r.buffer, caption });
  if (t.startsWith("video/")) return ctx.send({ video: r.buffer, caption, mimetype: "video/mp4" });
  if (t.startsWith("audio/")) return ctx.sock.sendMessage(ctx.from, { audio: r.buffer, mimetype: t === "audio/mpeg" ? "audio/mpeg" : "audio/mp4" }, { quoted: ctx.m });
  const name = decodeURIComponent((r.headers.get("content-disposition") || "").match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)?.[1] || new URL(r.url).pathname.split("/").pop() || "file");
  return ctx.send({ document: r.buffer, mimetype: t || "application/octet-stream", fileName: name, caption });
}

async function scrape(url) {
  const html = await fetchText(url, { headers: { "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "accept-language": "en-US,en;q=0.9" } });
  const un = (s) => s.replace(/\\u0025/g, "%").replace(/\\u0026/g, "&").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const found = { videos: [], images: [], title: "" };
  const add = (arr, v) => v && !arr.includes(v) && arr.push(un(v));
  for (const re of [/"browser_native_hd_url":"([^"]+)"/, /"playable_url_quality_hd":"([^"]+)"/, /"browser_native_sd_url":"([^"]+)"/, /"playable_url":"([^"]+)"/, /"video_url":"([^"]+)"/, /"V_720P":\{[^}]*"url":"([^"]+)"/, /"contentUrl":"([^"]+\.mp4[^"]*)"/]) add(found.videos, html.match(re)?.[1]);
  for (const m of html.matchAll(/<meta[^>]+property="og:(video(?::secure_url)?|image)"[^>]+content="([^"]+)"/g)) add(m[1].startsWith("video") ? found.videos : found.images, m[2]);
  for (const m of html.matchAll(/<meta[^>]+content="([^"]+)"[^>]+property="og:(video(?::secure_url)?|image)"/g)) add(m[2].startsWith("video") ? found.videos : found.images, m[1]);
  found.title = (html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/) || html.match(/<title>([^<]+)<\/title>/) || [])[1] || "";
  return found;
}

async function socialDownload(ctx, label) {
  const url = ctx.text.trim();
  if (!isUrl(url)) return ctx.reply(`📥 *Usage:* ${ctx.prefix}${ctx.command} <${label} link>`);
  await ctx.react("⏳");
  const r = await scrape(url);
  const caption = `📥 *${label.toUpperCase()}*${r.title ? `\n📝 ${r.title.slice(0, 200)}` : ""}`;
  if (r.videos.length) return sendUrlMedia(ctx, r.videos[0], caption);
  if (r.images.length) {
    for (const img of r.images.slice(0, 5)) await sendUrlMedia(ctx, img, caption);
    return;
  }
  throw new Error(`No public media found. The ${label} post may be private or need login.`);
}

module.exports = {
  category: "Download",
  commands: [
    { name: "play", aliases: ["p"], execute: (ctx) => sendAudio(ctx, false) },
    { name: "song", aliases: ["music"], execute: (ctx) => sendAudio(ctx, true) },
    { name: "ytmp3", aliases: ["yta", "ytaudio"], execute: (ctx) => sendAudio(ctx, false) },
    { name: "video", aliases: ["vid"], execute: sendVideo },
    { name: "ytmp4", aliases: ["ytv", "ytvideo"], execute: sendVideo },
    {
      name: "ytsearch",
      aliases: ["yts", "youtube"],
      execute: async (ctx) => {
        if (!ctx.text) return ctx.reply(`🔎 *Usage:* ${ctx.prefix}ytsearch <query>`);
        const r = await yts(ctx.text);
        const list = r.videos.slice(0, 10).map((v, i) => `*${i + 1}. ${v.title}*\n⏱️ ${v.timestamp} • 👁️ ${v.views.toLocaleString()}\n🔗 ${v.url}`);
        if (!list.length) return ctx.reply("❌ No results found.");
        await ctx.reply(`🔎 *YOUTUBE SEARCH:* ${ctx.text}\n\n${list.join("\n\n")}\n\nUse ${ctx.prefix}play <link> or ${ctx.prefix}video <link>`);
      },
    },
    {
      name: "tiktok",
      aliases: ["tt", "tiktokdl"],
      execute: async (ctx) => {
        if (!isUrl(ctx.text)) return ctx.reply(`📥 *Usage:* ${ctx.prefix}tiktok <TikTok link>`);
        await ctx.react("⏳");
        const j = await fetchJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(ctx.text)}&hd=1`);
        if (j.code !== 0 || !j.data) throw new Error(j.msg || "TikTok video not found");
        const d = j.data;
        const fix = (u) => (u && u.startsWith("/") ? `https://www.tikwm.com${u}` : u);
        const caption = `🎵 *TIKTOK*\n👤 ${d.author?.nickname || ""}\n📝 ${(d.title || "").slice(0, 200)}\n❤️ ${(d.digg_count || 0).toLocaleString()} • 💬 ${(d.comment_count || 0).toLocaleString()}`;
        if (d.images?.length) {
          for (const img of d.images.slice(0, 10)) await ctx.send({ image: { url: fix(img) }, caption });
          return;
        }
        await ctx.send({ video: { url: fix(d.hdplay || d.play) }, caption, mimetype: "video/mp4" });
      },
    },
    {
      name: "tiktokaudio",
      aliases: ["ttmp3", "ttaudio"],
      execute: async (ctx) => {
        if (!isUrl(ctx.text)) return ctx.reply(`🎵 *Usage:* ${ctx.prefix}tiktokaudio <TikTok link>`);
        const j = await fetchJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(ctx.text)}`);
        const u = j.data?.music;
        if (!u) throw new Error("Audio not found");
        const { buffer } = await fetchBuffer(u.startsWith("/") ? `https://www.tikwm.com${u}` : u);
        await ctx.sock.sendMessage(ctx.from, { audio: buffer, mimetype: "audio/mpeg" }, { quoted: ctx.m });
      },
    },
    {
      name: "twitter",
      aliases: ["x", "xdl", "twitterdl"],
      execute: async (ctx) => {
        const id = ctx.text.match(/status(?:es)?\/(\d+)/)?.[1];
        if (!id) return ctx.reply(`📥 *Usage:* ${ctx.prefix}twitter <tweet link>`);
        await ctx.react("⏳");
        const j = await fetchJson(`https://api.fxtwitter.com/i/status/${id}`);
        const t = j.tweet;
        if (!t) throw new Error("Tweet not found");
        const media = t.media?.all || [];
        const caption = `🐦 *${t.author?.name || ""}* (@${t.author?.screen_name || ""})\n\n${(t.text || "").slice(0, 500)}`;
        if (!media.length) return ctx.reply(caption);
        for (const md of media.slice(0, 4)) {
          if (md.type === "photo") await ctx.send({ image: { url: md.url }, caption });
          else await ctx.send({ video: { url: md.url }, caption, mimetype: "video/mp4", gifPlayback: md.type === "gif" });
        }
      },
    },
    { name: "instagram", aliases: ["ig", "igdl", "insta"], execute: (ctx) => socialDownload(ctx, "Instagram") },
    { name: "facebook", aliases: ["fb", "fbdl"], execute: (ctx) => socialDownload(ctx, "Facebook") },
    { name: "threads", aliases: ["threadsdl"], execute: (ctx) => socialDownload(ctx, "Threads") },
    { name: "pinterest", aliases: ["pin", "pindl"], execute: (ctx) => socialDownload(ctx, "Pinterest") },
    {
      name: "spotify",
      aliases: ["spotifydl"],
      execute: async (ctx) => {
        if (!/open\.spotify\.com\/track\//.test(ctx.text)) return ctx.reply(`🎧 *Usage:* ${ctx.prefix}spotify <Spotify track link>`);
        await ctx.react("⏳");
        const o = await fetchJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(ctx.text.trim())}`);
        const page = await fetchText(ctx.text.trim()).catch(() => "");
        const artist = page.match(/<meta name="music:musician_description" content="([^"]+)"/)?.[1] || page.match(/<meta property="og:description" content="([^"·]+)/)?.[1] || "";
        const q = `${o.title} ${artist}`.trim();
        const v = await findVideo(`${q} audio`);
        await ctx.send({ image: { url: o.thumbnail_url }, caption: `🎧 *SPOTIFY*\n🎵 ${o.title}${artist ? `\n👤 ${artist.trim()}` : ""}\n\n⏳ Downloading...` });
        const a = await ytAudio(v.url);
        await ctx.sock.sendMessage(ctx.from, { audio: a.buffer, mimetype: a.mimetype }, { quoted: ctx.m });
      },
    },
    {
      name: "mediafire",
      aliases: ["mf"],
      execute: async (ctx) => {
        if (!/mediafire\.com/.test(ctx.text)) return ctx.reply(`📥 *Usage:* ${ctx.prefix}mediafire <MediaFire link>`);
        await ctx.react("⏳");
        const html = await fetchText(ctx.text.trim());
        const link = html.match(/href="(https?:\/\/download\d*\.mediafire\.com[^"]+)"/)?.[1];
        if (!link) throw new Error("Download link not found");
        const r = await fetchBuffer(link);
        const name = decodeURIComponent(link.split("/").pop());
        await ctx.send({ document: r.buffer, fileName: name, mimetype: r.type || "application/octet-stream", caption: `📁 *${name}*\n📦 ${formatBytes(r.buffer.length)}` });
      },
    },
    {
      name: "gdrive",
      aliases: ["drive", "gd"],
      execute: async (ctx) => {
        const id = ctx.text.match(/(?:\/d\/|id=)([A-Za-z0-9_-]{20,})/)?.[1];
        if (!id) return ctx.reply(`📥 *Usage:* ${ctx.prefix}gdrive <Google Drive file link>`);
        await ctx.react("⏳");
        const r = await fetchBuffer(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
        if (r.type.includes("text/html")) throw new Error("File is private or not shared publicly");
        const name = decodeURIComponent((r.headers.get("content-disposition") || "").match(/filename="?([^";]+)/)?.[1] || `drive-${id}`);
        await ctx.send({ document: r.buffer, fileName: name, mimetype: r.type || "application/octet-stream", caption: `📁 *${name}*\n📦 ${formatBytes(r.buffer.length)}` });
      },
    },
    {
      name: "apk",
      aliases: ["app", "apkdl"],
      execute: async (ctx) => {
        if (!ctx.text) return ctx.reply(`📱 *Usage:* ${ctx.prefix}apk <app name>`);
        await ctx.react("⏳");
        const j = await fetchJson(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(ctx.text)}&limit=1`);
        const a = j.datalist?.list?.[0];
        if (!a) throw new Error("App not found");
        if (a.file.filesize > MAX) return ctx.reply(`📱 *${a.name}*\n📦 ${formatBytes(a.file.filesize)} is too large to send.\n🔗 ${a.file.path}`);
        await ctx.send({ image: { url: a.icon }, caption: `📱 *${a.name}*\n📦 ${a.package}\n🔢 v${a.file.vername}\n💾 ${formatBytes(a.file.filesize)}\n\n⏳ Sending APK...` });
        const r = await fetchBuffer(a.file.path);
        await ctx.sock.sendMessage(ctx.from, { document: r.buffer, mimetype: "application/vnd.android.package-archive", fileName: `${a.name}.apk` }, { quoted: ctx.m });
      },
    },
    {
      name: "gitclone",
      aliases: ["gitdl"],
      execute: async (ctx) => {
        const m = ctx.text.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
        if (!m) return ctx.reply(`📦 *Usage:* ${ctx.prefix}gitclone <GitHub repo link>`);
        const repo = m[2].replace(/\.git$/, "");
        const r = await fetchBuffer(`https://api.github.com/repos/${m[1]}/${repo}/zipball`);
        await ctx.send({ document: r.buffer, mimetype: "application/zip", fileName: `${repo}.zip`, caption: `📦 *${m[1]}/${repo}*\n💾 ${formatBytes(r.buffer.length)}` });
      },
    },
    {
      name: "download",
      aliases: ["url", "dl", "fetch", "get"],
      execute: async (ctx) => {
        if (!isUrl(ctx.text)) return ctx.reply(`📥 *Usage:* ${ctx.prefix}download <direct file link>`);
        await ctx.react("⏳");
        await sendUrlMedia(ctx, ctx.text.trim(), `📥 ${ctx.text.trim().slice(0, 100)}`);
      },
    },
  ],
};
