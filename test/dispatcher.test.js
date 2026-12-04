const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {root,context,db}=require('./helpers');
const dispatcher=require('../src/core/dispatcher');
const events=require('../src/core/events');
const tick=()=>new Promise(r=>setTimeout(r,30));
after(()=>{db.flush();fs.rmSync(root,{recursive:true,force:true});});
async function message(sock,id,from,text,fromMe=false){await dispatcher.handle(sock,{key:{id:'m-'+Math.random(),remoteJid:from,fromMe},message:{conversation:text},pushName:'Test user',messageTimestamp:Math.floor(Date.now()/1000)},id,'notify');await tick();}
test('owner command travels through dispatcher and reads back from saved state',async()=>{const id='255700000200';const {c,messages}=context('',id);await message(c.sock,id,id+'@s.whatsapp.net','.setprefix !',true);assert.equal(db.get(id).prefix,'!');await message(c.sock,id,id+'@s.whatsapp.net','!calculator 2+3',true);assert.ok(messages.some(m=>m.text?.startsWith('5\n')));});
test('non-owner cannot change owner settings',async()=>{const id='255700000201';const {c,messages}=context('',id);await message(c.sock,id,'255700000999@s.whatsapp.net','.setprefix !');assert.equal(db.get(id).prefix,'');assert.equal(messages.length,1);});
test('private mode blocks commands from non-owner',async()=>{const id='255700000202';const {c,messages}=context('',id);db.get(id).mode='private';await message(c.sock,id,'255700000999@s.whatsapp.net','.calculator 2+3');assert.equal(messages.length,0);assert.equal(db.get(id).stats.commands,0);});
test('owner command only changes its own session',async()=>{const a=context('','255700000203'),b=context('','255700000204');await message(a.c.sock,a.c.sessionId,a.c.botJid,'.autoread on',true);assert.equal(a.c.settings.autoread,true);assert.equal(b.c.settings.autoread,false);});
test('failed channel follow is not marked joined',async()=>{const {c}=context('','255700000205');c.settings.joined=false;await events.onOpen(c.sock,c.sessionId);assert.equal(c.settings.joined,false);});
test('non-admin cannot kick group members',async()=>{const id='255700000206';const {c,calls,messages}=context('',id);c.sock.groupMetadata=async()=>({id:'group@g.us',subject:'Test',participants:[{id:c.botJid,admin:'admin'},{id:'255700000999@s.whatsapp.net'}]});await dispatcher.handle(c.sock,{key:{id:'permission-case',remoteJid:'group@g.us',participant:'255700000999@s.whatsapp.net'},message:{conversation:'.kick 255700000998'},messageTimestamp:Math.floor(Date.now()/1000)},id,'notify');await tick();assert.equal(calls.filter(x=>x[0]==='groupParticipantsUpdate').length,0);assert.equal(messages.length,1);});
