const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateUrl,publicAddress}=require('../src/lib/network');
for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.1','172.16.0.1','::1','fc00::1','fe80::1','::ffff:127.0.0.1','0.0.0.0'])test('blocks '+ip,()=>assert.equal(publicAddress(ip),false));
test('public DNS is accepted',async()=>{const r=await validateUrl('https://example.org',async()=>[{address:'93.184.216.34',family:4}]);assert.equal(r.addresses[0].address,'93.184.216.34');});
test('private DNS and mixed DNS are blocked',async()=>{await assert.rejects(validateUrl('https://example.org',async()=>[{address:'10.0.0.1',family:4}]));await assert.rejects(validateUrl('https://example.org',async()=>[{address:'93.184.216.34',family:4},{address:'::1',family:6}]));});
test('file URLs and URL credentials are blocked',async()=>{await assert.rejects(validateUrl('file:///etc/passwd'));await assert.rejects(validateUrl('https://user:pass@example.org'));});
