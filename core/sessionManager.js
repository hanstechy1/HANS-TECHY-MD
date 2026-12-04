const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const config = require('../config');
const storage = require('./storage');
const db = require('./database');
const store = require('./messageStore');
const groupCache = require('./groupCache');
const events = require('./events');

function createManager(options = {}) {
  const wa=options.baileys||baileys, disk=options.storage||storage, settings=options.db||db, hooks=options.events||events;
  const logger=pino({level:'silent'}), sockets=new Map(), retries=new Map(), stopped=new Set(), starting=new Map(), pairing=new Map(), retryTimers=new Map(), writes=new Set();
  let version,versionAt=0;
  const registered=s=>!!(s?.authState?.creds?.registered||s?.authState?.creds?.me);
  const track=p=>{writes.add(p);p.finally(()=>writes.delete(p)).catch(()=>{});return p;};
  async function getVersion(){if(!version||Date.now()-versionAt>21600000){try{version=(await wa.fetchLatestBaileysVersion()).version;versionAt=Date.now();}catch{}}return version;}
  async function startSocket(id,pair){
    stopped.delete(id);clearTimeout(retryTimers.get(id));retryTimers.delete(id);
    const old=sockets.get(id);if(old){old.__replaced=true;old.__online=false;old.end(undefined);sockets.delete(id);}
    const {state,saveCreds}=await wa.useMultiFileAuthState(disk.sessionPath(id));
    const keys=wa.makeCacheableSignalKeyStore(state.keys,logger);
    const sock=wa.default({version:await getVersion(),logger,browser:wa.Browsers.ubuntu('Chrome'),auth:{creds:state.creds,keys:{get:keys.get.bind(keys),set:async data=>{await track(keys.set(data));disk.scheduleSync(id);}}},markOnlineOnConnect:settings.get(id).alwaysonline,syncFullHistory:false,keepAliveIntervalMs:20000,connectTimeoutMs:60000,defaultQueryTimeoutMs:60000,getMessage:async key=>store.get(id,key.id)?.message,cachedGroupMetadata:async jid=>groupCache.peek(jid,id)});
    sock.sessionId=id;sock.__online=false;sockets.set(id,sock);hooks.bind(sock,id);
    let credentialWrite=Promise.resolve();
    sock.ev.on('creds.update',()=>{credentialWrite=credentialWrite.then(saveCreds).then(()=>disk.sync(id));track(credentialWrite).catch(e=>console.error('[Session] save failed',e.message));});
    let requested=false;
    sock.ev.on('connection.update',u=>{track((async()=>{
      if(sock.__replaced)return;
      if(u.qr&&pair&&!requested&&!registered(sock)){requested=true;try{pair.resolve(await sock.requestPairingCode(pair.number));}catch(e){pair.reject(e);}}
      if(u.connection==='open') {sock.__online=true;retries.delete(id);await credentialWrite;await disk.sync(id);await hooks.onOpen(sock,id);}
      if(u.connection==='close') {
        sock.__online=false;if(sockets.get(id)===sock)sockets.delete(id);if(stopped.has(id))return;
        const code=u.lastDisconnect?.error?.output?.statusCode;
        if(code===wa.DisconnectReason.loggedOut||code===403){await disk.remove(id);settings.remove(id);store.remove(id);return;}
        if(!registered(sock)&&code!==wa.DisconnectReason.restartRequired){if(pair&&!requested)pair.reject(new Error('Could not reach WhatsApp. Try again.'));await disk.remove(id);return;}
        const n=(retries.get(id)||0)+1;retries.set(id,n);
        const delay=code===wa.DisconnectReason.restartRequired?300:Math.min(60000,2000*n);
        retryTimers.set(id,setTimeout(()=>{retryTimers.delete(id);if(!stopped.has(id)&&!sockets.has(id))start(id).catch(e=>console.error('[Session] restart failed',e.message));},delay));
      }
    })()).catch(e=>console.error('[Session] event failed',e.message));});
    return sock;
  }
  function start(id,pair=null){if(starting.has(id))return starting.get(id);const p=startSocket(id,pair);starting.set(id,p);p.finally(()=>starting.delete(id)).catch(()=>{});return p;}
  async function requestPairing(phone){
    const number=String(phone||'').replace(/\D/g,'');if(number.length<10||number.length>15)throw new Error('Use country code and a 10-15 digit phone number.');
    if(registered(sockets.get(number))||disk.isLinked(number)){if(!sockets.has(number))await start(number);return {status:sockets.get(number)?.__online?'connected':'reconnecting'};}
    if(pairing.has(number))return pairing.get(number);
    if(new Set([...sockets.keys(),...starting.keys(),...pairing.keys()]).size>=config.MAX_SESSIONS)throw new Error('Server is full.');
    const job=(async()=>{
      stop(number);await flush();await disk.remove(number);settings.remove(number);
      let timer;
      try {
        const code=await new Promise((resolve,reject)=>{
          const finish=fn=>value=>{clearTimeout(timer);fn(value);};
          timer=setTimeout(()=>reject(new Error('Pairing timed out. Try again.')),options.pairTimeout||60000);
          start(number,{number,resolve:finish(resolve),reject:finish(reject)}).catch(finish(reject));
        });
        const text=String(code);if(!/^[A-Z0-9]{8}$/i.test(text))throw new Error('WhatsApp returned an invalid pairing code.');
        return {status:'pairing',code:text.slice(0,4)+'-'+text.slice(4)};
      }catch(e){stop(number);await disk.remove(number);throw e;}finally{clearTimeout(timer);}
    })();
    pairing.set(number,job);job.finally(()=>pairing.delete(number)).catch(()=>{});return job;
  }
  async function restoreAll(){await disk.restoreFromDb();await settings.loadFromDb();disk.recoverFromVault();const ids=disk.list();for(const id of ids)await start(id);return ids.length;}
  function stop(id){stopped.add(id);clearTimeout(retryTimers.get(id));retryTimers.delete(id);const s=sockets.get(id);if(s){s.__replaced=true;s.__online=false;s.end(undefined);}sockets.delete(id);}
  async function logout(id){const s=sockets.get(id);stop(id);if(s)await s.logout().catch(()=>{});await disk.remove(id);settings.remove(id);store.remove(id);}
  const list=()=>[...sockets].map(([id,s])=>({id,online:s.__online===true,name:s.user?.name||''}));
  const count=()=>list().filter(s=>s.online).length;
  function watchdog(){const t=setInterval(()=>{for(const id of disk.list())if(!sockets.has(id)&&!starting.has(id)&&!stopped.has(id))start(id).catch(()=>{});},300000);t.unref();return t;}
  async function flush(){await Promise.allSettled([...writes]);}
  return {start,requestPairing,restoreAll,restart:start,stop,logout,list,count,get:id=>sockets.get(id),sockets,watchdog,flush};
}
module.exports={...createManager(),createManager};
