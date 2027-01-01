import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {createDebrisFlight} from '../dist/crash-debris.js';

const flat=()=>0;
// Without drag this panel drops 4.905 m onto its lower edge in one second.
const panel=()=>({origin:new Vector3(0,4.905+.14,0),velocity:new Vector3(12,0,-5),size:.5,dragK:0});

test('runway debris rebounds, loses speed and replays the same motion on a backward seek',()=>{
  const sample=createDebrisFlight(panel(),flat,false,true);
  const p=new Vector3(),hit={normal:new Vector3()};
  const frame=t=>{
    assert.equal(sample(p,t,hit),true);
    return {p:p.clone(),...hit,normal:hit.normal.clone()};
  };
  const falling=frame(.5),strike=frame(1.03),bounce=frame(1.15),skid=frame(2.25),rest=frame(8);
  assert.ok(falling.p.distanceTo(new Vector3(6,5.045-4.905*.25,-2.5))<.02);
  assert.equal(falling.fall,Infinity);
  assert.ok(Math.abs(strike.fall-.03)<.02);
  assert.ok(Math.abs(strike.hitSpeed-Math.hypot(13,9.81))<.2);
  assert.ok(bounce.p.y>strike.p.y && bounce.p.y<falling.p.y);
  assert.ok(bounce.p.x>strike.p.x && bounce.p.x-strike.p.x<12*.12);
  assert.ok(skid.p.x>bounce.p.x && skid.p.x<rest.p.x);
  assert.equal(rest.settle,1);
  assert.ok(Math.abs(rest.p.y-.14)<.001);
  const later=frame(12);
  assert.deepEqual(later.p,rest.p);
  assert.equal(later.spinTime,rest.spinTime);
  assert.deepEqual(frame(2.25),skid);
  assert.deepEqual(frame(1.15),bounce);
  assert.deepEqual(frame(1.03),strike);
  assert.deepEqual(frame(.5),falling);

  const soil=createDebrisFlight(panel(),flat,false,false);
  assert.equal(soil(p,8),true);
  assert.ok(p.x>12 && p.x<rest.p.x);
});

test('a vertical drop deflects downhill and settles against the local slope',()=>{
  const slope=(x,z)=>.15*x-.1*z;
  const part=panel();
  part.dragK=.7;
  part.velocity.set(0,0,0);
  const sample=createDebrisFlight(part,slope,false,false);
  const p=new Vector3(),hit={normal:new Vector3()};
  for(let i=0;i<=180;i++){
    assert.equal(sample(p,i/30,hit),true);
    assert.ok(p.y>=slope(p.x,p.z));
  }
  assert.ok(p.x<0 && p.z>0 && p.y-slope(p.x,p.z)<part.size);
  assert.equal(hit.settle,1);
  assert.ok(hit.normal.distanceTo(new Vector3(-.15,1,.1).normalize())<.001);
  // Drag slows the fall even though the panel started with zero velocity.
  assert.equal(sample(p,1,hit),true);
  assert.ok(p.y>.5 && p.y<part.origin.y);
  assert.equal(hit.fall,Infinity);
});

test('water swallows a panel on first contact, even when replay skips the splash',()=>{
  const part=panel(),p=new Vector3();
  part.origin.y=4.905;
  const sample=createDebrisFlight(part,flat,true,false);
  assert.equal(sample(p,4),false);
  assert.equal(sample(p,-.1),false);
  assert.equal(sample(p,.98),true);
  assert.ok(p.y>0);
  assert.equal(sample(p,1.02),false);
});

test('a panel leaving a deck falls over the edge and sinks on hitting the sea',()=>{
  const part=panel(),p=new Vector3();
  part.origin.y=.14;
  part.velocity.x=18;
  const sample=createDebrisFlight(part,x=>x<4?0:-20,false,true,x=>x>=4);
  assert.ok(sample(p,.2)&&p.x<4&&p.y>=.14);
  assert.ok(sample(p,1)&&p.x>12&&p.y<0&&p.y>-5);
  assert.equal(sample(p,3),false);
  assert.ok(sample(p,.2)&&p.x<4&&p.y>=.14);
});
