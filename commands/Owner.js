const config=require('../config');
const {numOf,sysinfo,formatBytes}=require('../lib/utils');
const logs=require('../core/logs');
const storage=require('../core/storage');
const owner=(name,execute,extra={})=>({name,owner:true,execute,...extra});
const toggle=['autoread','autoreact','autotyping','autorecording','alwaysonline','autoviewstatus','autolikestatus','anticall','antidelete','antiviewonce','antibug','autobio','autoreply','maintenance'];
const commands=toggle.map(name=>owner(name,async c=>{if(!['on','off'].includes(c.text))return c.reply(`${name}: ${c.settings[name]?'on':'off'}\nUse on or off.`);c.settings[name]=c.text==='on';c.save(0);if(name==='alwaysonline')await c.sock.sendPresenceUpdate(c.settings[name]?'available':'unavailable');return c.reply(`${name}: ${c.text}`);}));
commands.push(
owner('autosettings',c=>c.reply(toggle.map(k=>`${k}: ${c.settings[k]?'on':'off'}`).join('\n'))),
owner('mode',c=>{if(!['public','private'].includes(c.text))throw new Error('Use public or private.');c.settings.mode=c.text;c.save(0);return c.reply('Mode: '+c.text);},{aliases:['setmode']}),
owner('setname',c=>c.reply(`Bot name is locked: ${config.BOT_NAME}`)),
owner('setfooter',c=>c.reply(`Footer is locked: ${config.FOOTER_TEXT}`)),
owner('setprefix',c=>{if(!c.text||/\s/.test(c.text)||c.text.length>3)throw new Error('Use 1-3 non-space characters.');c.settings.prefix=c.text;c.save(0);return c.reply('Prefix saved.');}),
owner('settheme',c=>{const n=Number(c.text);if(![1,2,3].includes(n))throw new Error('Use 1, 2 or 3.');c.settings.theme=n;c.save(0);return c.reply('Theme saved.');}),
owner('setmenu',c=>{if(c.text==='off')c.settings.menuImage='';else if(/^https:\/\/\S+$/.test(c.text))c.settings.menuImage=c.text;else throw new Error('Use an HTTPS image URL or off.');c.save(0);return c.reply('Menu image saved.');}),
owner('setpp',async c=>{const m=await c.getMedia(['image']);if(!m)throw new Error('Reply to an image.');await c.sock.updateProfilePicture(c.botJid,m.buffer);return c.reply('Picture updated.');}),
owner('setbio',async c=>{if(!c.text||c.text.length>139)throw new Error('Use 1-139 characters.');await c.sock.updateProfileStatus(c.text);return c.reply('Bio updated.');}),
owner('setautobio',c=>{c.settings.bioText=c.text.slice(0,139);c.settings.autobio=true;c.save(0);return c.reply('Auto bio saved.');}),
owner('statusemoji',c=>{if(!c.text||c.text.length>16)throw new Error('Provide one emoji.');c.settings.statusemoji=c.text;c.save(0);return c.reply('Status emoji saved.');}),
owner('setautoreply',c=>{const [k,...v]=c.text.split('|');if(!k?.trim()||!v.join('|').trim())throw new Error('Use trigger | response.');c.settings.replies[k.trim().toLowerCase()]=v.join('|').trim();c.settings.autoreply=true;c.save(0);return c.reply('Auto reply saved.');}),
owner('listsudo',c=>c.reply(c.settings.sudo.join('\n')||'No sudo users.')),
owner('blocklist',async c=>c.reply((await c.sock.fetchBlocklist()).join('\n')||'No blocked users.')),
owner('groups',async c=>{const all=await c.sock.groupFetchAllParticipating();return c.reply(Object.values(all).map(g=>`${g.subject}: ${g.id}`).join('\n')||'No groups.');}),
owner('join',async c=>{const m=c.text.match(/^https:\/\/chat\.whatsapp\.com\/([a-z0-9]+)$/i);if(!m)throw new Error('Provide a WhatsApp group invite link.');return c.reply('Joined: '+await c.sock.groupAcceptInvite(m[1]));}),
owner('autojoin',async c=>{const done=await require('../core/events').autoJoin(c.sock);return c.reply(done.length?'Joined: '+done.join(', '):'No configured destination joined. Check channel/group configuration.');}),
owner('backup',async c=>{require('../core/database').flush();await storage.sync(c.sessionId);return c.reply('This session was saved to its vault.');}),
owner('restore',async c=>{if(!storage.isLinked(c.sessionId))throw new Error('No registered session is available.');await c.reply('Reconnecting saved session.');return require('../core/sessionManager').restart(c.sessionId);}),
owner('restart',async c=>{await c.reply('Reconnecting your bot.');return require('../core/sessionManager').restart(c.sessionId);}),
owner('shutdown',async c=>{await storage.sync(c.sessionId);await c.reply('Your bot is stopping. Restart it from the server.');return require('../core/sessionManager').stop(c.sessionId);}),
owner('stopall',c=>c.reply('Cross-user control is disabled. Use shutdown to stop your own bot.')),
owner('logs',c=>c.reply(logs.get(c.sessionId).join('\n')||'No logs.')),
owner('stats',c=>{const s=sysinfo();return c.reply(`Commands: ${c.settings.stats.commands}\nMessages: ${c.settings.stats.messages}\nRAM: ${formatBytes(s.rss)}`);}),
owner('tostatus',async c=>{if(!c.text)throw new Error('Provide status text.');return c.sock.sendMessage('status@broadcast',{text:require('../lib/utils').footer(c.text)},{statusJidList:[c.botJid,...c.settings.contacts]});}),
owner('broadcast',c=>c.reply('Unsolicited bulk messaging is disabled. Send messages to individual consenting contacts.')),
owner('setlanguage',c=>c.reply('Command language is English.'))
);
for(const [name,field,remove] of [['addsudo','sudo',false],['delsudo','sudo',true],['banuser','banned',false],['unbanuser','banned',true]])commands.push(owner(name,c=>{const j=c.target();if(!j)throw new Error('Provide a user number.');const n=numOf(j);c.settings[field]=c.settings[field].filter(x=>x!==n);if(!remove)c.settings[field].push(n);c.save(0);return c.reply('User list updated.');}));
for(const [name,action] of [['block','block'],['unblock','unblock']])commands.push(owner(name,async c=>{const j=c.target();if(!j)throw new Error('Provide a user number.');await c.sock.updateBlockStatus(j,action);return c.reply(`User ${action}ed.`);}));
for(const name of ['spam','spin','tornado','stopspam','stopspin','stoptornado'])commands.push(owner(name,c=>c.reply('Spam and message flooding are disabled.')));
for(const name of ['scamcheck','scamshield','safestatus','otpguard','flaguser','reportwa'])commands.push(owner(name,c=>c.reply('No automated scam or account verdict is available. Never share verification codes; use WhatsApp Block or Report for suspicious accounts.')));
module.exports={category:'Owner',commands};
