const {numOf,parseDuration}=require('../lib/utils');
const db=require('../core/database');
const store=require('../core/messageStore');
const moderation=require('../core/moderation');
const needTarget=c=>{const j=c.target();if(!j)throw new Error('Mention or reply to a member, or provide their number.');return j;};
const save=c=>{moderation.log(c.gs,`${c.senderNum}: ${c.command}`);c.save(0);};
const cmd=(name,fn,extra={})=>({name,group:true,admin:true,...extra,execute:fn});
const toggles=['antibadword','antispam','antiflood','antibot','antitag','antigroupmention','welcome','goodbye'];
const commands=toggles.map(name=>cmd(name,c=>{const v=c.text.toLowerCase();if(!['on','off'].includes(v))return c.reply(`${name}: ${c.gs[name]?'on':'off'}\nUse on or off.`);c.gs[name]=v==='on';save(c);return c.reply(`${name}: ${v}`);}));
for(const [name,action] of [['add','add'],['kick','remove'],['promote','promote'],['demote','demote']])commands.push(cmd(name,async c=>{const j=needTarget(c);if(['remove','demote'].includes(action)&&[c.botJid,c.botLid,c.meta?.owner].includes(j))throw new Error('Cannot target the bot or group owner.');const r=await c.sock.groupParticipantsUpdate(c.from,[j],action);save(c);return c.reply(JSON.stringify(r));},{botAdmin:true}));
for(const [name,setting] of [['mute','announcement'],['unmute','not_announcement'],['lockinfo','locked'],['unlockinfo','unlocked'],['lock','announcement'],['unlock','not_announcement']])commands.push(cmd(name,async c=>{await c.sock.groupSettingUpdate(c.from,setting);save(c);return c.reply('Group settings updated.');},{botAdmin:true}));
for(const [name,key] of [['setwelcome','welcomeText'],['setgoodbye','goodbyeText'],['setrules','rules']])commands.push(cmd(name,c=>{if(!c.text)throw new Error('Provide text.');c.gs[key]=c.text.slice(0,4000);save(c);return c.reply('Saved.');}));
commands.push(
cmd('setgname',async c=>{if(!c.text||c.text.length>100)throw new Error('Use a name up to 100 characters.');await c.sock.groupUpdateSubject(c.from,c.text);await c.refreshMeta();return c.reply('Group name updated.');},{botAdmin:true}),
cmd('setgdesc',async c=>{await c.sock.groupUpdateDescription(c.from,c.text.slice(0,2000));await c.refreshMeta();return c.reply('Description updated.');},{botAdmin:true}),
cmd('setgpp',async c=>{const m=await c.getMedia(['image']);if(!m)throw new Error('Send or reply to an image.');await c.sock.updateProfilePicture(c.from,m.buffer);return c.reply('Group picture updated.');},{botAdmin:true}),
cmd('grouplink',async c=>c.reply('https://chat.whatsapp.com/'+await c.sock.groupInviteCode(c.from)),{aliases:['link','invite'],botAdmin:true}),
cmd('revoke',async c=>c.reply('New invite: https://chat.whatsapp.com/'+await c.sock.groupRevokeInvite(c.from)),{botAdmin:true}),
cmd('leave',async c=>{if(c.text!=='confirm')return c.reply('Use leave confirm.');await c.reply('Leaving group.');return c.sock.groupLeave(c.from);},{owner:true}),
cmd('delete',async c=>{if(!c.quoted)throw new Error('Reply to a message.');return c.send({delete:c.quoted.key});},{aliases:['del'],botAdmin:true}),
cmd('clear',async c=>{const keys=store.getSent(c.sessionId,c.from).slice(-30);for(const key of keys)await c.sock.sendMessage(c.from,{delete:key});store.clearSent(c.sessionId,c.from);return c.reply(`${keys.length} bot messages deleted.`);},{owner:true}),
cmd('pin',c=>{if(!c.quoted)throw new Error('Reply to a message.');return c.send({pin:{type:1,time:86400,key:c.quoted.key}});},{botAdmin:true}),
cmd('unpin',c=>{if(!c.quoted)throw new Error('Reply to a pinned message.');return c.send({pin:{type:0,time:0,key:c.quoted.key}});},{botAdmin:true}),
cmd('disappear',async c=>{const h=Number(c.text);if(![0,24,168,2160].includes(h))throw new Error('Use 0, 24, 168 or 2160 hours.');await c.send({disappearingMessagesInChat:h*3600});return c.reply('Disappearing-message timer updated.');},{botAdmin:true}),
cmd('antilink',c=>{if(!['off','on','delete','warn','kick'].includes(c.text))return c.reply(`antilink: ${c.gs.antilink}\nUse off, on, delete, warn or kick.`);c.gs.antilink=c.text;save(c);return c.reply('Saved.');}),
cmd('filter',c=>{const [key,...rest]=c.text.split('|');const value=rest.join('|').trim();if(!key?.trim()||!value)throw new Error('Use trigger | reply.');c.gs.filters[key.trim().toLowerCase()]=value;save(c);return c.reply('Filter saved.');}),
cmd('unfilter',c=>{delete c.gs.filters[c.text.toLowerCase()];save(c);return c.reply('Filter removed.');}),
cmd('warn',async c=>{const j=needTarget(c);const n=(c.gs.warns[j]||0)+1;c.gs.warns[j]=n;if(n>=c.gs.warnLimit){await c.sock.groupParticipantsUpdate(c.from,[j],'remove');delete c.gs.warns[j];}save(c);return c.reply(`@${numOf(j)}: ${n}/${c.gs.warnLimit} warnings${n>=c.gs.warnLimit?' — removed':''}`,{mentions:[j]});},{botAdmin:true}),
cmd('warnings',c=>{const j=c.target();return c.reply(j?`${numOf(j)}: ${c.gs.warns[j]||0}`:Object.entries(c.gs.warns).map(([u,n])=>`${numOf(u)}: ${n}`).join('\n')||'No warnings.');}),
cmd('resetwarn',c=>{delete c.gs.warns[needTarget(c)];save(c);return c.reply('Warnings reset.');}),
cmd('clearwarns',c=>{c.gs.warns={};save(c);return c.reply('All warnings cleared.');}),
cmd('modlogs',c=>c.reply(c.gs.modlogs.join('\n')||'No moderation logs.')),
cmd('rules',c=>c.reply(c.gs.rules||'No rules set.'),{admin:false}),
cmd('groupinfo',async c=>{const m=await c.refreshMeta();return c.reply(`${m.subject}\nID: ${m.id}\nMembers: ${m.participants.length}\n${m.desc||''}`);},{admin:false}),
cmd('members',c=>c.reply(c.meta.participants.map(p=>'@'+numOf(p.id)).join('\n'),{mentions:c.meta.participants.map(p=>p.id)}),{aliases:['tagmembers'],admin:false}),
cmd('admins',c=>{const ids=c.meta.participants.filter(p=>p.admin).map(p=>p.id);return c.reply(ids.map(j=>'@'+numOf(j)).join('\n'),{mentions:ids});},{admin:false}),
cmd('tagadmins',c=>{const ids=c.meta.participants.filter(p=>p.admin).map(p=>p.id);return c.reply(c.text||'Group admins',{mentions:ids});},{aliases:['tagadmin']}),
cmd('tagall',c=>{const ids=c.meta.participants.map(p=>p.id);return c.reply((c.text||'Group members')+'\n'+ids.map(j=>'@'+numOf(j)).join(' '),{mentions:ids});}),
cmd('hidetag',c=>c.reply(c.text||'📢',{mentions:c.meta.participants.map(p=>p.id)})),
cmd('afk',c=>{c.settings.afk[c.participant||c.sender]={since:Date.now(),reason:c.text};c.save(0);return c.reply('AFK status saved.');},{group:false,admin:false}),
cmd('top',c=>c.reply(Object.entries(c.gs.activity).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([j,n],i)=>`${i+1}. ${numOf(j)} — ${n}`).join('\n')||'No activity yet.'),{admin:false}),
cmd('online',c=>c.reply('WhatsApp does not provide a reliable full online-member list.'),{admin:false}),
cmd('report',c=>c.reply('Report a message from WhatsApp by selecting it and choosing Report.'),{admin:false}),
cmd('vote',c=>c.reply('Vote by selecting an option in the WhatsApp poll.'),{admin:false}),
cmd('approve',async c=>{const requests=await c.sock.groupRequestParticipantsList(c.from);if(!c.text)return c.reply(JSON.stringify(requests));const j=needTarget(c);const r=await c.sock.groupRequestParticipantsUpdate(c.from,[j],'approve');return c.reply(JSON.stringify(r));},{botAdmin:true}),
cmd('kickall',c=>c.reply('Mass removal is disabled. Use kick for a specific member.'),{owner:true})
);
for(const [name,field,remove] of [['ban','banned',false],['unban','banned',true],['whitelist','whitelist',false],['blacklist','blacklist',false]])commands.push(cmd(name,c=>{const j=needTarget(c);const off=remove||c.args.includes('off');c.gs[field]=c.gs[field].filter(x=>x!==j);if(!off)c.gs[field].push(j);save(c);return c.reply('Member list updated.');}));
for(const [name,field] of [['closetime','closeAt'],['opentime','openAt']])commands.push(cmd(name,c=>{if(c.text==='off')c.gs[field]=0;else {const ms=parseDuration(c.text);if(ms<1000||ms>30*86400000)throw new Error('Use a duration from 1s to 30d, or off.');c.gs[field]=Date.now()+ms;}save(c);return c.reply('Schedule saved.');},{botAdmin:true}));
module.exports={category:'Group',commands};
