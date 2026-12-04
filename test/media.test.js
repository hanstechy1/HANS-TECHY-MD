const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sharp=require('sharp');
const {root,context}=require('./helpers');
const registry=require('../src/core/registry').load();
const media=require('../src/lib/media');
after(()=>fs.rmSync(root,{recursive:true,force:true}));
test('QR command generates image that readqr decodes',async()=>{const {c,messages}=context('HANS QR integration');c.command='qr';await registry.get('qr').execute(c);const image=messages[0].image;assert.ok(Buffer.isBuffer(image));c.getMedia=async()=>({buffer:image,type:'image',mime:'image/png'});c.command='readqr';await registry.get('readqr').execute(c);assert.ok(messages.at(-1).text.includes('HANS QR integration'));});
test('image sticker round-trip and EXIF work with real media library',async()=>{const image=await sharp({create:{width:64,height:64,channels:3,background:{r:80,g:140,b:60}}}).png().toBuffer();const webp=await media.imageToSticker(image);const tagged=await media.addExif(webp);const png=await media.webpToPng(tagged);const meta=await sharp(png).metadata();assert.equal(meta.format,'png');assert.equal(meta.width,512);assert.equal(meta.height,512);});
test('real ffmpeg converts generated audio to mp3',async()=>{const {execFileSync}=require('node:child_process');const wav=execFileSync(media.FFMPEG,['-f','lavfi','-i','sine=frequency=440:duration=0.2','-f','wav','pipe:1'],{stdio:['ignore','pipe','ignore']});const mp3=await media.toMp3(wav,'wav');assert.ok(mp3.length>100);assert.equal(mp3.subarray(0,3).toString(),'ID3');});

