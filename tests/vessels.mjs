import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PerspectiveCamera,Scene} from '../dist/three.module.js';
import {Flight,position as p} from '../dist/flight.js';
import {sortie,tick} from '../dist/missions.js';
import {attach} from '../dist/payload.js';
import {carrier} from '../dist/airfields.js';
import {ballistic} from '../dist/drops.js';
import {solidHit} from '../dist/solids.js';
import {fleet} from '../dist/fleet.js';
import {routes,berths,ferryPose,strikeVessels} from '../dist/vessels.js';
import {weather} from '../dist/atmosphere.js';
import {recorder} from '../dist/recorder.js';
import {createTerrain} from '../dist/terrain.js';
import {traceScenery,damageScenery,resetScenery} from '../dist/settlements.js';

const sea=()=>-180,noop=()=>{},sky=weather(0);
function manual(side,aft,store='bomb',water=true,dt=1/60){
  const floor=water?sea:()=>350,base=water?0:350;
  const f=new Flight({pos:[-18000,200+base,0],speed:180,throttle:.54},floor,noop);
  const m=sortie(0,{targets:true});
  attach(f,m,{tip:'empty',outer:store});
  const mark=ballistic(f,floor);
  const pos=mark.point.clone().add(p(-side,0,-aft));
  const site=m.site={pos,aim:pos.clone().setY(base+18),hdg:0,sea:water,disabled:false,speed:0};
  if(water)m.ships=[site];else m.tower=site;
  m.chooseWeapon=m.action=true;
  for(let i=0;i<1000&&!m.impacts?.length;i++){
    f.time+=dt;
    tick(f,m,dt,noop,noop,floor);
  }
  assert.equal(m.impacts.length,1);
  return {m,site,impact:m.impacts[0],mark};
}

test('manual drops disable the full signal ship deck and score only once',()=>{
  for(const aft of [-80,46]){
    const {m,site,impact}=manual(0,aft);
    assert.ok(site.disabled);
    assert.equal(impact.kind,'ship');
    assert.ok(impact.pos.y>0);
    assert.equal(m.hits,1);
    assert.equal(strikeVessels(m,site.aim.clone().setY(60),site.pos.clone(),20,10,1/60),'');
    assert.equal(m.hits,1);
  }
});

test('a near miss requires a real detonation and the damage radius follows the fitted store',()=>{
  const {site,impact,mark}=manual(31,65);
  assert.ok(site.disabled&&impact.pos.distanceTo(mark.point)<.1);
  assert.equal(impact.pos.y,0);
  assert.equal(manual(31,65,'bombLite').site.disabled,false);
  assert.equal(manual(42,65,'bombXL').site.disabled,true);
  assert.equal(manual(55,65,'bombXL').site.disabled,false);
  assert.equal(manual(28,0,'bomb',false).impact.kind,'radar');
  assert.equal(manual(40,0,'bomb',false).site.disabled,false);
});

test('crossing a rotated hull registers the first side hit, preserving overhead misses and the carrier',()=>{
  const deck=p(carrier.x,carrier.y,carrier.z),room=sortie(0);
  assert.equal(strikeVessels(room,deck.clone().setY(160),deck,40,0,.1),'');
  assert.ok(!room.wrecks);
  const site={pos:p(-15000,0,0),hdg:Math.PI/2,sea:true,speed:0};
  const a=p(-14929,6,70),b=p(-14929,6,-70);
  const shot=()=>strikeVessels({site},a,b,0,3,.1);
  site.carrier=true;
  assert.equal(shot(),'');
  site.carrier=false;
  a.y=b.y=13;
  assert.equal(shot(),'');
  a.y=b.y=6;
  assert.equal(shot(),'ship');
  assert.ok(Math.abs(b.z-13.6)<.001);
});

