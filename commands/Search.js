const dns = require("dns").promises;
const { fetchJson, fetchText, fetchBuffer, request, decodeHtml } = require("../lib/utils");

const usage = (ctx, u) => ctx.reply(`🔎 *Usage:* ${ctx.prefix}${ctx.command} ${u}`);
const cut = (s, n = 1500) => (String(s || "").length > n ? String(s).slice(0, n) + "..." : String(s || ""));

async function geocode(name) {
  const j = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en`);
  const r = j.results?.[0];
  if (!r) throw new Error("Place not found");
  return r;
}

function api(name, aliases, u, fn) {
  return {
    name,
    aliases,
    execute: async (ctx) => {
      if (u && !ctx.text) return usage(ctx, u);
      await fn(ctx, ctx.text.trim());
    },
  };
}

module.exports = {
  category: "Search",
  commands: [
    api("weather", ["wthr", "climate"], "<city>", async (ctx, q) => {
      const j = await fetchJson(`https://wttr.in/${encodeURIComponent(q)}?format=j1`);
      const c = j.current_condition?.[0];
      const a = j.nearest_area?.[0];
      if (!c) throw new Error("City not found");
      const days = (j.weather || []).slice(0, 3).map((d) => `📅 ${d.date}: ${d.mintempC}°C - ${d.maxtempC}°C`).join("\n");
      await ctx.reply(`🌤️ *WEATHER: ${a?.areaName?.[0]?.value || q}, ${a?.country?.[0]?.value || ""}*\n\n🌡️ *Temp:* ${c.temp_C}°C (feels ${c.FeelsLikeC}°C)\n☁️ *Sky:* ${c.weatherDesc?.[0]?.value}\n💧 *Humidity:* ${c.humidity}%\n💨 *Wind:* ${c.windspeedKmph} km/h ${c.winddir16Point}\n👁️ *Visibility:* ${c.visibility} km\n🌧️ *Rain:* ${c.precipMM} mm\n\n${days}`);
    }),
    api("wiki", ["wikipedia"], "<topic>", async (ctx, q) => {
      const s = await fetchJson(`https://en.wikipedia.org/w/api.php?action=opensearch&format=json&limit=1&search=${encodeURIComponent(q)}`);
      const title = s[1]?.[0];
      if (!title) throw new Error("No article found");
      const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
      const text = `📚 *${j.title}*\n\n${cut(j.extract, 2500)}\n\n🔗 ${j.content_urls?.desktop?.page || ""}`;
      if (j.thumbnail?.source) await ctx.send({ image: { url: j.originalimage?.source || j.thumbnail.source }, caption: text });
      else await ctx.reply(text);
    }),
    api("define", ["dictionary", "dict", "meaning"], "<word>", async (ctx, q) => {
      const j = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q)}`);
      const e = j[0];
      const out = e.meanings.slice(0, 4).map((m) => `*${m.partOfSpeech}*\n${m.definitions.slice(0, 2).map((d, i) => `${i + 1}. ${d.definition}${d.example ? `\n   _"${d.example}"_` : ""}`).join("\n")}`);
      await ctx.reply(`📖 *${e.word}* ${e.phonetic || ""}\n\n${out.join("\n\n")}`);
    }),
    api("urban", ["ud", "urbandictionary"], "<word>", async (ctx, q) => {
      const j = await fetchJson(`https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(q)}`);
      const d = j.list?.[0];
      if (!d) throw new Error("No definition found");
      const clean = (s) => s.replace(/[[\]]/g, "");
      await ctx.reply(`📕 *${d.word}*\n\n${cut(clean(d.definition), 1500)}\n\n💬 _${cut(clean(d.example), 500)}_\n\n👍 ${d.thumbs_up} • 👎 ${d.thumbs_down}`);
    }),
    api("country", ["countryinfo"], "<country>", async (ctx, q) => {
      const j = await fetchJson(`https://restcountries.com/v3.1/name/${encodeURIComponent(q)}`);
      const c = Array.isArray(j) ? j[0] : null;
      if (!c?.name) throw new Error("Country service unavailable or country not found.");
      const text = `🌍 *${c.name.common}* (${c.name.official})\n\n🏙️ *Capital:* ${(c.capital || []).join(", ")}\n🗺️ *Region:* ${c.region} • ${c.subregion || ""}\n👥 *Population:* ${c.population.toLocaleString()}\n📐 *Area:* ${(c.area || 0).toLocaleString()} km²\n💰 *Currency:* ${Object.values(c.currencies || {}).map((x) => `${x.name} (${x.symbol})`).join(", ")}\n🗣️ *Languages:* ${Object.values(c.languages || {}).join(", ")}\n📞 *Code:* ${c.idd?.root || ""}${(c.idd?.suffixes || [""])[0]}\n🕒 *Timezones:* ${(c.timezones || []).slice(0, 3).join(", ")}`;
      await ctx.send({ image: { url: c.flags.png }, caption: text });
    }),
    api("ipinfo", ["ip", "iplookup"], "<ip address>", async (ctx, q) => {
      const j = await fetchJson(`https://ipwho.is/${encodeURIComponent(q)}`);
      if (!j.success) throw new Error(j.message || "Invalid IP");
      await ctx.reply(`🌐 *IP: ${j.ip}*\n\n📍 ${j.city}, ${j.region}, ${j.country} ${j.flag?.emoji || ""}\n🏢 *ISP:* ${j.connection?.isp || "-"}\n🔢 *ASN:* ${j.connection?.asn || "-"}\n🕒 *Timezone:* ${j.timezone?.id || "-"}\n🧭 ${j.latitude}, ${j.longitude}`);
    }),
    api("lyrics", ["lyric"], "<song name>", async (ctx, q) => {
      const j = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
      const s = j.find((x) => x.plainLyrics) || j[0];
      if (!s?.plainLyrics) throw new Error("Lyrics not found");
      await ctx.reply(`🎤 *${s.trackName}*\n👤 ${s.artistName}\n💿 ${s.albumName || "-"}\n\n${cut(s.plainLyrics, 6000)}`);
    }),
    api("github", ["gh", "gituser"], "<username>", async (ctx, q) => {
      const u = await fetchJson(`https://api.github.com/users/${encodeURIComponent(q)}`);
      await ctx.send({ image: { url: u.avatar_url }, caption: `🐙 *${u.name || u.login}* (@${u.login})\n\n📝 ${u.bio || "-"}\n📦 *Repos:* ${u.public_repos}\n👥 *Followers:* ${u.followers} • *Following:* ${u.following}\n📍 ${u.location || "-"}\n🏢 ${u.company || "-"}\n📅 Joined ${u.created_at?.slice(0, 10)}\n🔗 ${u.html_url}` });
    }),
    api("npm", ["npmsearch"], "<package>", async (ctx, q) => {
      const j = await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(q)}`);
      const v = j["dist-tags"]?.latest;
      const d = await fetchJson(`https://api.npmjs.org/downloads/point/last-week/${encodeURIComponent(q)}`).catch(() => ({}));
      await ctx.reply(`📦 *${j.name}* v${v}\n\n📝 ${j.description || "-"}\n👤 ${j.author?.name || j.maintainers?.[0]?.name || "-"}\n📜 ${j.license || "-"}\n⬇️ ${(d.downloads || 0).toLocaleString()} weekly downloads\n📅 Updated ${j.time?.[v]?.slice(0, 10) || "-"}\n🔗 https://npmjs.com/package/${j.name}`);
    }),
    api("crypto", ["coin", "price"], "<coin e.g. bitcoin>", async (ctx, q) => {
      const s = await fetchJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
      const id = s.coins?.[0]?.id;
      if (!id) throw new Error("Coin not found");
      const j = await fetchJson(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${id}`);
      const c = j[0];
      await ctx.reply(`💰 *${c.name}* (${c.symbol.toUpperCase()})\n\n💵 *Price:* $${c.current_price.toLocaleString()}\n📈 *24h:* ${c.price_change_percentage_24h?.toFixed(2)}%\n🏦 *Market cap:* $${c.market_cap.toLocaleString()}\n🏆 *Rank:* #${c.market_cap_rank}\n⬆️ *24h high:* $${c.high_24h}\n⬇️ *24h low:* $${c.low_24h}`);
    }),
    api("anime", ["animeinfo"], "<anime name>", async (ctx, q) => {
      const j = await fetchJson(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=1`);
      const a = j.data?.[0];
      if (!a) throw new Error("Anime not found");
      await ctx.send({ image: { url: a.images?.jpg?.large_image_url }, caption: `🎌 *${a.title}*${a.title_english ? ` (${a.title_english})` : ""}\n\n⭐ *Score:* ${a.score || "-"}\n📺 *Episodes:* ${a.episodes || "?"}\n📡 *Status:* ${a.status}\n🎭 *Genres:* ${(a.genres || []).map((g) => g.name).join(", ")}\n📅 ${a.aired?.string || ""}\n\n${cut(a.synopsis, 800)}\n\n🔗 ${a.url}` });
    }),
    api("manga", [], "<manga name>", async (ctx, q) => {
      const j = await fetchJson(`https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=1`);
      const a = j.data?.[0];
      if (!a) throw new Error("Manga not found");
      await ctx.send({ image: { url: a.images?.jpg?.large_image_url }, caption: `📚 *${a.title}*\n\n⭐ *Score:* ${a.score || "-"}\n📖 *Chapters:* ${a.chapters || "?"}\n📡 *Status:* ${a.status}\n\n${cut(a.synopsis, 800)}\n\n🔗 ${a.url}` });
    }),
    api("recipe", ["meal", "food"], "<dish>", async (ctx, q) => {
      const j = await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`);
      const m = j.meals?.[0];
      if (!m) throw new Error("Recipe not found");
      const ing = [];
      for (let i = 1; i <= 20; i++) if (m[`strIngredient${i}`]?.trim()) ing.push(`• ${m[`strMeasure${i}`] || ""} ${m[`strIngredient${i}`]}`.trim());
      await ctx.send({ image: { url: m.strMealThumb }, caption: `🍽️ *${m.strMeal}*\n🌍 ${m.strArea} • ${m.strCategory}\n\n*Ingredients:*\n${ing.join("\n")}\n\n*Steps:*\n${cut(m.strInstructions, 2000)}` });
    }),
    api("bible", ["verse"], "<reference e.g. John 3:16>", async (ctx, q) => {
      const j = await fetchJson(`https://bible-api.com/${encodeURIComponent(q)}`);
      await ctx.reply(`📖 *${j.reference}* (${j.translation_name})\n\n${cut(j.text, 3000).trim()}`);
    }),
    api("quran", ["ayah"], "<surah:ayah e.g. 2:255>", async (ctx, q) => {
      const ref = q.replace(/\s+/g, "");
      const j = await fetchJson(`https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/editions/quran-uthmani,en.asad`);
      const [ar, en] = j.data;
      await ctx.reply(`🕌 *${en.surah.englishName}* (${en.surah.number}:${en.numberInSurah})\n\n${ar.text}\n\n${en.text}`);
    }),
    api("prayer", ["prayertime", "salat"], "<city>", async (ctx, q) => {
      const g = await geocode(q);
      const j = await fetchJson(`https://api.aladhan.com/v1/timings?latitude=${g.latitude}&longitude=${g.longitude}&method=3`);
      const t = j.data.timings;
      await ctx.reply(`🕌 *PRAYER TIMES: ${g.name}, ${g.country}*\n📅 ${j.data.date.readable}\n\n🌅 *Fajr:* ${t.Fajr}\n☀️ *Sunrise:* ${t.Sunrise}\n🕛 *Dhuhr:* ${t.Dhuhr}\n🌤️ *Asr:* ${t.Asr}\n🌇 *Maghrib:* ${t.Maghrib}\n🌙 *Isha:* ${t.Isha}`);
    }),
    api("pokemon", ["pokedex"], "<name>", async (ctx, q) => {
      const p = await fetchJson(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(q.toLowerCase())}`);
      await ctx.send({ image: { url: p.sprites?.other?.["official-artwork"]?.front_default || p.sprites.front_default }, caption: `⚡ *${p.name.toUpperCase()}* #${p.id}\n\n🔥 *Type:* ${p.types.map((t) => t.type.name).join(", ")}\n📏 *Height:* ${p.height / 10} m\n⚖️ *Weight:* ${p.weight / 10} kg\n✨ *Abilities:* ${p.abilities.map((a) => a.ability.name).join(", ")}\n\n${p.stats.map((s) => `• ${s.stat.name}: ${s.base_stat}`).join("\n")}` });
    }),
    api("cocktail", ["drink"], "<name>", async (ctx, q) => {
      const j = await fetchJson(`https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`);
      const d = j.drinks?.[0];
      if (!d) throw new Error("Drink not found");
      const ing = [];
      for (let i = 1; i <= 15; i++) if (d[`strIngredient${i}`]) ing.push(`• ${d[`strMeasure${i}`] || ""} ${d[`strIngredient${i}`]}`.trim());
      await ctx.send({ image: { url: d.strDrinkThumb }, caption: `🍹 *${d.strDrink}*\n${d.strAlcoholic} • ${d.strGlass}\n\n${ing.join("\n")}\n\n${cut(d.strInstructions, 800)}` });
    }),
    api("book", ["books"], "<title>", async (ctx, q) => {
      const j = await fetchJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`);
      if (!j.docs?.length) throw new Error("Book not found");
      const list = j.docs.map((b, i) => `*${i + 1}. ${b.title}*\n👤 ${(b.author_name || []).join(", ") || "-"}\n📅 ${b.first_publish_year || "-"}`);
      const cover = j.docs[0].cover_i ? `https://covers.openlibrary.org/b/id/${j.docs[0].cover_i}-L.jpg` : null;
      const text = `📚 *BOOKS: ${q}*\n\n${list.join("\n\n")}`;
      if (cover) await ctx.send({ image: { url: cover }, caption: text });
      else await ctx.reply(text);
    }),
    api("tvshow", ["tv", "series", "movie"], "<name>", async (ctx, q) => {
      const s = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`);
      const text = `📺 *${s.name}*\n\n⭐ *Rating:* ${s.rating?.average || "-"}\n🎭 *Genres:* ${(s.genres || []).join(", ")}\n📡 *Status:* ${s.status}\n📅 *Premiered:* ${s.premiered || "-"}\n🌍 *Network:* ${s.network?.name || s.webChannel?.name || "-"}\n\n${cut((s.summary || "").replace(/<[^>]+>/g, ""), 800)}\n\n🔗 ${s.url}`;
      if (s.image?.original) await ctx.send({ image: { url: s.image.original }, caption: text });
      else await ctx.reply(text);
    }),
    api("itunes", ["songinfo"], "<song>", async (ctx, q) => {
      const j = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1`);
      const s = j.results?.[0];
      if (!s) throw new Error("Song not found");
      await ctx.send({ image: { url: s.artworkUrl100.replace("100x100", "600x600") }, caption: `🎵 *${s.trackName}*\n👤 ${s.artistName}\n💿 ${s.collectionName}\n🎭 ${s.primaryGenreName}\n📅 ${s.releaseDate?.slice(0, 10)}\n⏱️ ${Math.floor(s.trackTimeMillis / 60000)}:${String(Math.floor((s.trackTimeMillis % 60000) / 1000)).padStart(2, "0")}\n🔗 ${s.trackViewUrl}` });
    }),
    api("nationalize", ["nationality"], "<name>", async (ctx, q) => {
      const j = await fetchJson(`https://api.nationalize.io/?name=${encodeURIComponent(q)}`);
      const list = (j.country || []).map((c) => `• ${c.country_id}: ${(c.probability * 100).toFixed(1)}%`);
      await ctx.reply(`🌍 *Nationality guess for ${q}*\n\n${list.join("\n") || "No data"}`);
    }),
    api("agify", ["guessage"], "<name>", async (ctx, q) => {
      const j = await fetchJson(`https://api.agify.io/?name=${encodeURIComponent(q)}`);
      await ctx.reply(`🎂 *Age guess for ${q}:* ${j.age ?? "unknown"} years`);
    }),
    api("genderize", ["gender"], "<name>", async (ctx, q) => {
      const j = await fetchJson(`https://api.genderize.io/?name=${encodeURIComponent(q)}`);
      await ctx.reply(`⚧️ *Gender guess for ${q}:* ${j.gender || "unknown"} (${((j.probability || 0) * 100).toFixed(0)}%)`);
    }),
    api("randomuser", ["fakeperson", "fakeid"], "", async (ctx) => {
      const u = (await fetchJson("https://randomuser.me/api/")).results[0];
      await ctx.send({ image: { url: u.picture.large }, caption: `👤 *${u.name.first} ${u.name.last}*\n\n⚧️ ${u.gender}\n🎂 ${u.dob.age} years\n📧 ${u.email}\n📞 ${u.phone}\n📍 ${u.location.city}, ${u.location.country}` });
    }),
    api("isup", ["checksite", "down"], "<website>", async (ctx, q) => {
      const url = /^https?:\/\//.test(q) ? q : `https://${q}`;
      const t = Date.now();
      try {
        const r = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000) });
        await ctx.reply(`${r.ok ? "🟢" : "🟠"} *${url}* responded with ${r.status} in ${Date.now() - t} ms`);
      } catch (e) {
        await ctx.reply(`🔴 *${url}* is down or unreachable.`);
      }
    }),
    api("headers", ["httpheaders"], "<website>", async (ctx, q) => {
      const url = /^https?:\/\//.test(q) ? q : `https://${q}`;
      const r = await request(url);
      const list = [...r.headers.entries()].map(([k, v]) => `• *${k}:* ${cut(v, 150)}`);
      await ctx.reply(`📋 *HEADERS: ${url}* (${r.status})\n\n${list.join("\n")}`);
    }),
    api("dns", ["dnslookup", "nslookup"], "<domain>", async (ctx, q) => {
      const d = q.replace(/^https?:\/\//, "").split("/")[0];
      const safe = (p) => p.catch(() => []);
      const [a, aaaa, mx, ns, txt] = await Promise.all([safe(dns.resolve4(d)), safe(dns.resolve6(d)), safe(dns.resolveMx(d)), safe(dns.resolveNs(d)), safe(dns.resolveTxt(d))]);
      await ctx.reply(`🌐 *DNS: ${d}*\n\n*A:* ${a.join(", ") || "-"}\n*AAAA:* ${aaaa.join(", ") || "-"}\n*MX:* ${mx.map((m) => `${m.exchange} (${m.priority})`).join(", ") || "-"}\n*NS:* ${ns.join(", ") || "-"}\n*TXT:* ${cut(txt.map((t) => t.join("")).join(" | "), 800) || "-"}`);
    }),
    api("iss", ["spacestation"], "", async (ctx) => {
      const j = await fetchJson("https://api.wheretheiss.at/v1/satellites/25544");
      await ctx.reply(`🛰️ *ISS LOCATION*\n\n🧭 *Lat:* ${j.latitude.toFixed(4)}\n🧭 *Lon:* ${j.longitude.toFixed(4)}\n📏 *Altitude:* ${j.altitude.toFixed(1)} km\n🚀 *Speed:* ${Math.round(j.velocity).toLocaleString()} km/h\n🗺️ https://maps.google.com/?q=${j.latitude},${j.longitude}`);
    }),
    api("earthquake", ["quake"], "", async (ctx) => {
      const j = await fetchJson("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson");
      const list = j.features.slice(0, 8).map((f) => `• *M${f.properties.mag}* — ${f.properties.place}\n  🕒 ${new Date(f.properties.time).toISOString().replace("T", " ").slice(0, 16)} UTC`);
      await ctx.reply(`🌋 *EARTHQUAKES (M4.5+, last 24h)*\n\n${list.join("\n") || "None"}`);
    }),
    api("sunrise", ["sunset"], "<city>", async (ctx, q) => {
      const g = await geocode(q);
      const j = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&daily=sunrise,sunset,daylight_duration&timezone=auto&forecast_days=1`);
      const d = j.daily;
      await ctx.reply(`🌅 *${g.name}, ${g.country}*\n\n🌄 *Sunrise:* ${d.sunrise[0].slice(11)}\n🌇 *Sunset:* ${d.sunset[0].slice(11)}\n☀️ *Daylight:* ${(d.daylight_duration[0] / 3600).toFixed(1)} hours\n🕒 ${j.timezone}`);
    }),
    api("zipcode", ["postal"], "<country code> <zip> e.g. us 90210", async (ctx) => {
      const [cc, zip] = ctx.args;
      if (!zip) return usage(ctx, "<country code> <zip> e.g. us 90210");
      const j = await fetchJson(`https://api.zippopotam.us/${encodeURIComponent(cc)}/${encodeURIComponent(zip)}`);
      await ctx.reply(`📮 *${j["post code"]}, ${j.country}*\n\n${j.places.map((p) => `• ${p["place name"]}, ${p.state} (${p.latitude}, ${p.longitude})`).join("\n")}`);
    }),
    api("holidays", ["holiday"], "<country code e.g. TZ>", async (ctx, q) => {
      const y = new Date().getFullYear();
      const j = await fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${y}/${encodeURIComponent(q.toUpperCase())}`);
      const today = new Date().toISOString().slice(0, 10);
      const list = j.filter((h) => h.date >= today).slice(0, 12).map((h) => `• ${h.date} — ${h.localName}${h.localName !== h.name ? ` (${h.name})` : ""}`);
      await ctx.reply(`🎉 *UPCOMING HOLIDAYS (${q.toUpperCase()})*\n\n${list.join("\n") || "No more holidays this year"}`);
    }),
    api("xkcd", [], "", async (ctx) => {
      const latest = await fetchJson("https://xkcd.com/info.0.json");
      const n = parseInt(ctx.args[0]) || Math.floor(Math.random() * latest.num) + 1;
      const c = await fetchJson(`https://xkcd.com/${n}/info.0.json`);
      await ctx.send({ image: { url: c.img }, caption: `🖍️ *xkcd #${c.num}: ${c.title}*\n\n${c.alt}` });
    }),
    api("httpcat", ["httpstatus"], "<status code>", async (ctx, q) => {
      const code = parseInt(q);
      if (!code) return usage(ctx, "<status code>");
      const { buffer } = await fetchBuffer(`https://http.cat/${code}.jpg`);
      await ctx.send({ image: buffer, caption: `🐱 HTTP ${code}` });
    }),
    api("color", ["colour", "hex"], "<hex e.g. #25d366>", async (ctx, q) => {
      const hex = q.replace("#", "").trim();
      if (!/^[0-9a-f]{6}$/i.test(hex)) return usage(ctx, "<hex e.g. #25d366>");
      const j = await fetchJson(`https://www.thecolorapi.com/id?hex=${hex}`).catch(() => null);
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const img = await require("sharp")({ create: { width: 400, height: 400, channels: 3, background: { r, g, b } } }).png().toBuffer();
      await ctx.send({ image: img, caption: `🎨 *#${hex.toUpperCase()}*${j?.name?.value ? ` — ${j.name.value}` : ""}\n\n*RGB:* ${r}, ${g}, ${b}${j ? `\n*HSL:* ${j.hsl.value}\n*CMYK:* ${j.cmyk.value}` : ""}` });
    }),
    api("news", ["headlines"], "", async (ctx) => {
      const xml = await fetchText(`https://news.google.com/rss${ctx.text ? `/search?q=${encodeURIComponent(ctx.text)}&` : "?"}hl=en&gl=US&ceid=US:en`);
      const items = [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)].slice(0, 8);
      const list = items.map((m, i) => `*${i + 1}.* ${decodeHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, ""))}\n🔗 ${m[2]}`);
      await ctx.reply(`📰 *NEWS${ctx.text ? `: ${ctx.text}` : ""}*\n\n${list.join("\n\n") || "No news found"}`);
    }),
    api("google", ["search", "gsearch"], "<query>", async (ctx, q) => {
      const html = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`);
      const results = [...html.matchAll(/<a rel="nofollow" class="result__a" href="([^"]+)">([\s\S]*?)<\/a>[\s\S]*?<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)].slice(0, 6);
      const clean = (s) => decodeHtml(s.replace(/<[^>]+>/g, "")).trim();
      const link = (u) => {
        const m = u.match(/uddg=([^&]+)/);
        return m ? decodeURIComponent(m[1]) : u;
      };
      const list = results.map((r, i) => `*${i + 1}. ${clean(r[2])}*\n${cut(clean(r[3]), 200)}\n🔗 ${link(r[1])}`);
      await ctx.reply(`🔎 *SEARCH: ${q}*\n\n${list.join("\n\n") || "No results"}`);
    }),
  ],
};
