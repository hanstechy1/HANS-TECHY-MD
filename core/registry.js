const fs = require("fs");
const path = require("path");

const ORDER = ["General", "Ai", "Download", "Converter", "Tools", "Search", "Utilities", "Math", "TextStyles", "Fun", "Games", "Reactions", "Group", "Owner"];

class Registry {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.categories = new Map();
    this.loaded = false;
  }

  load() {
    if (this.loaded) return this;
    this.loaded = true;
    const dir = path.join(__dirname, "..", "commands");
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".js"))
      .map((f) => f.replace(/\.js$/, ""))
      .sort((a, b) => {
        const ia = ORDER.indexOf(a);
        const ib = ORDER.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
      });
    for (const f of files) {
      const mod = require(path.join(dir, f));
      const cat = mod.category || f;
      const list = [];
      for (const c of mod.commands || []) {
        const n = c.name.toLowerCase();
        if (this.commands.has(n)) continue;
        c.category = cat;
        this.commands.set(n, c);
        list.push(c);
      }
      this.categories.set(cat, list);
    }
    for (const c of this.commands.values()) {
      for (const a of c.aliases || []) {
        const al = a.toLowerCase();
        if (!this.commands.has(al) && !this.aliases.has(al)) this.aliases.set(al, c.name.toLowerCase());
      }
    }
    console.log(`[Commands] ${this.commands.size} commands in ${this.categories.size} categories`);
    return this;
  }

  get(name) {
    this.load();
    const n = String(name).toLowerCase();
    return this.commands.get(n) || this.commands.get(this.aliases.get(n)) || null;
  }

  get size() {
    this.load();
    return this.commands.size;
  }
}

module.exports = new Registry();
