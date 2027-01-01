import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/three.module.js';
import {ground,createTerrain,resetTerrain} from '../dist/terrain.js';
import {missions,sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {Flight,clamp} from '../dist/flight.js';
import {strikeControls,toggleStrikeView} from '../dist/strike-optics.js';
import {createStrikeSite} from '../dist/strike-campaign.js';

before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(new Scene()).ready}finally{globalThis.fetch=fetch}
});
const {sin,cos,atan2,hypot}=Math;
const limit=x=>clamp(x,-1,1),quiet=()=>{};

// Synthetic stick pilot. Fly the current amber cue, then use actual
// sensor inputs during the automatic run. Never edit the aircraft pose.
function steer(f,m){
  const [x,y,z]=m.target.clone().sub(f.pos).toArray();
  const error=atan2(x,-z)-f.heading;
  const bearing=atan2(sin(error),cos(error));
  const bank=clamp(bearing*1.8,-1.04,1.04);
  const climb=clamp(1.6*y*f.speed/Math.max(1300,hypot(x,z)),-106,100);
  const speed=m.id===11?252:201;
  const delta=speed-f.speed;
  return {roll:limit((bank-f.bank)*1.6-.15*f.roll),yaw:limit(bearing*1.2),
    pitch:limit((climb-f.climb)*.018-.21*f.pitch+.035*f.bank*f.bank),
    throttle:limit(delta*.18),burner:delta>15,brake:delta< -28};
}

function slew(s){
  const x=s.target.x-s.aim.x,z=s.target.z-s.aim.z;
  const r=s.runIn;
  return {slewX:limit((-x*r.z+z*r.x)/8),slewY:limit((-x*r.x-z*r.z)/8)};
}

function mission(id){
  resetTerrain();
  const f=new Flight(missions[id].start,ground,quiet),m=sortie(id);
  attach(f,m,{tip:'empty',outer:'empty',inner:'empty'});
  return {f,m,s:m.strike};
}

function advance(f,m,u,dt){
  const steps=Math.ceil(dt*120);
  for(let n=0;n<steps&&!f.failure;n++)f.step(dt/steps,u,false);
  tick(f,m,dt,quiet,quiet,ground);
}

for(const id of [9,10,11])test(missions[id].name+' can be flown end to end with real terrain, controls and one store',()=>{
  const {f,m,s}=mission(id);
  assert.equal(m.loadout.bombs,2);
  assert.equal(m.loadout.outer,s.plan.store);
  assert.equal(m.loadout.inner,'recon');
  const dt=1/30,visited=new Set();
  let lock=0,minimum=Infinity,zoom=false,fuse=false,review='';
  for(let i=0;i<360/dt&&!m.done&&!f.failure;i++){
    visited.add(m.index);
    const u=s.optics?strikeControls(f,m,slew(s),dt):steer(f,m);
    if(m.ready){lock+=dt;if(lock>.27)m.action=true}
    advance(f,m,u,dt);
    minimum=Math.min(minimum,f.agl);
    if(s.refining&&!m.bomb)zoom=true;
    if(m.code==='FUSE')fuse=true;
    if(s.review!=null)review=m.text;
  }
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done,'Incomplete at '+m.text);
  assert.equal(visited.size,m.path.length);
  assert.ok(f.time>150);
  assert.ok(minimum>100);
  assert.equal(s.hits,1);assert.equal(m.shots,1);
  assert.equal(s.misses,0);assert.equal(s.passes,1);
  assert.ok(s.guidance>.95);
  assert.ok(zoom);
  assert.equal(fuse,id===11);
  assert.equal(s.evidence,id===11?1:0);
  assert.match(review,id===9?/Pass 1 · \d+% precision/:id===10?/% guided · Goal 95%/:/% precision · Film saved/);
  assert.equal(m.loadout.bombs,1);
  assert.ok(s.site.disabled);
  assert.equal(m.ratio,1);
  assert.equal(m.bomb,null);assert.equal(m.sensor,null);
  assert.equal(s.optics,false);
});

test('a rushed first drop misses, leaves a physical impact and can be recovered on a second approach',()=>{
  const {f,m,s}=mission(9),dt=1/30;
  let missed=false,lock=0;
  for(let i=0;i<420/dt&&!m.done&&!f.failure;i++){
    const u=s.optics?strikeControls(f,m,slew(s),dt):steer(f,m);
    if(s.optics&&!m.shots&&s.releaseIn<2.4)m.action=true;
    if(s.passes===2&&m.ready){lock+=dt;if(lock>.27)m.action=true}
    advance(f,m,u,dt);
    if(!missed&&m.bombMiss){
      missed=true;
      assert.equal(s.site.disabled,false);
      assert.equal(m.loadout.bombs,1);
      assert.ok(m.burst.distanceTo(s.target)>150);
    }
  }
  assert.ok(missed);
  assert.ok(f.time<330);
  assert.ok(!f.failure,f.failure);
  assert.ok(m.done,m.text);
  assert.equal(s.passes,2);
  assert.equal(s.misses,1);
  assert.equal(s.hits,1);
  assert.equal(m.loadout.bombs,0);
});

