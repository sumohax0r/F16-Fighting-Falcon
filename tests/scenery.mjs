import test,{before,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {solidHit,beginSweep,sweepJet} from '../dist/solids.js';
import {Scene,PerspectiveCamera,Vector3,Quaternion} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {traceScenery,damageScenery,resetScenery,settlementHit} from '../dist/settlements.js';
import {farms} from '../dist/landmarks.js';
import {tracks,roadCurve} from '../dist/roads.js';

const scene=new Scene(),camera=new PerspectiveCamera(60,1,1.5,50000);
const p=(x,y,z)=>new Vector3(x,y,z);
const drop=(x,z)=>traceScenery(p(x,550,z),p(x,-1,z));
let terrain,town;
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  town=scene.getObjectByName('Coastal settlements');
});
afterEach(resetScenery);

test('street, balcony and skyline views retain the same destructible address',()=>{
  let time=1;
  for(const city of cities){
    const layers=['skyline','balconies','frontage'].map(name=>town.getObjectsByProperty('name',city.name+' · '+name));
    const {x,z}=city,lot=cityLots(city).find(l=>l.core&&l.h>375);
    function view(height){
      camera.position.set(x,city.y+height,z);
      camera.lookAt(lot.x,city.y+40,lot.z);camera.updateMatrixWorld();
      terrain.update(camera,time++,fronts[0],2);
      return layers.map(group=>group.filter(m=>m.visible).length);
    }
    const [shell,balconies,frontage]=view(50);
    assert.equal(shell,1);
    assert.ok(balconies>0&&frontage>0&&frontage<layers[2].length);
    const overflight=view(1350);
    assert.ok(overflight[1]>0&&overflight[2]===0);
    assert.deepEqual(view(5000),[1,0,0]);
    // Hit the tower when its small parts aren't submitted. On returning
    // to street level each affected batch must still carry the hole.
    const original=layers.map(group=>group.map(m=>m.geometry.index.version));
    assert.equal(damageScenery(p(lot.x,city.y+40,lot.z),1,time++),1);
    view(50);
    for(const [i,group] of layers.entries()){
      assert.ok(group.some((m,j)=>m.visible&&m.geometry.index.version>original[i][j]),city.name+' level '+i);
    }
    resetScenery();
  }
});

test('each district drive crosses the grass verge and tucks under the surveyed lane',()=>{
  const streets=town.getObjectsByProperty('name','Downtown streets');
  for(const city of cities){
    const {geometry:g}=streets.find(m=>m.position.x===city.x&&m.position.z===city.z);
    const {position,course}=g.attributes;
    const homes=cityLots(city).filter(l=>l.district&&!l.spur);
    let mouths=0;
    for(let i=0;i<position.count;i++){
      if(course.getZ(i)>=0||course.getW(i)!==3||position.getY(i)<=.14)continue;
      const l=homes[mouths++],r=l.streetWidth-1.5;
      assert.ok(position.getY(i)<.18);
      assert.ok(Math.abs((position.getX(i)+position.getX(i+1))*.5-l.entry[0]-l.dz*r)<.001);
      assert.ok(Math.abs((position.getZ(i)+position.getZ(i+1))*.5-l.entry[1]+l.dx*r)<.001);
      i++;
    }
    assert.equal(mouths,homes.length);
    assert.ok(g.index.array instanceof Uint16Array);
  }
});

test('every farm track reaches an open apron between the cottage and barn',()=>{
  const profiles=new Set();
  for(const [i,[x,z,r]] of farms.entries()){
    const c=Math.cos(r),s=Math.sin(r);
    const barn=drop(x,z),house=drop(x-28*c+21*s,z-28*s-21*c);
    assert.equal(barn?.kind,'barn');
    assert.equal(house?.kind,'house');
    profiles.add((barn.y-ground(x,z)).toFixed(1));
    const curve=roadCurve(tracks[i]),length=curve.getLength();
    const end=curve.getPointAt(1);
    assert.ok(Math.hypot(end.x-x,end.z-z)<22);
    for(let m=0;m<=Math.min(length,82);m+=2){
      const u=1-m/length,at=curve.getPointAt(u),dir=curve.getTangentAt(u);
      for(const side of [-2.6,0,2.6]){
        const hit=drop(at.x-side*dir.z,at.z+side*dir.x);
        assert.equal(hit,null,`farm ${i} track intersects ${hit?.kind} at ${m} m from the apron`);
      }
    }
  }
  assert.ok(profiles.size>=4);
});

