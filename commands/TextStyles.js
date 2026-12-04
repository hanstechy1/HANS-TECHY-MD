const crypto = require('crypto');
const fonts = require('../lib/fonts');
const words = t => t.trim().split(/\s+/).filter(Boolean);
const letters='abcdefghijklmnopqrstuvwxyz';
const morseCodes=['.-','-...','-.-.','-..','.','..-.','--.','....','..','.---','-.-','.-..','--','-.','---','.--.','--.-','.-.','...','-','..-','...-','.--','-..-','-.--','--..','-----','.----','..---','...--','....-','.....','-....','--...','---..','----.'];
const morseMap=Object.fromEntries(Array.from(letters+'0123456789').map((ch,i)=>[ch,morseCodes[i]]));
const transforms={
  upside:fonts.upside,vapor:t=>fonts.style(t,'wide'),strike:t=>fonts.combine(t,'\u0336'),underline:t=>fonts.combine(t,'\u0332'),
  mock:t=>Array.from(t).map((ch,i)=>i%2?ch.toUpperCase():ch.toLowerCase()).join(''),clap:t=>words(t).join(' 👏 '),spaced:t=>Array.from(t).join(' '),zalgo:t=>fonts.combine(t,'\u0301\u0323'),
  upper:t=>t.toUpperCase(),lower:t=>t.toLowerCase(),title:t=>t.replace(/\b\w/g,ch=>ch.toUpperCase()),sentence:t=>t.toLowerCase().replace(/(^|[.!?]\s+)\w/g,ch=>ch.toUpperCase()),
  snake:t=>words(t).join('_'),camel:t=>words(t).map((w,i)=>i?w[0].toUpperCase()+w.slice(1).toLowerCase():w.toLowerCase()).join(''),kebab:t=>words(t).join('-').toLowerCase(),slug:t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),
  morse:t=>Array.from(t.toLowerCase()).map(ch=>ch===' '?'/':morseMap[ch]||ch).join(' '),
  unmorse:t=>t.split(' ').map(s=>s===' '? ' ':s==='/'?' ':Object.keys(morseMap).find(k=>morseMap[k]===s)||s).join(''),
  binary:t=>Array.from(Buffer.from(t)).map(n=>n.toString(2).padStart(8,'0')).join(' '),
  unbinary:t=>{if(!/^[01]{8}( [01]{8})*$/.test(t))throw new Error('Use 8-bit bytes separated by spaces.');return Buffer.from(t.split(' ').map(n=>parseInt(n,2))).toString('utf8');},
  unhex:t=>{if(!/^(?:[0-9a-f]{2})+$/i.test(t))throw new Error('Invalid UTF-8 hex bytes.');return Buffer.from(t,'hex').toString('utf8');},
  rot13:t=>t.replace(/[a-z]/gi,ch=>String.fromCharCode(ch.charCodeAt(0)+(ch.toLowerCase()<='m'?13:-13))),
  atbash:t=>t.replace(/[a-z]/gi,ch=>{const v=letters[25-letters.indexOf(ch.toLowerCase())];return ch===ch.toUpperCase()?v.toUpperCase():v;}),
  urlencode:encodeURIComponent,urldecode:decodeURIComponent,ascii:t=>Array.from(t).map(ch=>ch.codePointAt(0)).join(' '),
  unascii:t=>String.fromCodePoint(...t.split(/\s+/).map(n=>{const x=Number(n);if(!Number.isInteger(x)||x<0||x>0x10ffff)throw new Error('Invalid code point.');return x;})),
  leet:t=>t.replace(/[aestoi]/gi,ch=>({a:'4',e:'3',s:'5',t:'7',o:'0',i:'1'})[ch.toLowerCase()]),
  piglatin:t=>words(t).map(w=>/^[aeiou]/i.test(w)?w+'way':w.replace(/^([^aeiou]+)(.*)$/i,'$2$1ay')).join(' '),
  palindrome:t=>{const s=t.toLowerCase().replace(/[^a-z0-9]/g,'');return String(s===Array.from(s).reverse().join(''));},
  anagram:t=>{const [a,b]=t.split('|');if(!b)throw new Error('Use text | comparison.');const f=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'').split('').sort().join('');return String(f(a)===f(b));},
  vowels:t=>String((t.match(/[aeiou]/gi)||[]).length),charcount:t=>String(Array.from(t).length),textstats:t=>`Characters: ${Array.from(t).length}\nWords: ${words(t).length}\nLines: ${t.split('\n').length}`,
  sortwords:t=>words(t).sort().join(' '),uniquewords:t=>[...new Set(words(t))].join(' '),longestword:t=>words(t).sort((a,b)=>b.length-a.length)[0]||'',initials:t=>words(t).map(w=>w[0].toUpperCase()).join(''),
  emojify:t=>t.replace(/\b(love|fire|happy|sad|cat|dog|sun|star|cool)\b/gi,w=>({love:'❤️',fire:'🔥',happy:'😊',sad:'😢',cat:'🐱',dog:'🐶',sun:'☀️',star:'⭐',cool:'😎'})[w.toLowerCase()])
};
for(const name of fonts.names)transforms[name]=t=>fonts.style(t,name);
for(const name of ['md5','sha1','sha256','sha512'])transforms[name]=t=>crypto.createHash(name).update(t).digest('hex');
const commands=Object.entries(transforms).map(([name,fn])=>({name,execute:c=>{if(!c.text)return c.reply(`Usage: ${c.prefix}${c.command} <text>`);if(c.text.length>8000)throw new Error('Text is too long.');return c.reply(fn(c.text));}}));
commands.push({name:'uuid',execute:c=>c.reply(crypto.randomUUID())},{name:'repeat',execute:c=>{const n=Number(c.args[0]);const t=c.args.slice(1).join(' ');if(!Number.isInteger(n)||n<1||n>50||t.length*n>8000)throw new Error('Use count 1-50 and up to 8000 output characters.');return c.reply(t.repeat(n));}},{name:'caesar',execute:c=>{const n=Number(c.args[0]);if(!Number.isInteger(n))throw new Error('Use shift followed by text.');return c.reply(c.args.slice(1).join(' ').replace(/[a-z]/gi,ch=>{const x=letters[((letters.indexOf(ch.toLowerCase())+n)%26+26)%26];return ch===ch.toUpperCase()?x.toUpperCase():x;}));}},{name:'lorem',execute:c=>c.reply('Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.')},{name:'randomnumber',execute:c=>{const [a=0,b=100]=c.args.map(Number);if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<a||b-a>1000000000)throw new Error('Use two integer bounds.');return c.reply(String(crypto.randomInt(a,b+1)));}});
module.exports={category:'TextStyles',commands};
