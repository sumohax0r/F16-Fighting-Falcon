import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Group,PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {windFarm} from '../dist/coast.js';
import {berths,ferryPose,lighthouseLots,lighthouseSites,rotorAngle,routes,windSites} from '../dist/vessels.js';
import {fleet} from '../dist/fleet.js';
import {matchWorld} from '../dist/match-world.js';
import {outpost} from '../dist/outpost.js';
import {weather} from '../dist/atmosphere.js';
import {createTerrain,damageTerrain,ground,resetTerrain} from '../dist/terrain.js';
import {damageScenery,resetScenery} from '../dist/settlements.js';
import {resetWorld,strikeWorld,traceWorld} from '../dist/worldDamage.js';
import {solidHit} from '../dist/solids.js';

const scene=new Scene();
let terrain;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
});

test('a lighthouse hit before the first frame removes its beacon and collision together',()=>{
  const [x,z]=lighthouseSites[0],p=new Vector3(x,ground(x,z)+35,z);
  const lamp=lighthouseLots.get(x).parts.find(part=>part.count===1);
  const far=new PerspectiveCamera(),sky=weather(0);
  far.position.set(30000,500,30000);
  function check(intact){
    assert.equal(lamp.index.getX(lamp.start),Number(intact));
    assert.equal(solidHit(p,p),intact?0:Infinity);
  }
  check(true);
  assert.equal(damageScenery(p,.05,32),1);
  terrain.update(far,97,sky);check(false);
  terrain.update(far,31,sky);check(true);
  terrain.update(far,32,sky);check(false);
  resetScenery();check(true);
});

test('only visible ships leave water contacts on a late join, respawn and new match',()=>{
  const cam=new PerspectiveCamera(),sky={...weather(0),startTime:650};
  const draw=fleet(scene),sync=matchWorld(),m={online:true};
  const u=scene.getObjectByName('Open water').material.uniforms;
  const ferry=scene.getObjectByName('Passenger ferry'),cargo=scene.getObjectByName('Moored freighter');
  const render=(op,x,z)=>{
    cam.position.set(x,110,z);cam.updateMatrixWorld();
    draw({time:0},op,0,cam,sky);
    terrain.update(cam,op.worldTime+sky.startTime,sky);
  };
  const absent=path=>assert.equal(path.z*path.z+path.w*path.w,0,'unused paths have no heading');
  const frame={time:93,worldDamage:[]};
  sync(m,frame,0);
  render(m,0,0);
  assert.equal(scene.getObjectByName('North Coast signals ship 91'),undefined);
  u.patrol.value.forEach(absent);
  const {x,z}=ferryPose(routes[0],frame.time+sky.startTime);
  assert.equal(u.ferries.value[0].x,x);
  assert.equal(u.ferries.value[0].y,z);
  assert.ok(u.ferryPower.value.x>0);
  assert.deepEqual(u.mooredShadow.value.toArray(),[0,0,0]);
  render(m,30000,30000);
  assert.ok(!ferry.visible&&!cargo.parent.visible);
  u.ferries.value.forEach(absent);
  assert.equal(u.ferryPower.value.lengthSq(),0);
  assert.deepEqual(u.mooredShadow.value.toArray(),[25,25,25]);
  render(m,x,z);
  assert.equal(u.ferries.value[0].x,x);
  assert.equal(u.mooredShadow.value.x,0);
  frame.worldDamage=[0,...berths.map((_,i)=>routes.length+i)].map(id=>({kind:'vessel',id,time:65}));
  for(const join of [matchWorld(),sync]){
    const life={online:true};
    join(life,frame,0);
    render(life,x,z);
    assert.ok(!ferry.visible&&!cargo.visible);
    absent(u.ferries.value[0]);
    assert.equal(u.ferryPower.value.x,0);
    assert.deepEqual(u.mooredShadow.value.toArray(),[25,25,25]);
  }
  const rematch={online:true};
  matchWorld()(rematch,{time:0},0);
  render(rematch,x,z);
  assert.ok(ferry.visible&&cargo.visible);
  assert.equal(u.ferries.value[0].x,ferryPose(routes[0],sky.startTime).x);
  assert.deepEqual(u.mooredShadow.value.toArray(),[0,0,0]);
});

test('carrier water effects follow the deck visibility in both directions',()=>{
  const cam=new PerspectiveCamera(),deck=new Group(),sky=weather(0);
  const u=scene.getObjectByName('Open water').material.uniforms;
  assert.equal(u.carrierVisible.value,false);
  terrain.useCarrier(deck);
  for(const visible of [true,false,true]){
    deck.visible=visible;
    terrain.update(cam,1,sky);
    assert.equal(u.carrierVisible.value,visible);
  }
});

