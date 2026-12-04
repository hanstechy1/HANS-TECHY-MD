const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'hans-test-'));
for(const [key,name] of [['SESSIONS_DIR','sessions'],['VAULT_DIR','vault'],['BACKUP_DIR','backups'],['DATA_DIR','data']])process.env[key]=path.join(root,name);
process.env['COOLDOWN_MS']='0';
const db=require('../src/core/database');
require('../src/core/storage');
function context(text='',id='255700000001'){
 const messages=[],calls=[];
 const sock=new Proxy({sessionId:id,__sent:new Set(),user:{id:id+'@s.whatsapp.net',name:'Test owner'},sendMessage:async (jid,content)=>{messages.push(content);return {key:{id:'sent-'+messages.length,remoteJid:jid,fromMe:true}};}},{get:(target,key)=>key in target?target[key]:async (...args)=>{calls.push([key,...args]);if(key==='groupMetadata')return {id:'g@g.us',subject:'Test group',participants:[{id:id+'@s.whatsapp.net',admin:'admin'}]};if(key==='groupParticipantsUpdate')return [{status:'200'}];if(key==='groupInviteCode')return 'testinvite';if(key==='fetchBlocklist')return [];return [];}});
 const c={sock,m:{key:{id:'test-message',remoteJid:'g@g.us'},message:{conversation:text}},from:'g@g.us',sender:id+'@s.whatsapp.net',senderNum:id,pushName:'Test owner',botJid:id+'@s.whatsapp.net',participant:id+'@s.whatsapp.net',sessionId:id,prefix:'.',args:text?text.split(/\s+/):[],text,command:'',settings:db.get(id),gs:db.group(id,'g@g.us'),isOwner:true,isAdmin:true,isBotAdmin:true,isGroup:true,mentioned:[],meta:{id:'g@g.us',subject:'Test group',participants:[{id:id+'@s.whatsapp.net',admin:'admin'},{id:'255700000002@s.whatsapp.net'}]},reply:async t=>{messages.push({text:String(t)});},send:async content=>{messages.push(content);return {key:{id:'sent'}};},react:async()=>{},save:()=>{},target:()=>c.mentioned[0]||null,getMedia:async()=>null,refreshMeta:async()=>c.meta};
 return {c,messages,calls};
}
module.exports={root,context,db};