test('a glasshouse and its roof framing clear together without removing the main barn',()=>{
  const [x,z,r]=farms[2],c=Math.cos(r),s=Math.sin(r);
  const roof=drop(x+17*c-23*s,z+17*s+23*c);
  assert.equal(roof?.kind,'barn');
  const layers=['houses','yards','street detail'].map(name=>town.getObjectByName('South crofts · '+name).geometry);
  const originals=layers.map(g=>g.index.array.slice());
  assert.equal(damageScenery(roof,1,2),1);
  assert.equal(drop(roof.x,roof.z),null);
  assert.equal(drop(x,z)?.kind,'barn');
  for(const [i,g] of layers.entries()){
    assert.ok(Number.isFinite(g.boundingSphere.radius));
    assert.ok(g.index.array.some((v,k)=>v===0&&originals[i][k]!==0));
  }
  resetScenery();
  for(const [i,g] of layers.entries())assert.deepEqual(g.index.array,originals[i]);
});

test('a swept round meets the first wall and follows the slope of a pitched roof',()=>{
  const a=p(1815,79,-4140),b=p(1925,79,-4140);
  const hit=traceScenery(a,b);
  assert.equal(hit.kind,'barn');
  assert.ok(Math.abs(hit.x-(1875-17/Math.cos(.13)))<.001);
  const ridge=drop(1875,-4140),flank=drop(1875-6*Math.sin(.13),-4140+6*Math.cos(.13));
  assert.ok(Math.abs(ridge.y-flank.y-4.7*.8)<.001);
  assert.equal(traceScenery(a.setY(102),b.setY(105)),null);
  assert.equal(traceScenery(hit,hit)?.kind,'barn');
  assert.equal(damageScenery(hit,1,3),1);
  assert.equal(drop(1875,-4140),null);
  assert.equal(traceScenery(a.setY(79),b.setY(79))?.kind,'silo');
});

test('one blast removes nearby property, collision and roof shadows, then replay restores the lot',()=>{
  const house=drop(1160,930);
  assert.equal(house.kind,'house');
  const plane={pos:p(1160,ground(1160,930)+2,930),agl:2,forward:p(0,0,-1),right:p(1,0,0)};
  const zone=town.getObjectByName('Port road · houses').geometry.index;
  const trim=town.getObjectsByProperty('name','Coastal settlements · house trim')
    .find(m=>m.geometry.boundingBox.distanceToPoint(house)<3).geometry.index;
  const fittings=trim.array.slice();
  const original=zone.array.slice(),count=town.children.length;
  const image=scene.getObjectByName('Haldor Range').material.uniforms.street.value.image;
  const pixel=2*(Math.floor((1160+4100)/5)+Math.floor((930+11800)/5)*image.width)+1;
  const roof=image.data[pixel];
  assert.ok(settlementHit(plane)&&roof>0);
  assert.equal(damageScenery(house.clone().setY(house.y+100),43,4),0);
  assert.ok(damageScenery(house,43,5)>1);
  assert.equal(damageScenery(house,43,5),0);
  assert.equal(drop(1160,930),null);
  assert.equal(settlementHit(plane),false);
  assert.equal(image.data[pixel],0);
  assert.ok(zone.array.some((v,i)=>v===0&&original[i]!==0));
  assert.ok(trim.array.some((v,i)=>v===0&&fittings[i]!==0));
  assert.equal(town.children.length,count+2);
  const rubble=town.getObjectByName('Scorched lots'),smoke=town.getObjectByName('Rising smoke');
  camera.position.set(1090,120,1040);camera.lookAt(plane.pos);camera.updateMatrixWorld();
  const seek=t=>terrain.update(camera,t,fronts[0],1);
  seek(8);
  assert.ok(rubble.visible&&smoke.visible&&smoke.material.uniforms.age.value===3);
  seek(1);
  assert.ok(!rubble.visible&&!smoke.visible&&settlementHit(plane));
  assert.deepEqual(zone.array,original);
  assert.deepEqual(trim.array,fittings);
  assert.equal(image.data[pixel],roof);
  seek(80);
  assert.ok(rubble.visible&&!smoke.visible&&!drop(1160,930));
  resetScenery();
  assert.equal(town.children.length,count);
  assert.deepEqual(zone.array,original);
  assert.ok(settlementHit(plane));
});