test('late and off-camera turbine strikes use the blade position at impact',()=>{
  const [x,z]=windSites[0],at=(20*Math.PI+Math.PI/3)/.63;
  function blade(time){
    const a=rotorAngle(time,0),c=Math.cos(a),s=Math.sin(a);
    return new Vector3(x+2*c-51*s,135+51*c+2*s,z-14);
  }
  function pilot(previous,offset=0){
    const farm=new Group(),update=windFarm(farm),[towers,blades]=farm.children;
    farm.visible=false;
    if(previous!=null)update(previous+offset,previous);
    const hit=blade(at+offset),gap=blade(offset);
    assert.equal(strikeWorld(gap,.01,at,'missile'),0);
    assert.equal(strikeWorld(hit,.01,at,'missile'),1);
    assert.equal(strikeWorld(hit,.01,at,'missile'),0);
    farm.visible=true;
    const seek=t=>update(t+offset,t);
    seek(at+2);
    const falling=blades.instanceMatrix.array.slice(0,16);
    seek(at+9);
    assert.equal(towers.count,windSites.length-1);
    seek(at-1);
    assert.equal(towers.count,windSites.length);
    seek(at+2);
    assert.deepEqual(blades.instanceMatrix.array.slice(0,16),falling);
    resetWorld();seek(at+9);
    assert.equal(towers.count,windSites.length);
    return falling;
  }
  const live=pilot(at);
  assert.deepEqual(pilot(),live);
  assert.deepEqual(pilot(0),live);
  pilot(0,650);
});

test('a cold listening post replays radar and truck losses before the first visit',()=>{
  const near=new PerspectiveCamera(),far=new PerspectiveCamera();
  const at=(40*Math.PI+Math.PI/2)/1.091;
  const v=(x,y,z)=>new Vector3(-10100+x,y,-11650+z);
  near.position.copy(v(35,130,-29));
  far.position.set(30000,500,30000);
  const center=v(35,0,-29);
  center.y=ground(center.x,center.z);
  const a=v(-41,90,-16),b=v(-41,80.65,-16);
  const live=new Scene(),update=outpost(live);
  const point=()=>live.getObjectByName('Surveillance radar').localToWorld(new Vector3(11.94,2.85,36*.071));
  update(0,near);
  const miss=point(),truck=traceWorld(a,b).clone();
  update(at,near);
  const hit=point();
  update(0,far);
  assert.equal(traceWorld(miss,miss)?.kind,'radar');
  assert.equal(traceWorld(hit,hit),null);
  function replay(scene,draw){
    // A previous ground strike cannot reposition an unbuilt antenna.
    assert.ok(damageTerrain(center,43,at-1,'bomb'));
    assert.ok(ground(center.x,center.z)<center.y-3);
    const reports=[],report=kind=>reports.push(kind);
    assert.equal(strikeWorld(miss,.01,at,'missile',report),0);
    assert.equal(strikeWorld(hit,.01,at,'missile',report),1);
    assert.equal(strikeWorld(hit,.01,at,'missile',report),0);
    assert.equal(strikeWorld(truck,.01,at+1,'missile',report),1);
    assert.deepEqual(reports,['radar','truck']);
    draw(at+45,near);
    const radar=scene.getObjectByName('Surveillance radar');
    assert.equal(radar.visible,false);
    assert.equal(traceWorld(a,b),null);
    assert.equal(solidHit(a,b),Infinity);
    draw(at-.01,near);
    assert.ok(radar.visible);
    assert.equal(traceWorld(a,b)?.kind,'truck');
    draw(at,far);
    assert.equal(radar.visible,false);
    assert.equal(traceWorld(a,b)?.kind,'truck');
    draw(at+1,near);
    const arrays=['Dish, mast and antenna tower','Station, ramp and perimeter'].map(name=>
      scene.getObjectByName(name).geometry.attributes.position.array.slice());
    resetWorld();resetTerrain();
    assert.ok(radar.visible);
    return arrays;
  }
  const expected=replay(live,update);
  const joined=new Scene(),draw=outpost(joined);
  draw(at+45,far);
  assert.equal(joined.getObjectByName('Surveillance radar'),undefined);
  const actual=replay(joined,draw);
  actual.forEach((a,i)=>assert.ok(a.length===expected[i].length&&a.every((v,j)=>v===expected[i][j])));
});
