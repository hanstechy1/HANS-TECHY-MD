const config = require("../config");
const { fetchBuffer, fetchText } = require("../lib/utils");

const memory = new Map();

async function pollinations(messages, model) {
  const res = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, messages, private: true }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`AI error ${res.status}`);
  const j = await res.json();
  const out = j.choices?.[0]?.message?.content;
  if (!out) throw new Error("Empty AI response");
  return String(out).trim();
}

async function chat(messages, model = "openai") {
  if (config.AI_API_KEY) {
    const res = await fetch(`${config.AI_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_API_KEY}` },
      body: JSON.stringify({ model: config.AI_MODEL, messages }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) throw new Error(`AI error ${res.status}`);
    const j = await res.json();
    return String(j.choices?.[0]?.message?.content || "").trim();
  }
  try {
    return await pollinations(messages, model);
  } catch (e) {
    if (model !== "openai") {
      try {
        return await pollinations(messages, "openai");
      } catch {}
    }
    const last = messages.filter((m) => m.role === "user").pop();
    const sys = messages.find((m) => m.role === "system");
    const prompt = typeof last?.content === "string" ? last.content : "";
    return (await fetchText(`https://text.pollinations.ai/${encodeURIComponent(prompt)}?system=${encodeURIComponent(sys?.content || "")}`, { timeout: 90000 })).trim();
  }
}

const SYSTEM = `You are ${config.BOT_NAME}, a helpful WhatsApp assistant. Answer clearly and concisely. Use WhatsApp formatting (*bold*, _italic_) and no markdown headings.`;

function oneShot(name, system, usage, opts = {}) {
  return {
    name,
    aliases: opts.aliases || [],
    execute: async (ctx) => {
      const input = [ctx.text, ctx.quoted?.text].filter(Boolean).join("\n\n").trim();
      if (!input) return ctx.reply(`🤖 *Usage:* ${ctx.prefix}${ctx.command} ${usage}`);
      await ctx.react("🤖");
      const out = await chat([{ role: "system", content: system }, { role: "user", content: input }], opts.model);
      await ctx.reply(`${opts.title || "🤖 *AI*"}\n\n${out}`);
    },
  };
}

