// Offline photography for The Ninth Channel. Reuse the loading screen's
// loopback server, isolated WebGL context and validated WebP transport.
import {capture,inputs,install,verifyFrame} from './title.mjs';
import {readFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {storyScript} from '../dist/story-script.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const proof=process.argv.includes('--proof'),review=process.argv.includes('--review');
const board=process.argv.includes('--sorties');
const catalog=board?[21,20,22,23,24,18,25].map(id=>'sortie-'+id):['cover',...storyScript.flatMap((_,i)=>{
  const name=String(i+1).padStart(2,'0');
  return [name,name+'-end'];
}),'inquiry'];
if(proof||review)for(const id of ['alder','summit','solana'])for(const view of ['', '-night','-low','-wide','-street','-roofs','-gateway','-pass','-high','-ridge','-avenue','-economy','-coast','-road','-hero','-junction','-villas','-suburb','-country','-overhead',
  ...[0,3,5,11].map(n=>'-farm'+n),
  ...['fall','block'].flatMap(shot=>[0,2,6,10,16,23,31,40,55,90,180].map(t=>'-'+shot+t))]) catalog.push(id+view);
if(proof||review)catalog.push('tug','buoy','cutter','station','launcher','airlift','interceptor','rescue','convoy','gate','kite');
const only=process.argv.slice(2).filter(k=>!k.startsWith('--'));
if(only.some(k=>!catalog.includes(k)))throw Error('Choose a chapter like 01, 01-end, cover or inquiry.');
const names=only.length?[...new Set(only)]:catalog;
const size=board?[1280,720]:proof?[960,540]:[2560,1440];
const frames=new Map(names.map(id=>[id+'.webp',size]));
const output=proof||review?mkdtempSync(join(tmpdir(),'falcon-proofs-')):join(root,board?'dist/sortie-frames':'dist/story-frames');
if(!proof&&!review)mkdirSync(output,{recursive:true});
if(process.argv.includes('--check')){
  for(const [file] of frames)verifyFrame(file,readFileSync(join(output,file)),frames);
  console.log('Verified '+frames.size+' campaign frames');
}else{
  const files=inputs();
  for(const file of ['tools/story-shots.js','tools/story-frames.html','dist/mission-light.bin'])files.set(file,readFileSync(join(root,file)));
  const url='tools/story-frames.html?frames='+names.join(',')+'&width='+size[0];
  const images=await capture(files,frames,url);
  for(const [name,data] of images)install(join(output,name),data);
  console.log('Saved '+frames.size+' frames to '+output);
}
