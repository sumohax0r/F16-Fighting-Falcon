// Run with node --test tests/startup.mjs. Only read the files served from dist.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import flightAssets from '../dist/initial-sizes.js';
import {startupSizes} from '../tools/startup-sizes.mjs';
import {loadMeter} from '../dist/load-meter.js';

const root=new URL('../dist/',import.meta.url),html=readFileSync(new URL('index.html',root),'utf8');
const tree=new Set(readdirSync(root,{recursive:true}));
const tags=[...html.matchAll(/<(link|script|img)\b([^>]*)>/gi)].map(([,tag,attrs])=>({
  tag,...Object.fromEntries([...attrs.matchAll(/\b(\w+)\s*=\s*(["'])(.*?)\2/g)].map(([,k,,v])=>[k,v]))
}));
function local(ref,base=root){
  const url=new URL(ref,base);
  assert.ok(url.href.startsWith(root.href),`${base} requested ${ref} outside dist`);
  url.search=url.hash='';
  // Case-insensitive developer volumes can hide broken URLs on the host.
  assert.ok(tree.has(url.href.slice(root.href.length)),`Missing ${url}`);
  return url;
}

// Link static imports and re-exports without running any DOM or network code.
// Each literal dynamic import starts a new graph, just as it would on launch.
async function linkScripts(){
  const {SourceTextModule}=await import('node:vm');
  const modules=new Map(),entries=[];
  function resolve(spec,base){
    assert.match(spec,/^\.\.?\//,'browser imports need relative URLs');
    return local(spec,base);
  }
  function load(url,source){
    if(!modules.has(url.href)){
      source??=readFileSync(url,'utf8');
      modules.set(url.href,new SourceTextModule(source,{identifier:url.href}));
      for(const [,spec] of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g))
        entries.push(resolve(spec,url));
    }
    return modules.get(url.href);
  }
  for(const {tag,src} of tags)if(tag==='script'&&src)entries.push(local(src));
  for(const [,source] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
    if(!source.trim())continue;
    const url=new URL('inline-'+entries.length+'.js',root);
    entries.push(url);
    load(url,source);
  }
  for(const url of entries){
    const mod=load(url);
    if(mod.status==='unlinked')await mod.link((spec,parent)=>load(resolve(spec,parent.identifier)));
  }
  for(const file of ['main.js','game.js','briefmap.js'])
    assert.ok(modules.has(new URL(file,root).href),file+' is unreachable from the homepage');
  for(const {rel,href} of tags)if(rel==='modulepreload')
    assert.ok(modules.has(local(href).href),href+' is preloaded but never imported');
}

if(process.argv[2]==='--link'){
  await linkScripts();
}else{
  test('homepage scripts, module preloads and lazy imports link without a bundler',()=>{
    // Node exposes its actual ES module parser behind a per-process flag.
    execFileSync(process.execPath,['--experimental-vm-modules',fileURLToPath(import.meta.url),'--link'],{stdio:'pipe'});
  });
  test('homepage and stylesheets request local assets without the old concept cover',()=>{
    assert.doesNotMatch(html,/viper\.png/i);
    const css=new Set();
    for(const {tag,src,href,rel} of tags){
      if(tag==='link'&&rel==='canonical')assert.equal(href,'https://f16.martysullens.com/');
      else if(rel==='stylesheet')css.add(local(href).href);
      else if(src||href)local(src||href);
    }
    assert.ok(css.size);
    for(const sheet of css){
      const text=readFileSync(new URL(sheet),'utf8');
      assert.doesNotMatch(text,/viper\.png/i);
      for(const [,ref] of text.matchAll(/(?:url\(\s*|@import\s+)['"]?([^'")\s]+)/gi)){
        if(ref.startsWith('data:')||ref.startsWith('#'))continue;
        const asset=local(ref,sheet);
        if(asset.pathname.endsWith('.css'))css.add(asset.href);
      }
    }
  });
  test('the title uses a native 4K engine plate, responsive variants and a transparent logo',()=>{
    assert.ok(html.includes('<title>F-16 Fighting Falcon</title>'));
    assert.equal(html.includes('VIPER'),false);
    assert.deepEqual([...html.matchAll(/data-icon="[^"]+">(Free Flight|Loadout|Missions|Settings)<\/button>/g)].map(m=>m[1]),['Free Flight','Loadout','Missions','Settings']);
    for(const [key,w,h] of [['title-4k',3840,2160],['title-tablet',1920,1440],['title-portrait',1080,2160]]){
      const data=readFileSync(local(key+'.webp'));
      assert.equal(data.toString('ascii',8,12),'WEBP');
      const tag=data.toString('ascii',12,16);
      const dimensions=tag==='VP8X'?[1+data.readUIntLE(24,3),1+data.readUIntLE(27,3)]:[data.readUInt16LE(26)&16383,data.readUInt16LE(28)&16383];
      assert.deepEqual(dimensions,[w,h]);
    }
    assert.ok(readFileSync(local('falcon-logo.webp')).includes(Buffer.from('ALPH')));
  });
  test('flight manifest matches scenery and audio and the full elevation grid inflates',()=>{
    const files=['fjord.bin','granite.png',
      ...[...tree].filter(name=>/^sfx\/.*\.mp3$/.test(name))];
    assert.deepEqual(flightAssets,startupSizes(),'Refresh the initial transfer estimates with npm run build');
    for(const required of ['main.js','game.js','three.core.min.js','style.css','falcon-logo.webp','title-portrait.webp',...files])
      assert.ok(flightAssets[required]>0,required);
    let bytes;
    for(const file of files){
      const data=readFileSync(local(file));
      assert.equal(data.length,flightAssets[file],file);
      if(file==='fjord.bin')bytes=gunzipSync(data);
      if(file.endsWith('.png')){
        assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a',file);
        assert.equal(data.toString('hex',data.length-8),'49454e44ae426082',file);
      }
      if(file.endsWith('.mp3'))assert.ok(data.toString('ascii',0,3)==='ID3'||(data.readUInt16BE()&0xffe0)===0xffe0,file);
    }
    let i=0;
    for(let n=0;n<4096*4096;n++)i+=bytes[i]===255?3:1;
    assert.equal(bytes.length-i,4*1024*1024,'missing run-off fields after the elevation grid');
  });
}

const base='https://example.invalid/game/';
const resource=(path,decodedBodySize,encodedBodySize=decodedBodySize,transferSize=encodedBodySize+300)=>
  ({name:base+path,decodedBodySize,encodedBodySize,transferSize});
test('the meter separates downloaded bytes from decoded game data, including cache and optional scenery',()=>{
  const meter=loadMeter({'main.js':100,'terrain.bin':400,'unused':42},base);
  const nav=resource('',40,10);
  meter.record(resource('main.js?version=2',130,24));
  meter.record(resource('scene.webp',105,105,0));
  meter.record(resource('texture.png',230,220,300));
  meter.record({...resource('cached.css',90,28),responseStatus:304});
  meter.record({...resource('memory.css',15),deliveryType:'cache'});
  meter.record(resource('multiplayer/update',999));
  meter.record(resource('admin/api/access',999));
  meter.record({...resource('external.js',999),name:'https://other.invalid/js'});
  meter.stream('terrain.bin',60,300);
  assert.deepEqual(meter.snapshot(nav),{loaded:670,total:952,downloaded:34});
  meter.record(resource('terrain.bin',310,42));
  assert.deepEqual(meter.snapshot(nav,true),{loaded:920,total:920,downloaded:76});
});
test('fetch readers and preloads reconcile in both orders, without counting unrequested files',()=>{
  for(const preload of [true,false]){
    const meter=loadMeter({'fjord.bin':500,'sfx/missing.mp3':80},base);
    if(preload)meter.record(resource('fjord.bin',600));
    meter.stream('fjord.bin',250,0);
    if(!preload)assert.deepEqual(meter.snapshot(),{loaded:250,total:580,downloaded:null});
    meter.stream('fjord.bin',600,0,true);
    if(!preload)meter.record(resource('fjord.bin',600));
    meter.stream('sfx/missing.mp3',0,0,true);
    assert.deepEqual(meter.snapshot(),{loaded:600,total:600,downloaded:600});
  }
});
test('a warm start can load every file without downloading a body',()=>{
  const meter=loadMeter({'main.js':502},base);
  meter.record(resource('main.js',501,144,0));
  assert.deepEqual(meter.snapshot(resource('',39,10,0)),{loaded:540,total:540,downloaded:0});
});
