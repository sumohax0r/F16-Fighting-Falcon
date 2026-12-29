import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from '../dist/three.module.js';
import {carrier,catapults} from '../dist/airfields.js';
import {tractorPositions} from '../dist/carrier-tractors.js';
import {solidHit,beginSweep,sweepJet} from '../dist/solids.js';
import {Flight} from '../dist/flight.js';
import {fleet} from '../dist/fleet.js';
import {weather} from '../dist/atmosphere.js';
import {sortie} from '../dist/missions.js';
import {coastalSolids,windSites,rotorAngle} from '../dist/vessels.js';

const point=(...xyz)=>new Vector3(...xyz);
const deck=(x,y,z)=>point(carrier.x+x,carrier.y+y,carrier.z+z);
const inside=p=>solidHit(p,p)===0;
function sweep(a,b){
  const f=new Flight({pos:a.toArray(),speed:150,hdg:0},()=>-180,()=>{});
  beginSweep(f);f.pos.copy(b);
  return sweepJet(f)?f.failure:'';
}
test('carrier fittings share the wing and camera sweeps without blocking launch lanes',()=>{
  for(const [x,z,d] of tractorPositions){
    assert.ok(inside(deck(x-.48*d,1.6,z-.85*d)));
    assert.ok(!inside(deck(x,1.6,z+1.8*d)));
    assert.match(sweep(deck(x,1.8,z+18),deck(x,1.8,z-18)),/tug/);
  }
  for(const {x,z} of catapults){
    assert.equal(sweep(deck(x,1.92,z),deck(x,1.92,-carrier.halfLength-20)),'');
    assert.equal(solidHit(deck(x,2,z),deck(x,2,-carrier.halfLength-20),1.3),Infinity);
  }
  assert.equal(solidHit(deck(0,10,0),deck(0,-10,0)),.5);
  const mast=deck(35+carrier.islandShift.x,45,-12+carrier.islandShift.z);
  assert.ok(inside(mast)&&!inside(mast.clone().add(point(3,0,0))));
  assert.equal(solidHit(deck(-33*carrier.scale,-1,145*carrier.scale),deck(-33*carrier.scale,-1,carrier.halfLength)),Infinity);
});

test('sinking sections follow the ship pose, split, submerge and restore on replay',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(),draw=fleet(scene),m=sortie(7),sky=weather(0);
  const ship=m.ships[0];
  cam.position.copy(ship.pos).add(point(0,80,200));
  const render=time=>draw({time},m,0,cam,sky);
  render(10);
  const root=scene.getObjectByName('North Coast signals ship 91');
  assert.ok(inside(root.localToWorld(point(0,6,52))));
  ship.disabled=true;ship.hitTime=10;render(15);
  const bow=root.getObjectByName('Flooding bow');
  const p=bow.localToWorld(point(0,18,-20));
  assert.ok(inside(p));
  assert.match(sweep(p.clone().add(point(0,0,17)),p),/signals ship/);
  render(25);
  assert.ok(!inside(p));
  render(15);
  assert.ok(inside(p));
});

test('gantry and rotating blades leave their gaps open to the camera',()=>{
  let t=2;
  coastalSolids(()=>0,[],()=>t);
  assert.ok(inside(point(984,32,1260))&&!inside(point(984,21,1260)));
  const [x,z]=windSites[0],angle=rotorAngle(t,0);
  const blade=point(x+2*Math.cos(angle)-51*Math.sin(angle),135+51*Math.cos(angle)+2*Math.sin(angle),z-14);
  assert.ok(inside(blade));
  t+=Math.PI/(3*.63);
  assert.ok(!inside(blade));
});
