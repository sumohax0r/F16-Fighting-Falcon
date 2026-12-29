import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3,Matrix4,PerspectiveCamera} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {traceBuildings,resetScenery} from '../dist/settlements.js';
import {traceTrees,damageTrees} from '../dist/blowdown.js';
import {openBridge} from '../dist/landmarks.js';
import {buildCrossings,crossingLayout,crossingSpecs} from '../dist/crossings.js';
import {traceWorld,resetWorld} from '../dist/worldDamage.js';
import {NOVA_RADIUS,NOVA_SPEED} from '../dist/nova.js';
import {applyNovaArea} from '../dist/nova-area.js';

const scene=new Scene(),camera=new PerspectiveCamera(70,16/9,1,70000);
const end=NOVA_RADIUS/NOVA_SPEED;
const named=name=>scene.getObjectsByProperty('name',name);
let terrain,crossings;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=fetch}
  crossings=buildCrossings(scene);
});
afterEach(()=>{resetWorld();resetScenery()});
function draw(p,time,range=120){
  camera.position.copy(p).add(new Vector3(0,range*.5,range));
  camera.lookAt(p);camera.updateMatrixWorld();
  terrain.update(camera,time,fronts[0],1);
  crossings(camera,time);
}

for(const c of cities)test('NOVA crosses '+c.name+' in reversible, bounded batches',()=>{
  const pos=new Vector3(c.x,c.y,c.z),event={pos,time:3,sea:false};
  const lots=cityLots(c);
  const standing=l=>!!traceBuildings(new Vector3(l.x,c.y+650,l.z),new Vector3(l.x,c.y+.1,l.z));
  const core=lots.filter(l=>l.core),outside=lots.filter(l=>Math.hypot(l.x-c.x,l.z-c.z)>1400);
  const index=scene.getObjectByName(c.name+' · skyline').geometry.index;
  const before=index.array.slice();
  draw(pos,2,7400);
  assert.equal(applyNovaArea(event,-.01),0);
  assert.ok(applyNovaArea(event,.5)>=core.length);
  assert.ok(!core.some(standing)&&outside.every(standing));
  assert.equal(applyNovaArea(event,.5),0);
  draw(pos,3.5,7400);
  const shell=named('Failing walls and roof')[0];
  assert.ok(shell,'moving facades remain visible from outside the wave');
  const falling=shell.geometry.attributes.position.array.slice();
  for(let i=31;i<=Math.ceil(end*60);i++)applyNovaArea(event,i/60);
  assert.equal(applyNovaArea(event,20),0);
  const survivors=lots.filter(standing);
  assert.ok(survivors.length>lots.length*.05&&survivors.length<lots.length*.20);
  assert.ok(named('Scorched lots').length<=49);
  assert.ok(named('Rising smoke').length<=24);
  assert.ok(named('Scorched lots').every(m=>m.geometry.attributes.position.array.every(Number.isFinite)));
  assert.ok(index.updateRanges.length<=128);
  draw(pos,15);
  assert.equal(named('Failing walls and roof').length,0);
  draw(pos,1);
  assert.deepEqual(index.array,before);
  assert.ok(lots.every(standing));
  draw(pos,3.5,7400);
  assert.deepEqual(named('Failing walls and roof')[0].geometry.attributes.position.array,falling);
  draw(pos,15);
  assert.deepEqual(lots.filter(standing),survivors);
  resetScenery();
  assert.deepEqual(index.array,before);
  assert.equal(named('Scorched lots').length,0);
  applyNovaArea({...event},end);
  assert.deepEqual(lots.filter(standing),survivors,'one long step gives the same edge');
});

