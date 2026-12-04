const config = require("../config");
const { sysinfo, runtime, formatBytes, numOf } = require("../lib/utils");

function header(ctx) {
  const registry = require("../core/registry");
  const sessions = require("../core/sessionManager");
  const si = sysinfo();
  return [
    `╭━━━〔 *${config.BOT_NAME}* 〕━━━╮`,
    `┃ 👤 *User:* ${ctx.pushName}`,
    `┃ 📱 *Number:* +${ctx.senderNum}`,
    `┃ 🧩 *Plugins:* ${registry.size} commands`,
    `┃ 📂 *Categories:* ${registry.categories.size}`,
    `┃ ⚡ *Status:* Online 24/7`,
    `┃ 🌐 *Mode:* ${ctx.settings.mode}`,
    `┃ 🔣 *Prefix:* ${ctx.prefix}`,
    `┃ 💾 *RAM:* ${formatBytes(si.rss)} / ${formatBytes(si.totalMem)}`,
    `┃ 🗄️ *Storage:* ${formatBytes(si.diskUsed)} / ${formatBytes(si.diskTotal)}`,
    `┃ ⏱️ *Uptime:* ${runtime(process.uptime())}`,
    `┃ 👥 *Users online:* ${sessions.count()}`,
    `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
  ].join("\n");
}

function section(name, list, p, theme) {
  if (theme === 2) return `*❖ ${name.toUpperCase()}* (${list.length})\n${list.map((c) => `${p}${c.name}`).join(" • ")}`;
  if (theme === 3) return `┏━━『 *${name.toUpperCase()}* 』━━\n${list.map((c) => `┃ ➤ ${p}${c.name}`).join("\n")}\n┗━━━━━━━━━━━━`;
  return `╭─❒ *${name.toUpperCase()}* (${list.length})\n${list.map((c) => `│ ◦ ${p}${c.name}`).join("\n")}\n╰──────────────`;
}

async function sendMenu(ctx, filter) {
  const registry = require("../core/registry");
  const theme = ctx.settings.theme || 1;
  let cats = [...registry.categories.entries()];
  if (filter) {
    const f = filter.toLowerCase();
    cats = cats.filter(([n]) => n.toLowerCase().startsWith(f) || n.toLowerCase().includes(f));
    if (!cats.length) return ctx.reply(`❌ Category not found. Categories: ${[...registry.categories.keys()].join(", ")}`);
  }
  const body = `${header(ctx)}\n\n${cats.map(([n, l]) => section(n, l, ctx.prefix, theme)).join("\n\n")}\n\n💡 Type *${ctx.prefix}menu <category>* to view one category.`;
  if (ctx.settings.menuImage) {
    try {
      return await ctx.send({ image: { url: ctx.settings.menuImage }, caption: body });
    } catch {}
  }
  return ctx.reply(body);
}

module.exports = {
  category: "General",
  commands: [
    { name: "menu", aliases: ["help", "allmenu", "h"], execute: (ctx) => sendMenu(ctx, ctx.args[0]) },
    {
      name: "listall",
      aliases: ["cmds", "commands", "allcommands"],
      execute: async (ctx) => {
        const registry = require("../core/registry");
        const lines = [...registry.categories.entries()].map(([n, l]) => `*📂 ${n.toUpperCase()} (${l.length})*\n${l.map((c) => c.name).join(", ")}`);
        await ctx.reply(`*${config.BOT_NAME} — ALL ${registry.size} COMMANDS*\nPrefix: ${ctx.prefix}\n\n${lines.join("\n\n")}`);
      },
    },
    {
      name: "alive",
      execute: (ctx) => ctx.reply(`${header(ctx)}\n\n🟢 *${config.BOT_NAME}* is alive and working.`),
    },
    {
      name: "ping",
      aliases: ["speed"],
      execute: async (ctx) => {
        const t = Date.now();
        const sent = await ctx.sock.sendMessage(ctx.from, { text: "🏓 Pinging..." }, { quoted: ctx.m });
        const ms = Date.now() - t;
        await ctx.sock.sendMessage(ctx.from, { text: require("../lib/utils").footer(`🏓 *Pong!*\n⚡ *Speed:* ${ms} ms\n⏱️ *Uptime:* ${runtime(process.uptime())}`), edit: sent.key });
      },
    },
    { name: "runtime", aliases: ["uptime"], execute: (ctx) => ctx.reply(`⏱️ *Uptime:* ${runtime(process.uptime())}\n⚡ Online 24/7`) },
    {
      name: "botinfo",
      aliases: ["info"],
      execute: (ctx) => {
        const si = sysinfo();
        return ctx.reply(
          `🤖 *BOT INFO*\n\n• *Name:* ${config.BOT_NAME}\n• *Version:* ${config.VERSION}\n• *Owner:* ${config.OWNER_NAME}\n• *Prefix:* ${ctx.prefix}\n• *Mode:* ${ctx.settings.mode}\n• *Platform:* ${si.platform}\n• *Node:* ${si.node}\n• *CPU:* ${si.cpus} cores\n• *RAM:* ${formatBytes(si.rss)} / ${formatBytes(si.totalMem)}\n• *Uptime:* ${runtime(process.uptime())}\n• *Messages seen:* ${ctx.settings.stats.messages}\n• *Commands used:* ${ctx.settings.stats.commands}`
        );
      },
    },
    {
      name: "owner",
      aliases: ["ownerinfo", "creator"],
      execute: async (ctx) => {
        const num = config.OWNER_NUMBER || numOf(ctx.botJid);
        const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${config.OWNER_NAME}\nORG:${config.BOT_NAME};\nTEL;type=CELL;type=VOICE;waid=${num}:+${num}\nEND:VCARD`;
        await ctx.sock.sendMessage(ctx.from, { contacts: { displayName: config.OWNER_NAME, contacts: [{ vcard }] } }, { quoted: ctx.m });
        await ctx.reply(`👑 *Owner:* ${config.OWNER_NAME}\n📱 wa.me/${num}`);
      },
    },
    {
      name: "support",
      aliases: ["links", "sendlinks", "website", "web", "channel", "repo", "repository", "script", "sc"],
      execute: (ctx) =>
        ctx.reply(`🔗 *${config.BOT_NAME} LINKS*\n\n🌐 *Website:* ${config.WEBSITE_URL}${config.CHANNEL_LINK ? `\n📢 *Channel:* ${config.CHANNEL_LINK}` : ""}${config.GROUP_LINK ? `\n👥 *Group:* ${config.GROUP_LINK}` : ""}\n\nPair your own bot on the website.`),
    },
    { name: "hello", aliases: ["hi", "hey"], execute: (ctx) => ctx.reply(`👋 Hello *${ctx.pushName}*! I am *${config.BOT_NAME}*.\nType *${ctx.prefix}menu* to see what I can do.`) },
    {
      name: "about",
      execute: (ctx) =>
        ctx.reply(`ℹ️ *ABOUT ${config.BOT_NAME}*\n\nA fast multi-user WhatsApp bot. Every user pairs with a code and gets a bot that stays online 24/7, with sessions saved automatically.\n\n🌐 ${config.WEBSITE_URL}`),
    },
    { name: "version", aliases: ["ver"], execute: (ctx) => ctx.reply(`📦 *${config.BOT_NAME}* v${config.VERSION}\nNode ${process.version}`) },
    {
      name: "status",
      aliases: ["botstatus", "stat"],
      execute: (ctx) => {
        const si = sysinfo();
        return ctx.reply(`📊 *BOT STATUS*\n\n⚡ *Status:* Online\n💾 *RAM:* ${formatBytes(si.rss)} used • ${formatBytes(si.freeMem)} free\n🗄️ *Storage:* ${formatBytes(si.diskUsed)} / ${formatBytes(si.diskTotal)}\n🖥️ *CPU:* ${si.cpuModel} (${si.cpus})\n📈 *Load:* ${si.load}\n⏱️ *Uptime:* ${runtime(process.uptime())}`);
      },
    },
  ],
};