test('the laser needs continued tracking and forgetting the moving ship breaks guidance',()=>{
  const {f,m,s}=mission(10),dt=1/30;
  let switched=false;
  for(let i=0;i<240/dt&&!f.failure&&m.phase!==4;i++){
    const u=s.optics?strikeControls(f,m,slew(s),dt):steer(f,m);
    if(m.ready)m.action=true;
    if(m.bomb&&!switched){
      switched=toggleStrikeView(m);
      assert.equal(s.pilotView,true);
    }
    advance(f,m,u,dt);
  }
  assert.ok(switched);
  assert.equal(m.phase,4);
  assert.equal(s.hits,0);
  assert.equal(s.misses,1);
  assert.equal(m.burstWater,true);
  assert.equal(m.impacts.length,1);
  assert.equal(m.impacts[0].kind,'water');
  assert.equal(m.impacts[0].pos.y,0);
  assert.ok(s.guidance<.15);
  assert.equal(m.loadout.bombs,1);
  assert.equal(s.optics,false);
});

test('autopilot alone cannot acquire or fire and does not waste a bomb on a missed window',()=>{
  const {f,m,s}=mission(11),dt=1/30;
  for(let i=0;i<270/dt&&!f.failure&&m.phase!==4;i++){
    const u=s.optics?strikeControls(f,m,{},dt):steer(f,m);
    if(s.optics)m.action=true;
    advance(f,m,u,dt);
    assert.equal(m.ready,false);
  }
  assert.equal(m.phase,4);
  assert.equal(m.shots,0);
  assert.equal(m.loadout.bombs,2);
  assert.equal(s.optics,false);
});

test('the mountain emplacement loads on demand, reflects damage and is reusable on restart',()=>{
  const scene=new Scene(),update=createStrikeSite(scene);
  update(sortie(9));assert.equal(scene.children.length,0);
  const m=sortie(11);update(m);
  const group=scene.children[0],mesh=group.children[0];
  assert.equal(group.children.length,1);
  assert.equal(mesh.isInstancedMesh,true);
  assert.equal(group.position.y,ground(group.position.x,group.position.z));
  const height=group.position.y;
  m.blast=m.strike.target;m.blastAge=4;update(m);
  assert.ok(group.position.y<height);
  update(sortie(0));assert.equal(group.visible,false);
  update(sortie(11));assert.equal(group.position.y,height);
  assert.equal(scene.children.length,1);
});

for(const lead of [1.65,.3])test('Blind Spot queues a single command '+lead+' s before green and drops on a real solution',()=>{
  const {f,m,s}=mission(9),dt=1/30;
  let pressed=false,queued=false;
  for(let i=0;i<240/dt&&!m.done&&!f.failure;i++){
    const u=s.optics?strikeControls(f,m,slew(s),dt):steer(f,m);
    if(!pressed&&s.canQueue&&s.releaseIn-s.window<=lead){
      assert.equal(m.ready,false);
      pressed=m.action=true;
    }
    advance(f,m,u,dt);
    if(s.queued){
      queued=true;
      assert.equal(m.shots,0);
    }
  }
  assert.ok(pressed&&queued);
  assert.ok(m.done,f.failure||m.text);
  assert.equal(m.shots,1);
  assert.equal(s.hits,1);
  assert.ok(s.precision>.85);
});

test('leaving the sensor cancels a queued drop, and a late press keeps both bombs for the shorter retry',()=>{
  const {f,m,s}=mission(9),dt=1/30;
  let warned=false,cancelled=false,late=false,green=0,minimum=Infinity;
  for(let i=0;i<300/dt&&!m.done&&!f.failure;i++){
    if(s.passes===1&&s.queued){
      toggleStrikeView(m);
      cancelled=true;
    }else if(s.pilotView)toggleStrikeView(m);
    const u=s.optics?strikeControls(f,m,slew(s),dt):steer(f,m);
    if(s.passes===1&&!warned&&s.releaseIn<=2.5)warned=m.action=true;
    else if(warned&&!cancelled&&!s.canQueue)assert.equal(m.button,'Override');
    if(s.canQueue&&!cancelled){
      assert.ok(warned);
      assert.equal(m.button,'Release');
      m.action=true;
    }
    if(s.passes===1&&m.ready&&!green)green=f.time;
    if(green&&f.time-green>=.8&&!late){
      assert.equal(m.text,'Release window closed');
      late=m.action=true;
    }
    if(s.passes===2&&m.ready)m.action=true;
    advance(f,m,u,dt);
    if(s.passes===1)assert.equal(m.loadout.bombs,2);
    minimum=Math.min(minimum,f.agl);
  }
  assert.ok(cancelled&&late);
  assert.ok(m.done,f.failure||m.text);
  assert.ok(minimum>100);
  assert.equal(m.shots,1);
  assert.equal(s.passes,2);
});