module.exports = {
  category: "AI",
  commands: [
    {
      name: "ai",
      aliases: ["ask", "chatgpt", "bot"],
      execute: async (ctx) => {
        const input = [ctx.text, ctx.quoted?.text && !ctx.quoted.key.fromMe ? ctx.quoted.text : ""].filter(Boolean).join("\n\n").trim();
        if (!input) return ctx.reply(`🤖 *Usage:* ${ctx.prefix}ai <question>`);
        const key = `${ctx.sessionId}|${ctx.from}|${ctx.sender}`;
        const hist = memory.get(key) || [];
        hist.push({ role: "user", content: input });
        await ctx.react("🤖");
        const out = await chat([{ role: "system", content: SYSTEM }, ...hist.slice(-12)]);
        hist.push({ role: "assistant", content: out });
        memory.set(key, hist.slice(-12));
        await ctx.reply(`🤖 *${config.BOT_NAME} AI*\n\n${out}`);
      },
    },
    oneShot("gpt", SYSTEM, "<question>", { title: "🧠 *GPT*", model: "openai" }),
    oneShot("gemini", "You are Gemini, a helpful assistant. Answer clearly.", "<question>", { title: "✨ *GEMINI*", model: "gemini" }),
    oneShot("deepseek", "You are DeepSeek, a precise reasoning assistant.", "<question>", { title: "🐋 *DEEPSEEK*", model: "deepseek" }),
    oneShot("claude", "You are Claude, a thoughtful assistant.", "<question>", { title: "🎭 *CLAUDE*", model: "claude" }),
    oneShot("llama", "You are Llama, a friendly assistant.", "<question>", { title: "🦙 *LLAMA*", model: "llama" }),
    oneShot("mistral", "You are Mistral, a fast assistant.", "<question>", { title: "🌪️ *MISTRAL*", model: "mistral" }),
    oneShot("summarize", "Summarize the user's text in short bullet points. Keep the key facts.", "<text> or reply to a message", { title: "📝 *SUMMARY*", aliases: ["summary", "tldr"] }),
    oneShot("codeai", "You are an expert programmer. Write clean, working code for the request with a very short note on how to run it.", "<what to build>", { title: "💻 *CODE AI*", aliases: ["code"] }),
    oneShot("fixcode", "Find and fix the bugs in the user's code. Return the corrected code and list what you changed.", "<code> or reply to code", { title: "🛠️ *FIXED CODE*", aliases: ["debug"] }),
    oneShot("explain", "Explain the user's text or code simply, step by step, for a beginner.", "<text/code>", { title: "📖 *EXPLANATION*" }),
    oneShot("write", "You are a professional writer. Write what the user asks for, well structured.", "<what to write>", { title: "✍️ *WRITER*", aliases: ["essay"] }),
    oneShot("story", "Write a short, engaging story based on the user's idea.", "<idea>", { title: "📚 *STORY*" }),
    oneShot("poem", "Write a beautiful short poem about the user's topic.", "<topic>", { title: "🎼 *POEM*" }),
    oneShot("grammar", "Correct the grammar and spelling of the user's text. Return only the corrected text, then a short list of fixes.", "<text>", { title: "✅ *GRAMMAR*", aliases: ["correct"] }),
    oneShot("recipeai", "You are a chef. Give a clear recipe with ingredients and steps for the user's dish.", "<dish>", { title: "🍳 *RECIPE*" }),
    {
      name: "translateai",
      aliases: ["aitranslate"],
      execute: async (ctx) => {
        const [lang, ...rest] = ctx.args;
        const input = rest.join(" ") || ctx.quoted?.text;
        if (!lang || !input) return ctx.reply(`🌍 *Usage:* ${ctx.prefix}translateai <language> <text>\nExample: ${ctx.prefix}translateai swahili Good morning`);
        const out = await chat([{ role: "system", content: `Translate the user's text to ${lang}. Return only the translation.` }, { role: "user", content: input }]);
        await ctx.reply(`🌍 *TRANSLATION (${lang})*\n\n${out}`);
      },
    },
    {
      name: "imagine",
      aliases: ["img", "dalle", "flux", "aiimage", "draw"],
      execute: async (ctx) => {
        const prompt = ctx.text || ctx.quoted?.text;
        if (!prompt) return ctx.reply(`🎨 *Usage:* ${ctx.prefix}imagine <description>`);
        await ctx.react("🎨");
        const seed = Math.floor(Math.random() * 1e9);
        const { buffer } = await fetchBuffer(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${seed}`, { timeout: 120000 });
        await ctx.send({ image: buffer, caption: `🎨 *AI IMAGE*\n📝 ${prompt}` });
      },
    },
    {
      name: "vision",
      aliases: ["describe", "whatisthis"],
      execute: async (ctx) => {
        const media = await ctx.getMedia(["image", "sticker"]);
        if (!media) return ctx.reply(`👁️ Reply to an image with ${ctx.prefix}vision <optional question>`);
        let buf = media.buffer;
        if (media.type === "sticker") buf = await require("../lib/media").webpToPng(buf);
        const url = `data:image/jpeg;base64,${(await require("sharp")(buf).jpeg({ quality: 80 }).toBuffer()).toString("base64")}`;
        const out = await chat([{ role: "user", content: [{ type: "text", text: ctx.text || "Describe this image in detail." }, { type: "image_url", image_url: { url } }] }]);
        await ctx.reply(`👁️ *VISION*\n\n${out}`);
      },
    },
    {
      name: "chatreset",
      aliases: ["resetai", "clearai"],
      execute: async (ctx) => {
        memory.delete(`${ctx.sessionId}|${ctx.from}|${ctx.sender}`);
        await ctx.reply("🔄 Your AI chat history was cleared.");
      },
    },
  ],
};