test('isolated impacts distinguish parked vehicles, multi-level towers and boatsheds',()=>{
  for(const [kind,x,z] of [['car',1167,935],['tower',2290,4152],['boathouse',-2042,6784]]){
    const hit=drop(x,z);
    assert.equal(hit.kind,kind);
    assert.equal(damageScenery(hit,1,2),1);
    assert.equal(drop(x,z),null);
    assert.ok(drop(1160,930));
  }
});

test('aircraft and camera sweeps resolve the actual upper floors in each skyline',()=>{
  for(const city of cities){
    const {x,z,h,w}=cityLots(city).reduce((a,b)=>a.h>b.h?a:b);
    const y=city.y+h-10;
    const start=p(x-56,y,z),end=p(x+56,y,z),inside=p(x,y,z);
    const t=solidHit(start,end,.5);
    // The exchange's stone pier and Solana's central shade blade project
    // beyond the glass. An offset sweep still meets the recessed pane.
    const projection=[.68,0,.37][city.style];
    assert.ok(Math.abs(t-(56-w/2-projection-.5)/112)<.0001,city.name);
    const pane=solidHit(p(x-56,y,z+5),p(x+56,y,z+5),.5);
    assert.ok(Math.abs(pane-(56-w/2-.5)/112)<.0001,city.name+' window');
    assert.equal(solidHit(inside,inside),0);
    assert.equal(solidHit(p(city.x,city.y+15,city.z-710),p(city.x,city.y+15,city.z+710),5),Infinity);
    const jet={pos:start.clone(),gear:0,aoa:0,rot:new Quaternion(),losses:0,sync(){}};
    beginSweep(jet);
    jet.pos.copy(end);
    assert.ok(sweepJet(jet));
    // Solana's balconies extend out beyond the pane at the wing tips.
    const reach=city.style===2?1.92:projection;
    assert.ok(jet.pos.x<=x-w/2-5.19&&jet.pos.x>=x-w/2-5.21-reach);
    assert.equal(damageScenery(inside,1,1),1);
    assert.equal(solidHit(start,end,.5),Infinity);
    assert.equal(solidHit(inside,inside),Infinity);
    resetScenery();
    assert.equal(solidHit(start,end,.5),t);
  }
});

test('a narrow rooftop mast and the gap beside it remain distinct above the registered roof',()=>{
  const city=cities[0],lot=cityLots(city).find(b=>b.core&&b.h>375);
  // Port Alder now has a clock tower, with a 1.4 m mast 54–70 m above it.
  const {x,z,h}=lot,y=city.y+h+60;
  const sweep=offset=>solidHit(p(x-12,y,z+offset),p(x+12,y,z+offset),.35);
  assert.ok(Math.abs(sweep(0)-(12-.7-.35)/24)<.001);
  assert.equal(sweep(1.1),Infinity);
  assert.equal(damageScenery(p(x,city.y+h,z),1,0),1);
  assert.equal(sweep(0),Infinity);
});

test('observatory sweeps follow the curve of the dome at summit altitude',()=>{
  const x=7079,z=861;
  const altitude=offset=>3150-40*solidHit(p(x+offset,3150,z),p(x+offset,3110,z));
  assert.ok(Math.abs(altitude(0)-(3100+17.3*1.97+.91))<.001);
  assert.ok(altitude(0)>altitude(12)+4);
  assert.equal(solidHit(p(x+16,3133,z-20),p(x+16,3133,z+20),.3),Infinity);
});
