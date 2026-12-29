// Regenerate the loader's first frame with the game's own WebGL renderer.
// Node 24 + local Chromium. Never launch a browser for a current build.
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join,resolve,posix} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const record=join(root,'tools/title-frames.json');
const frames=new Map([
  ['title-portrait.webp',[1080,2160]],
  ['title-tablet.webp',[1920,1440]],
  ['title-4k.webp',[3840,2160]]
]);
const hash=data=>createHash('sha256').update(data).digest('hex');

// Follow the capture entry's render graph, including the cloud worker.
// Gameplay UI, analytics, downloaded audio and the outputs are excluded.
export function inputs(){
  const files=new Map();
  function add(path){
    if(files.has(path))return;
    const data=readFileSync(join(root,path));
    files.set(path,data);
    if(!/\.(?:js|html)$/.test(path))return;
    const code=data.toString('utf8');
    const dependencies=/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|new\s+URL\s*\(\s*)['"](\.{1,2}\/[\w.\/-]+\.js)['"]/g;
    for(const [,module] of code.matchAll(dependencies)){
      const src=posix.join(posix.dirname(path),module);
      if(src.startsWith('dist/'))add(src);
    }
  }
  add('tests/cover.html');
  add('dist/fjord.bin');
  add('dist/granite.png');
  // Campaign and loading-frame captures share this local HTTP origin.
  // Include the pages referenced dynamically by the streaming cache.
  const survey='dist/scenery';
  for(const file of readdirSync(join(root,survey),{recursive:true})){
    if(file.endsWith('.webp'))add(survey+'/'+file.replaceAll('\\','/'));
  }
  return files;
}

export function fingerprint(files){
  const h=createHash('sha256');
  for(const path of [...files.keys()].sort()){
    const data=files.get(path);
    const bytes=/\.(?:js|html)$/.test(path)?data.toString('utf8').replace(/\r\n/g,'\n'):data;
    h.update(path+'\0'+hash(bytes)+'\n');
  }
  return h.digest('hex');
}

export function verifyFrame(name,data,dimensions=frames){
  const [width,height]=dimensions.get(name);
  const extended=data.toString('ascii',12,16)==='VP8X';
  if(data.length<width*height*.025||data.toString('ascii',0,4)!=='RIFF'||
      data.readUInt32LE(4)+8!==data.length||data.toString('ascii',8,12)!=='WEBP'||
      (!extended&&data.toString('ascii',12,16)!=='VP8 ')||
      (extended?1+data.readUIntLE(24,3):data.readUInt16LE(26)&16383)!==width||
      (extended?1+data.readUIntLE(27,3):data.readUInt16LE(28)&16383)!==height)
    throw new Error('Expected a complete '+width+' × '+height+' WebP for '+name);
}

export function stale(files=inputs()){
  if(!existsSync(record))return 'No saved first-frame manifest';
  const saved=JSON.parse(readFileSync(record));
  if(saved.scene!==fingerprint(files))return 'The title scene has changed';
  for(const name of frames.keys()){
    const path=join(root,'dist',name);
    if(!existsSync(path)||saved.frames?.[name]!==hash(readFileSync(path)))return 'Changed or missing '+name;
  }
  return '';
}

function executable(){
  if(process.env.CHROME_BIN)return process.env.CHROME_BIN;
  const candidates=process.platform==='darwin'?
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium']:
    process.platform==='win32'?
      [process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(dir=>join(dir,'Google/Chrome/Application/chrome.exe')):
      ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/snap/bin/chromium'];
  return candidates.find(existsSync)||'chromium';
}

export async function capture(files,dimensions=frames,entry='tests/cover.html?export'){
  const results=new Map(),token=randomUUID(),profile=mkdtempSync(join(tmpdir(),'falcon-title-'));
  const {promise,resolve:done,reject:fail}=Promise.withResolvers();
  let host,browser,timer;
  const server=createServer(async(req,res)=>{
    const finish=(code,body='',type='text/plain')=>{
      res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});
      res.end(body);
    };
    if(req.headers.host!==host)return finish(403);
    const path=req.url.slice(1).split('?')[0];
    if(req.method==='GET'&&files.has(path)){
      const type=path.endsWith('.js')?'text/javascript':path.endsWith('.html')?'text/html; charset=utf-8':
        path.endsWith('.png')?'image/png':path.endsWith('.webp')?'image/webp':'application/octet-stream';
      return finish(200,files.get(path),type);
    }
    if(req.method!=='POST'||!path.startsWith('capture/'))return finish(404);
    if(req.headers.origin!=='http://'+host||req.headers['x-capture']!==token)return finish(403);
    const name=path.slice(8);
    if(!dimensions.has(name)&&name!=='error')return finish(404);
    const size=Number(req.headers['content-length']);
    if(!(size>0&&size<=16*1024*1024))return finish(413);
    try{
      const chunks=[];
      for await(const chunk of req)chunks.push(chunk);
      const data=Buffer.concat(chunks);
      if(name==='error')throw Error(data.toString().slice(0,800));
      verifyFrame(name,data,dimensions);
      results.set(name,data);
      console.log('Captured '+name+' ('+data.length+' bytes)');
      finish(200);
      if(results.size===dimensions.size)done();
    }catch(error){finish(400);fail(error)}
  });
  const cancel=()=>fail(Error('Capture interrupted'));
  try{
    process.once('SIGINT',cancel);
    process.once('SIGTERM',cancel);
    await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
    host='127.0.0.1:'+server.address().port;
    browser=spawn(executable(),[
      '--headless=new','--no-first-run','--no-default-browser-check','--disable-sync',
      '--disable-background-networking','--disable-component-update','--mute-audio',
      '--force-device-scale-factor=1','--force-color-profile=srgb','--user-data-dir='+profile,
      'http://'+host+'/'+entry+'#'+token
    ],{stdio:'ignore'});
    browser.once('error',()=>fail(Error('Cannot launch Chrome or Chromium. Set CHROME_BIN to its executable.')));
    browser.once('exit',()=>fail(Error('The browser closed before all frames were rendered.')));
    timer=setTimeout(()=>fail(Error('Frame capture timed out. Check WebGL 2 availability.')),300000);
    await promise;
    return results;
  }finally{
    clearTimeout(timer);
    process.off('SIGINT',cancel);
    process.off('SIGTERM',cancel);
    server.close();
    server.closeAllConnections();
    if(browser?.pid&&browser.exitCode===null&&browser.signalCode===null){
      const exited=new Promise(ok=>browser.once('exit',ok));
      browser.kill();
      const stop=setTimeout(()=>browser.kill('SIGKILL'),5000);
      await exited;
      clearTimeout(stop);
    }
    rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }
}

export function install(path,bytes){
  const tmp=path+'.'+randomUUID()+'.tmp';
  try{
    writeFileSync(tmp,bytes,{flag:'wx'});
    renameSync(tmp,path);
  }finally{rmSync(tmp,{force:true})}
}

async function run(){
  const files=inputs();
  const reason=stale(files);
  if(process.argv.includes('--check')&&reason)throw Error(reason+'. Run npm run build and commit the title frames and manifest.');
  if(!reason&&!process.argv.includes('--force'))return console.log('Title frames are current.');
  console.log((reason||'Manual refresh')+'. Rendering the opening shot in Chromium.');
  const scene=fingerprint(files);
  const images=await capture(files);
  if(scene!==fingerprint(inputs()))throw Error('Scene changed during capture. Run npm run build again.');
  // Validate the entire batch before touching any public frame. Commit the
  // manifest last so an interrupted install will be repaired on the next build.
  const manifest={scene,frames:{}};
  for(const [name,data] of images){
    install(join(root,'dist',name),data);
    manifest.frames[name]=hash(data);
  }
  install(record,JSON.stringify(manifest,null,2)+'\n');
  console.log('Title frames and manifest updated.');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  run().catch(error=>{console.error(error.message);process.exitCode=1});
}
