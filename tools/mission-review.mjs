// Capture actual HUD and chase views after a few seconds in each mission.
import {capture,inputs,install} from './title.mjs';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const output=process.argv[2];
if(!output)throw Error('Provide a review folder');
mkdirSync(output,{recursive:true});
const files=inputs();
function add(path){
  if(files.has(path))return;
  const data=readFileSync(path);
  files.set(path,data);
  if(/.js$/.test(path))for(const [,module] of data.toString().matchAll(/from ['"]\.\/([\w.-]+\.js)['"]/g))add('dist/'+module);
}
for(const p of ['hud','chart','mission-light'])add('dist/'+p+'.js');
add('dist/mission-light.bin');
const names=(process.argv.length>3?process.argv.slice(3):Array.from({length:23},(_,i)=>i+18).filter(i=>i!==19)).map(String);
const frames=new Map(names.map(id=>[id+'.webp',[1440,810]]));
const page=readFileSync('tools/story-frames.html','utf8').split("import {compose}")[0]+`
import {drawHud} from '../dist/hud.js';
import {Flight} from '../dist/flight.js';
import {weather,blendWeather} from '../dist/atmosphere.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {ground} from '../dist/terrain.js';
const W=1440,H=810,canvas=document.querySelector('canvas');
const settings={quality:2,nativeResolution:true,weather:0,shake:false,adaptiveClouds:false,adaptiveScenery:false,motionBlur:2};
const [g]=await Promise.all([makeGraphics(canvas,settings),preloadMissionLight()]);
g.resize(W/outputSize(W,H,devicePixelRatio||1,2,true)[0],W,H);
const blank=()=>{},input={orbitX:0,orbitY:0,range:1},view=0;
const out=document.createElement('canvas'),hud=document.createElement('canvas');
for(const c of [out,hud]){c.width=W;c.height=H}
const c=out.getContext('2d');
for(const name of new URLSearchParams(location.search).get('frames').split(',')){
 const id=Number(name),plan=missions[id],f=new Flight(plan.start,ground,blank);
 const m=sortie(id,{difficulty:1,storyFlags:{c01:true,boat:'people'}}),w=weather(plan.weather);
 settings.weather=plan.weather;
 attach(f,m,{});blendWeather(w,plan.weather,15,f,g.noise);
 tick(f,m,0,blank,blank,ground);
 for(let i=0;i<230;i++){
    blendWeather(w,plan.weather,1/60,f,g.noise);
    f.step(1/120,undefined,true,0);f.step(1/120,undefined,true,0);
    tick(f,m,1/60,blank,blank,ground);
 }
 let orbit=0;
 for(let n=0;n<5;n++)orbit=g.draw(f,m,input,1/60,view,w,0)||0;
 drawHud(hud.getContext('2d'),W,H,f,m,g.camera,w,view,orbit,input,false,0,false);
 c.drawImage(canvas,0,0,W,H);c.drawImage(hud,0,0);
 const data=await new Promise(r=>out.toBlob(r,'image/webp',.93));
 await post(name+'.webp',data);
}
</script>`;
files.set('tools/mission-review.html',Buffer.from(page));
const images=await capture(files,frames,'tools/mission-review.html?frames='+names.join(','));
for(const [f,data] of images)install(join(output,f),data);