test('Black Tide folds a hull into independent sections and restores it exactly on seek',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),draw=fleet(scene),m=sortie(7);
  const ship=m.ships[0],f={time:10};
  cam.position.copy(ship.pos).add(p(0,80,200));
  const render=time=>{f.time=time;draw(f,m,0,cam,sky)};
  render(10);
  const root=scene.getObjectByName('North Coast signals ship 91');
  const shell=root.children[0];
  ship.disabled=true;ship.hitTime=10;
  render(14);
  const bow=root.getObjectByName('Flooding bow'),stern=root.getObjectByName('Flooding stern');
  assert.ok(!shell.visible&&bow.visible&&stern.visible);
  const first=bow.position.clone();
  render(19);
  assert.ok(bow.position.y<first.y&&stern.position.y<bow.position.y);
  assert.ok(bow.rotation.x>0&&stern.rotation.x<0&&stern.position.z>bow.position.z);
  assert.ok(Number.isFinite(bow.geometry.boundingSphere.radius));
  assert.ok(scene.getObjectByName('North Coast signals ship 92').visible);
  render(25);assert.equal(root.visible,false);
  render(14);assert.deepEqual(bow.position,first);
  ship.disabled=false;render(9);
  assert.ok(root.visible&&shell.visible&&!bow.visible&&!stern.visible);
  assert.equal(root.children.filter(c=>c.name==='Flooding bow').length,1);
});

test('coastal craft follow their routes, lose their wake and stay sunk until replay or restart',async()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const f=new Flight({pos:[-1000,200,3100],speed:180,throttle:.54},sea,noop);
  const m=sortie(0),tape=recorder(),draw=fleet(scene);
  const render=(time,op=m)=>{
    f.time=time;draw(f,op,0,cam,sky);terrain.update(cam,time,sky);
  };
  cam.position.copy(f.pos);cam.updateMatrixWorld();
  const ferry=scene.getObjectByName('Passenger ferry'),cargo=scene.getObjectByName('Moored freighter');
  const seaUniforms=scene.getObjectByName('Open water').material.uniforms;
  render(4);tape.record(f,m,sky,0);
  const {x,z}=ferryPose(routes[0],4);
  assert.ok(Math.hypot(ferry.position.x-x,ferry.position.z-z)<1e-6);
  const blocked=(x,y,z)=>solidHit(p(x,y,z),p(x,y,z))===0;
  assert.ok(blocked(1041,12,1150)&&blocked(919,5,1091.635),'warehouse and stacked containers');
  assert.ok(!blocked(1041,19,1150)&&!blocked(919,14,1091.635),'roof clearance');
  assert.ok(blocked(x,10,z)&&blocked(910,5,1200),'both live hulls');
  const strike=(x,z,t)=>strikeVessels(m,p(x,80,z),p(x,0,z),0,t,1/60);
  assert.equal(strike(x,z,4),'ship');
  assert.equal(strike(x,z,4),'');
  render(5);tape.record(f,m,sky,0);
  for(const [x,z,length] of berths)assert.equal(strike(x+length/2,z,5),'ship');
  render(9);tape.record(f,m,sky,0);
  assert.ok(ferry.getObjectByName('Flooding bow').visible&&cargo.getObjectByName('Flooding stern').visible);
  assert.equal(seaUniforms.ferries.value[0].x,1e6);
  render(23);assert.ok(!ferry.visible&&!cargo.visible);
  assert.ok(!blocked(x,10,z)&&!blocked(910,5,1200),'no submerged obstructions');
  assert.equal(Object.keys(tape.sample(5).op.wrecks).length,1);
  render(4,tape.sample(4).op);assert.ok(ferry.visible&&cargo.visible);
  assert.equal(seaUniforms.ferries.value[0].x,x);
  assert.ok(blocked(x,10,z)&&blocked(910,5,1200),'restored hulls');
  render(23,sortie(0));assert.ok(ferry.visible&&cargo.visible);
  const drop=(x,z)=>traceScenery(p(x,30,z),p(x,0,z));
  let small;
  for(let x=-1964;x<-1870&&!small;x+=12){
    const hit=drop(x,6776);
    if(hit?.kind==='ship')small=hit;
  }
  assert.ok(small);
  assert.equal(damageScenery(small,.5,24),1);
  assert.equal(drop(small.x,small.z),null);
  resetScenery();assert.equal(drop(small.x,small.z).kind,'ship');
});
