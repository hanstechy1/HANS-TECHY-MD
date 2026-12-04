const dns=require('node:dns').promises;
const ipaddr=require('ipaddr.js');
const {Agent,fetch}=require('undici');
function publicAddress(address){try{const ip=ipaddr.process(address);return ip.range()==='unicast';}catch{return false;}}
async function validateUrl(input,lookup=dns.lookup){
  const url=new URL(input);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port&&!['80','443'].includes(url.port))throw new Error('Use a public HTTP(S) URL on a standard port.');
  const hostname=url.hostname.replace(/^\[|\]$/g,'');
  const addresses=ipaddr.isValid(hostname)?[{address:hostname,family:hostname.includes(':')?6:4}]:await lookup(hostname,{all:true});
  if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw new Error('Private and reserved network addresses are blocked.');
  return {url,addresses};
}
async function safeFetch(input,options={}){
  let current=new URL(input);let opts={...options};
  for(let i=0;i<6;i++){
    const {addresses}=await validateUrl(current);
    const agent=new Agent({connect:{lookup:(_host,_opts,callback)=>{if(_opts.all)callback(null,addresses);else callback(null,addresses[0].address,addresses[0].family);}}});
    let response;
    try{response=await fetch(current,{...opts,redirect:'manual',dispatcher:agent});}catch(e){await agent.close();throw e;}
    const location=response.headers.get('location');
    if([301,302,303,307,308].includes(response.status)&&location){
      await response.body?.cancel();await agent.close();const next=new URL(location,current);
      if(next.origin!==current.origin){const headers=new Headers(opts.headers);headers.delete('authorization');headers.delete('cookie');opts={...opts,headers};}
      if(response.status===303||[301,302].includes(response.status)&&opts.method==='POST')opts={...opts,method:'GET',body:undefined};
      current=next;continue;
    }
    const close=()=>agent.close().catch(()=>{});
    if(response.body){const reader=response.body.getReader();const body=new ReadableStream({async pull(controller){try{const r=await reader.read();if(r.done){controller.close();close();}else controller.enqueue(r.value);}catch(e){controller.error(e);close();}},async cancel(){await reader.cancel();close();}});const result = new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});Object.defineProperty(result,'url',{value:current.href});return result;}
    close();return response;
  }
  throw new Error('Too many redirects.');
}
module.exports={safeFetch,validateUrl,publicAddress};
