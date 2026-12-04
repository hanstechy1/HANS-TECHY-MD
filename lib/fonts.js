const UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOW = "abcdefghijklmnopqrstuvwxyz";
const DIG = "0123456789";
const cp = String.fromCodePoint;

function offset(upper, lower, digits, extra = {}) {
  const map = {};
  for (let i = 0; i < 26; i++) {
    if (upper != null) map[UP[i]] = cp(upper + i);
    if (lower != null) map[LOW[i]] = cp(lower + i);
  }
  if (digits != null) for (let i = 0; i < 10; i++) map[DIG[i]] = cp(digits + i);
  return Object.assign(map, extra);
}

function fromString(chars, lowerToo = true) {
  const arr = Array.from(chars);
  const map = {};
  for (let i = 0; i < 26; i++) {
    map[UP[i]] = arr[i];
    if (lowerToo) map[LOW[i]] = arr[i];
  }
  return map;
}

const bubbleDigits = { 0: "⓪" };
for (let i = 1; i <= 9; i++) bubbleDigits[String(i)] = cp(0x2460 + i - 1);

const maps = {
  bold: offset(0x1d400, 0x1d41a, 0x1d7ce),
  italic: offset(0x1d434, 0x1d44e, null, { h: "ℎ" }),
  bolditalic: offset(0x1d468, 0x1d482, 0x1d7ce),
  script: offset(0x1d49c, 0x1d4b6, null, { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" }),
  fraktur: offset(0x1d504, 0x1d51e, null, { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }),
  mono: offset(0x1d670, 0x1d68a, 0x1d7f6),
  sans: offset(0x1d5a0, 0x1d5ba, 0x1d7e2),
  sansbold: offset(0x1d5d4, 0x1d5ee, 0x1d7ec),
  sansitalic: offset(0x1d608, 0x1d622),
  double: offset(0x1d538, 0x1d552, 0x1d7d8, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }),
  bubble: Object.assign(offset(0x24b6, 0x24d0), bubbleDigits),
  squared: offset(0x1f130, 0x1f130),
  blacksquare: offset(0x1f170, 0x1f170),
  wide: offset(0xff21, 0xff41, 0xff10, { " ": "　" }),
  smallcaps: fromString("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ"),
};

const upsideMap = (() => {
  const m = {};
  const lo = Array.from("ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz");
  const up = Array.from("∀ꓭƆꓷƎℲ⅁HIſꓘ˥WNOԀῸꓤS⊥∩ΛMX⅄Z");
  for (let i = 0; i < 26; i++) {
    m[LOW[i]] = lo[i];
    m[UP[i]] = up[i];
  }
  Object.assign(m, { 1: "Ɩ", 2: "ᄅ", 3: "Ɛ", 4: "ㄣ", 5: "ϛ", 6: "9", 7: "ㄥ", 8: "8", 9: "6", 0: "0", ".": "˙", ",": "'", "?": "¿", "!": "¡", "'": ",", "(": ")", ")": "(" });
  return m;
})();

const style = (text, name) => Array.from(String(text)).map((ch) => maps[name]?.[ch] ?? ch).join("");
const upside = (text) => Array.from(String(text)).map((ch) => upsideMap[ch] ?? ch).reverse().join("");
const combine = (text, mark) => Array.from(String(text)).map((ch) => (ch === " " ? ch : ch + mark)).join("");

module.exports = { maps, style, upside, combine, names: Object.keys(maps) };
