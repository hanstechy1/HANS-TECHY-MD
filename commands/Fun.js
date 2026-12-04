const {pick,hashPercent,fetchJson}=require('../lib/utils');
const prompts={
 joke:['Why did the computer get cold? It left its Windows open.','Why do programmers prefer dark mode? Light attracts bugs.'],
 quote:['It always seems impossible until it is done. — Nelson Mandela','The journey of a thousand miles begins with one step. — Lao Tzu'],
 fact:['Octopuses have three hearts.','A day on Venus is longer than a year on Venus.'],
 truth:['What is something you changed your mind about?','What is your proudest moment?'],dare:['Send a kind message to a friend.','Do ten squats.'],
 wouldyourather:['Would you rather explore the ocean or space?','Would you rather learn every language or play every instrument?'],
 compliment:['You make the world a little brighter.','Your curiosity is a strength.'],roast:['Your Wi-Fi has more connections than your jokes.','Your loading screen has a loading screen.'],
 advice:['Rest before you burn out.','Focus on what you can control.'],pickup:['Are you a keyboard? Because you are my type.'],fortune:['A small step today can open a new path.'],
 neverhaveiever:['Never have I ever missed a flight.','Never have I ever sung in public.'],thisorthat:['Tea or coffee?','Beach or mountains?'],
 tonguetwister:['She sells seashells by the seashore.'],proverb:['A stitch in time saves nine.'],affirmation:['I can learn, grow, and try again.'],motivate:['Start small. Keep going.'],
 character:['The explorer','The strategist','The storyteller','The peacemaker'],nickname:['Captain Spark','Pixel Pioneer','Sunshine','The Navigator'],wish:['May your next step bring you closer to your goal.'],horoscope:['For entertainment: take time to listen today.'],
 '8ball':['Yes.','No.','Ask again later.','Very likely.','Uncertain.']
};
const commands=Object.entries(prompts).map(([name,list])=>({name,execute:c=>c.reply(pick(list))}));
for(const name of ['ship','love','compatibility'])commands.push({name,execute:c=>{const [a,b]=c.text.split('|');if(!a||!b)throw new Error('Use name | other name.');return c.reply(`For entertainment: ${a.trim()} + ${b.trim()} = ${hashPercent(a,b)}%`);}});
for(const name of ['rate','luck','iq'])commands.push({name,execute:c=>c.reply(`For entertainment: ${c.text||c.pushName}: ${name==='iq'?80+hashPercent(c.text||c.sender, name):hashPercent(c.text||c.sender,name)}${name==='iq'?'':'%'}`)});
commands.push({name:'coinflip',execute:c=>c.reply(pick(['Heads','Tails']))},{name:'dice',aliases:['roll'],execute:c=>{const sides=Number(c.args[0]||6);if(!Number.isInteger(sides)||sides<2||sides>1000)throw new Error('Use 2-1000 sides.');return c.reply(String(1+Math.floor(Math.random()*sides)));}},{name:'choose',execute:c=>{const opts=c.text.split('|').map(s=>s.trim()).filter(Boolean);if(opts.length<2)throw new Error('Use choice | another choice.');return c.reply(pick(opts));}},
{name:'dadjoke',execute:async c=>{const j=await fetchJson('https://icanhazdadjoke.com/');return c.reply(j.joke);}},
{name:'chuck',execute:async c=>{const j=await fetchJson('https://api.chucknorris.io/jokes/random');return c.reply(j.value);}},
{name:'kanye',execute:async c=>{const j=await fetchJson('https://api.kanye.rest/');return c.reply(j.quote);}},
{name:'catfact',execute:async c=>{const j=await fetchJson('https://catfact.ninja/fact');return c.reply(j.fact);}},
{name:'dog',execute:async c=>{const j=await fetchJson('https://dog.ceo/api/breeds/image/random');return c.send({image:{url:j.message},caption:'🐶'});}},
{name:'cat',execute:c=>c.send({image:{url:'https://cataas.com/cat'},caption:'🐱'})},
{name:'meme',execute:async c=>{const j=await fetchJson('https://meme-api.com/gimme/wholesomememes');if(j.nsfw||!j.url)throw new Error('Safe meme unavailable.');return c.send({image:{url:j.url},caption:j.title});}});
module.exports={category:'Fun',commands};
