const math=require('mathjs');
const {fetchJson,nowTz,parseDuration}=require('../lib/utils');
const config=require('../config');
const date=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))throw new Error('Use YYYY-MM-DD.');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw new Error('Invalid date.');return d;};
const commands=[
 {name:'time',aliases:['date','today'],execute:c=>c.reply(nowTz())},
 {name:'worldtime',execute:c=>c.reply(new Date().toLocaleString('en-GB',{timeZone:c.text||config.TIMEZONE}))},
 {name:'translate',execute:async c=>{const [lang,...text]=c.args;if(!lang||!text.length)return c.reply('Usage: translate <language code> <text>');const j=await fetchJson(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.join(' '))}&langpair=autodetect|${encodeURIComponent(lang)}`);if(j.responseStatus!==200)throw new Error(j.responseDetails||'Translation unavailable');return c.reply(j.responseData.translatedText);}},
 {name:'currency',execute:async c=>{const [amount,from,to]=c.args;const n=Number(amount);if(!Number.isFinite(n)||! /^[a-z]{3}$/i.test(from||'')||! /^[a-z]{3}$/i.test(to||''))throw new Error('Use amount FROM TO, e.g. 10 USD TZS.');const j=await fetchJson(`https://open.er-api.com/v6/latest/${from.toUpperCase()}`);const rate=j.rates?.[to.toUpperCase()];if(!rate)throw new Error('Currency unavailable');return c.reply(`${n} ${from.toUpperCase()} = ${(n*rate).toFixed(2)} ${to.toUpperCase()}\nUpdated: ${j.time_last_update_utc}`);}},
 {name:'unitconvert',execute:c=>{const [input,output]=c.text.split(/\s+to\s+/i);if(!output||input.length>100||output.length>30)throw new Error('Use 10 km to m.');return c.reply(math.unit(input).to(output).toString());}},
 {name:'count',execute:c=>c.reply(`Characters: ${Array.from(c.text).length}\nWords: ${c.text.trim()?c.text.trim().split(/\s+/).length:0}`)},
 {name:'poll',group:true,execute:c=>{const [name,...values]=c.text.split('|').map(s=>s.trim());if(!name||values.length<2||values.length>12||values.some(v=>!v)||new Set(values).size!==values.length)throw new Error('Use question | choice 1 | choice 2 (2-12 distinct choices).');return c.send({poll:{name,values,selectableCount:1}});}},
 {name:'reminder',aliases:['timer'],execute:c=>{const ms=parseDuration(c.args[0]);if(ms<1000||ms>365*86400000)throw new Error('Use a duration from 1s to 365d followed by a message.');if(c.settings.reminders.length>=100)throw new Error('Reminder limit reached.');const text=c.args.slice(1).join(' ')||'Timer finished.';c.settings.reminders.push({at:Date.now()+ms,jid:c.from,user:c.participant||c.sender,text});c.save(0);return c.reply('Reminder saved. Delivery requires a connected bot.');}},
 {name:'reminders',execute:c=>c.reply(c.settings.reminders.filter(r=>r.user===(c.participant||c.sender)).map(r=>`${new Date(r.at).toISOString()} — ${r.text}`).join('\n')||'No reminders.')},
 {name:'age',execute:c=>{const d=date(c.args[0]);const now=new Date();if(d>now)throw new Error('Birth date is in the future.');let years=now.getUTCFullYear()-d.getUTCFullYear();if(now.getUTCMonth()<d.getUTCMonth()||(now.getUTCMonth()===d.getUTCMonth()&&now.getUTCDate()<d.getUTCDate()))years--;return c.reply(`${years} years`);}},
 {name:'dayofweek',execute:c=>c.reply(date(c.text).toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'}))},
 {name:'leapyear',execute:c=>{const y=Number(c.text);if(!Number.isInteger(y)||y<1)throw new Error('Use a positive year.');return c.reply(String(y%4===0&&(y%100!==0||y%400===0)));}},
 {name:'daysbetween',execute:c=>c.reply(`${Math.abs(date(c.args[1])-date(c.args[0]))/86400000} days`)},
 {name:'countdown',execute:c=>c.reply(`${Math.ceil((date(c.text)-Date.now())/86400000)} days`)},
 {name:'newyear',execute:c=>c.reply(`${Math.ceil((Date.UTC(new Date().getUTCFullYear()+1,0,1)-Date.now())/86400000)} days until New Year`)},
 {name:'zodiac',execute:c=>{const d=date(c.text);const names=['Capricorn','Aquarius','Pisces','Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn'];const cuts=[20,19,21,20,21,21,23,23,23,23,22,22];const m=d.getUTCMonth();return c.reply(names[m+(d.getUTCDate()>=cuts[m]?1:0)]);}},
 {name:'bancheck',execute:async c=>{const target=c.target();if(!target)throw new Error('Provide a number.');const r=await c.sock.onWhatsApp(target);return c.reply(r?.[0]?.exists?'Number is registered on WhatsApp. This does not establish ban status.':'Number is not registered or cannot be checked.');}},
 {name:'numberfact',execute:async c=>{const n=Number(c.text);if(!Number.isSafeInteger(n))throw new Error('Use an integer.');const j=await fetchJson(`http://numbersapi.com/${n}?json`);return c.reply(j.text);}}
];
module.exports={category:'Utilities',commands};
