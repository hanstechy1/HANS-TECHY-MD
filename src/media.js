const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { downloadContentFromMessage } = require("@whiskeysockets/baileys");
const config = require("../config");
const Queue = require("../core/queue");
const { mediaKey } = require("./message");

let FFMPEG = "ffmpeg";
try {
  const binary = require("ffmpeg-static");
  FFMPEG = binary && fs.existsSync(binary) ? binary : "ffmpeg";
} catch {}

const heavy = new Queue(3);
const sharp = () => require("sharp");

async function downloadMedia(message) {
  const key = mediaKey(message);
  if (!key) throw new Error("No media found");
  const stream = await downloadContentFromMessage(message[key], key.replace("Message", ""));
  const chunks = [];
  let size = 0;
  for await (const c of stream) { size += c.length; if (size > config.MAX_DOWNLOAD_MB * 1024 * 1024) { stream.destroy(); throw new Error("Media is too large."); } chunks.push(c); }
  return Buffer.concat(chunks);
}

function ffmpeg(input, inExt, outExt, args) {
  return heavy.add(
    () =>
      new Promise((resolve, reject) => {
        const id = crypto.randomBytes(6).toString("hex");
        const inp = path.join(os.tmpdir(), `hans-${id}.${inExt}`);
        const out = path.join(os.tmpdir(), `hans-${id}-out.${outExt}`);
        fs.writeFileSync(inp, input);
        const p = spawn(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-i", inp, ...args, out]);
        let err = "";
        p.stderr.on("data", (d) => {
          err = (err + d).slice(-2000);
        });
        const done = () => {
          fs.rmSync(inp, { force: true });
          fs.rmSync(out, { force: true });
        };
        p.on("error", (e) => {
          done();
          reject(e);
        });
        p.on("close", (code) => {
          try {
            if (code !== 0) throw new Error(`Conversion failed ${err.trim().split("\n").pop() || ""}`.trim());
            resolve(fs.readFileSync(out));
          } catch (e) {
            reject(e);
          } finally {
            done();
          }
        });
      })
  );
}

const toMp3 = (buf, ext = "bin") => ffmpeg(buf, ext, "mp3", ["-vn", "-ac", "2", "-b:a", "128k", "-ar", "44100"]);
const toOpus = (buf, ext = "bin") => ffmpeg(buf, ext, "ogg", ["-vn", "-c:a", "libopus", "-b:a", "64k", "-ac", "1", "-ar", "48000"]);
const gifToMp4 = (buf) => ffmpeg(buf, "gif", "mp4", ["-movflags", "faststart", "-pix_fmt", "yuv420p", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]);

async function imageToSticker(buf) {
  return sharp()(buf).resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 80 }).toBuffer();
}

function videoToSticker(buf, ext = "mp4") {
  return ffmpeg(buf, ext, "webp", [
    "-vcodec", "libwebp",
    "-vf", "scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000",
    "-loop", "0",
    "-t", "8",
    "-an",
    "-vsync", "0",
    "-q:v", "50",
  ]);
}

async function addExif(webp, pack = config.BOT_NAME, author = config.FOOTER_TEXT) {
  const { Image } = require("node-webpmux");
  const img = new Image();
  const json = { "sticker-pack-id": `hans-${crypto.randomBytes(4).toString("hex")}`, "sticker-pack-name": pack, "sticker-pack-publisher": author, emojis: ["✨"] };
  const attr = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  const jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
  const exif = Buffer.concat([attr, jsonBuf]);
  exif.writeUIntLE(jsonBuf.length, 14, 4);
  await img.load(webp);
  img.exif = exif;
  return img.save(null);
}

const webpToPng = (buf) => sharp()(buf).png().toBuffer();

async function webpToMp4(buf) {
  const gif = await sharp()(buf, { animated: true }).gif().toBuffer();
  return gifToMp4(gif);
}

const extOf = (mime = "") => (mime.split("/")[1] || "bin").split(";")[0].replace("quicktime", "mov").replace("x-matroska", "mkv");

module.exports = { FFMPEG, downloadMedia, ffmpeg, toMp3, toOpus, gifToMp4, imageToSticker, videoToSticker, addExif, webpToPng, webpToMp4, extOf, sharp };
