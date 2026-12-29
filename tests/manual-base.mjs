import test from 'node:test';
import assert from 'node:assert/strict';
import {airport,carrier} from '../dist/airfields.js';
import {airfieldDamage} from '../dist/airfield-damage.js';
import {Flight,position as p} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {ballistic} from '../dist/drops.js';
import {baseContact,strikeVessels} from '../dist/vessels.js';
import {practiceBase} from '../dist/practice-bases.js';
import {registerImpact,updateFree} from '../dist/practice.js';
import {traceWorld} from '../dist/worldDamage.js';

const noop=()=>{};
const water=()=>-100,field=()=>airport.y;
const deck=(x,y,z)=>p(carrier.x+x,carrier.y+y,carrier.z+z);
const base=pos=>({id:0,site:practiceBase({pos},{}),hits:0,shots:0,rockets:[]});
const red=()=>base(deck(0,200,0));
const blue=()=>base(p(airport.x+400,airport.y+200,-613));

test('a swept deck hit uses the asymmetric flight deck at the crossing, never the bounding rectangle or splash',()=>{
  const m=red();
  const edge=38*carrier.scale,stern=149*carrier.scale;
  assert.equal(baseContact(m.site,deck(edge,40,0),deck(edge,-20,0)),2/3);
  assert.equal(baseContact(m.site,deck(-edge,40,0),deck(-edge,-20,0),80),Infinity);
  assert.equal(baseContact(m.site,deck(edge,40,stern),deck(edge,-20,stern)),Infinity);
  assert.equal(baseContact(m.site,deck(0,40,0),deck(0,1,0)),Infinity);
  assert.equal(baseContact(m.site,deck(-40,10,0),deck(60,-10,0)),.5);
  const a=deck(-40,10,0),b=deck(60,-10,0);
  m.online=true;
  assert.equal(strikeVessels(m,a,b,0,2,.1),'');
  assert.equal(m.hits,0);
  m.online=false;
  assert.equal(strikeVessels(m,a,b,0,2,.1),'ship');
  assert.deepEqual(b,deck(10,0,0));
  assert.equal(m.site.hitTime,2);
  assert.equal(strikeVessels(m,a,b,0,3,.1),'');
  assert.equal(m.hits,1);
});

test('manually fired missile strikes the selected hangar roof and the world layer collapses the real building',t=>{
  const layer=airfieldDamage();
  t.after(()=>layer.dispose());
  layer.add(400,-613,'hangar');
  const m=blue(),a=m.site.pos.clone().add(p(32,50,38)),b=a.clone().setY(airport.y);
  assert.equal(baseContact(m.site,a,b),.68);
  assert.equal(traceWorld(a,b).kind,'hangar');
  m.manualShots=[{pos:a.clone(),dir:p(0,-1,0),kind:'missile',store:'missile',age:0,speed:600}];
  updateFree({time:4},m,.1,noop,noop,field);
  assert.equal(m.manualShots.length,0);
  assert.equal(m.impacts[0].kind,'hangar');
  assert.equal(m.impacts[0].pos.y,airport.y+16);
  assert.equal(traceWorld(a,b),null);
  assert.ok(m.site.disabled);
  assert.equal(m.hits,1);
});

test('an adjacent explosion only scores a hangar collapse inside the actual damage radius',()=>{
  for(const store of ['bombLite','bomb']){
    const m=blue(),pos=m.site.pos.clone().add(p(74,0,0));
    const hit=registerImpact({time:3},m,{kind:'bomb',store,pos},field,noop);
    assert.deepEqual(hit.pos,pos);
    assert.equal(m.site.disabled,store==='bomb');
    assert.equal(m.hits,store==='bomb'?1:0);
  }
});

test('manual impact prediction matches the deck and hangar roof at multiple frame rates',()=>{
  for(const dt of [1/30,1/120])for(const [m,floor,kind] of [[red(),water,'ship'],[blue(),field,'hangar']]){
    const target=m.site.aim;
    const f=new Flight({pos:target.clone().add(p(0,200,0)).toArray(),speed:168,throttle:.5},floor,noop);
    attach(f,m,{tip:'empty',outer:'bomb'});
    f.pos.z+=target.z-ballistic(f,()=>target.y).point.z;
    m.chooseWeapon=true;
    f.pos.x+=90;
    updateFree(f,m,0,noop,noop,floor);
    assert.equal(m.prediction.point.y,Math.max(0,floor()));
    f.pos.x-=90;
    updateFree(f,m,0,noop,noop,floor);
    const mark=m.prediction.point.clone();
    assert.equal(mark.y,target.y);
    m.action=true;
    for(let i=0;i<10/dt&&!m.impacts?.length;i++){
      f.time+=dt;
      updateFree(f,m,dt,noop,noop,floor);
    }
    assert.equal(m.shots,1);
    assert.equal(m.hits,1);
    assert.equal(m.impacts[0].kind,kind);
    assert.ok(m.impacts[0].pos.distanceTo(mark)<.1);
  }
});