test('NOVA clears both forest levels and tree collision through tile eviction and rewind',()=>{
  const p=new Vector3(3168,ground(3168,864),864),event={pos:p,time:4,sea:false};
  function nearby(name){
    const geo=scene.getObjectByName(name).geometry,data=geo.attributes.root.data.array;
    const trees=[];
    for(let i=0;i<geo.instanceCount*10;i+=10)if((data[i]-p.x)**2+(data[i+2]-p.z)**2<38**2)
      trees.push(new Vector3(data[i],data[i+1]+.56*data[i+3],data[i+2]));
    return trees;
  }
  draw(p,2,1450);
  const far=nearby('Distant groves');
  assert.ok(far.length);
  draw(p,3);
  const roots=nearby('Coastal forest'),tip=roots[0];
  assert.ok(roots.length>50);
  assert.equal(traceTrees(tip,tip)?.kind,'tree');
  applyNovaArea(event,.2);
  assert.equal(traceTrees(tip,tip),null);
  assert.equal(damageTrees(p,24,4.2),0);
  assert.equal(named('Broken timber').length,0);
  scene.userData.crossingLayouts=[...scene.userData.crossingLayouts];
  draw(p,4.2,1450);
  assert.deepEqual(nearby('Distant groves'),[]);
  draw(p,4.2);
  for(const name of ['Coastal forest','Near branches','Forest shadows'])assert.deepEqual(nearby(name),[]);
  draw(p,3);
  assert.equal(traceTrees(tip,tip)?.kind,'tree');
  assert.deepEqual(nearby('Coastal forest'),roots);
  draw(p,3,1450);
  assert.deepEqual(nearby('Distant groves'),far);
  resetScenery();
  // Two outskirts can sweep the same tile from opposite directions.
  // Neither result may mutate the immutable source kept for rewind.
  const east=p.clone(),west=p.clone();
  east.x+=NOVA_RADIUS+7;west.x-=NOVA_RADIUS-12;
  applyNovaArea({pos:east,time:4},end);
  draw(p,7);
  const half=nearby('Coastal forest');
  assert.ok(half.length>0&&half.length<roots.length);
  applyNovaArea({pos:west,time:8},end);
  draw(p,11);
  assert.deepEqual(nearby('Coastal forest'),[]);
  draw(p,7);
  assert.deepEqual(nearby('Coastal forest'),half);
  draw(p,3);
  assert.deepEqual(nearby('Coastal forest'),roots);
});

test('a passing wave turns a moving road vehicle into a reversible wreck',()=>{
  draw(new Vector3(1600,35,0),4);
  const cars=scene.getObjectByName('Road traffic'),matrix=new Matrix4();
  assert.ok(cars.count>0);
  cars.getMatrixAt(0,matrix);
  const car=new Vector3().setFromMatrixPosition(matrix);
  const roof=()=>traceWorld(car.clone().setY(car.y+4),car);
  assert.equal(roof()?.kind,'car');
  const pos=car.clone();pos.x+=180;
  const event={pos,time:4.1,sea:false};
  applyNovaArea(event,.1);
  assert.equal(roof()?.kind,'car');
  applyNovaArea(event,.2);
  assert.notEqual(roof()?.kind,'car');
  draw(car,4.4);
  const wrecks=scene.getObjectByName('Burnt vehicles');
  assert.ok(wrecks.visible&&wrecks.count>0);
  draw(car,4);
  assert.ok(!wrecks.visible);
  assert.equal(roof()?.kind,'car');
});

test('a water impact can carry through previously broken bays and take traffic with it',()=>{
  const pos=new Vector3(1850,0,-7000),event={pos,time:4,sea:true};
  const middle=Math.hypot(750,550);
  draw(pos,3);
  const traffic=scene.getObjectByName('Skala traffic');
  assert.equal(traffic.count,36);
  applyNovaArea(event,.2);
  draw(pos,4.2);
  assert.ok(!openBridge(middle)&&openBridge(middle-710));
  assert.ok(traffic.count>0&&traffic.count<36);
  applyNovaArea(event,end);
  draw(pos,7);
  assert.ok(!openBridge(middle-710)&&!openBridge(middle+710));
  assert.equal(traffic.count,0);
  draw(pos,3);
  assert.ok(openBridge(middle));
  assert.equal(traffic.count,36);
});

test('the wave can drop both Glacier crossing types before they enter view',()=>{
  for(const spec of crossingSpecs){
    const s=crossingLayout(spec);
    const pos=s.origin.clone().setY(s.origin.y+s.height);
    applyNovaArea({pos,time:6,sea:false},end);
    assert.ok(s.sections.pieces.every(b=>b.down));
    crossings({position:pos},5);
    assert.ok(s.sections.pieces.every(b=>!b.down));
    crossings({position:pos},10);
    assert.ok(s.sections.pieces.every(b=>b.down));
    resetWorld();resetScenery();
  }
});
