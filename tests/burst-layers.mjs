import test from 'node:test';
import assert from 'node:assert/strict';
import {MathUtils,Vector3} from '../dist/three.module.js';
import {airBurstRenderer} from '../dist/air-burst.js';
import {surfaceBurstRenderer} from '../dist/surface-burst.js';
import {strikeRenderer} from '../dist/burst-strike.js';

function sample(renderer){
  let seed=77891,frame;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const particles=Array.from({length:128},(_,i)=>{
    const angle=2*Math.PI*(i*.618034+.05*random()),y=2*random()-1,r=Math.sqrt(1-y*y);
    const dir=new Vector3(r*Math.cos(angle),y,r*Math.sin(angle));
    return {dir,roll:random()*2*Math.PI,rate:2+8*random(),seed:random(),spread:random(),arc:random(),delay:random()*.12};
  });
  // Mirror the sprite batches' visibility cutoffs and copy their reused scratch vectors.
  const batch=layer=>({
    add(p,r,opacity,x,y,z,kind=0,tip=p){
      assert.ok([p.x,p.y,p.z,r,opacity,x,y,z,kind,tip.x,tip.y,tip.z].every(Number.isFinite));
      if(opacity<.003||r<.006)return;
      frame[layer].push({p:p.clone(),r,opacity,x,y,z,kind,tip:tip.clone()});
    }
  });
  const draw=renderer(batch('fire'),batch('glow'),particles);
  return (...args)=>{
    frame={fire:[],glow:[]};
    draw(...args);
    return frame;
  };
}

const mean=(sprites,axis)=>sprites.reduce((sum,s)=>sum+s.p[axis],0)/sprites.length;
const heat=sprites=>Math.max(...sprites.map(s=>s.y));
const opacity=sprites=>sprites.reduce((sum,s)=>sum+s.opacity,0);

function checkWind(clear,storm){
  for(const axis of ['x','z'])assert.ok(mean(storm,axis)<mean(clear,axis)-1);
}

function checkBudget(full,busy){
  assert.ok(busy.fire.length>0&&busy.fire.length<full.fire.length&&full.fire.length<=80);
  assert.ok(full.glow.length>0&&full.glow.length<=16);
}

test('air bursts inherit aircraft motion, then cool and drift downwind on replay',()=>{
  const draw=sample(airBurstRenderer),p=new Vector3(120,1100,-55),forward=new Vector3(0,0,-1);
  const stations=[[-5,.2,3],[5,.2,3],[-1,0,4],[1,0,4],[-3,2,5],[3,2,5],[0,.6,-4]].map(v=>new Vector3(...v));
  const air=(age,storm=0,budget=1,velocity=null)=>draw(
    {p,age,phase:.72,scale:1,forward,stations,velocity,material:'air'},
    1-MathUtils.smoothstep(age,.097,1.077),{storm},budget);
  const early=air(.3),hot=air(.7),late=air(3);
  assert.ok(mean(air(.3,0,1,new Vector3(150,0,0)).fire,'x')>mean(early.fire,'x')+5);
  assert.ok(heat(hot.fire)>.5&&heat(late.fire)<.35);
  assert.ok(opacity(air(5).fire)<opacity(late.fire)*.5);
  checkWind(late.fire,air(3,1).fire);
  checkBudget(early,air(.3,0,4));
  assert.deepEqual(air(6.2),{fire:[],glow:[]});
  assert.deepEqual(air(.3),early);
});

test('surface bursts adapt to the ground, deck, ship and fuel, then drift with the weather',()=>{
  const draw=sample(surfaceBurstRenderer),p=new Vector3(40,14,-70);
  const cam={position:new Vector3(0,200,1000)};
  const surface=(material,age=.8,storm=0,budget=1)=>{
    const sea=material==='ship',floor=sea?0:p.y;
    return draw({p,age,phase:.72,scale:1,material,sea,floor,surface:true},cam,{storm},budget,()=>floor);
  };
  const soil=surface('soil'),deck=surface('deck'),ship=surface('ship');
  assert.ok(soil.fire.some(s=>s.kind===4)&&ship.fire.some(s=>s.kind===3));
  assert.ok(deck.fire.length>0&&deck.fire.every(s=>s.kind!==3&&s.kind!==4&&s.p.y>=p.y));
  const dust=material=>surface(material).fire.filter(s=>s.kind===4);
  assert.ok(opacity(dust('masonry'))>opacity(dust('metal')));
  const fuel=surface('fuel',3);
  assert.ok(heat(fuel.fire)>heat(surface('soil',3).fire));
  checkWind(fuel.fire,surface('fuel',3,1).fire);
  checkBudget(soil,surface('soil',.8,0,4));
  assert.deepEqual(surface('fuel',6.2),{fire:[],glow:[]});
  assert.deepEqual(surface('soil'),soil);
});

test('dust from an elevated hit waits for the pressure front, follows slopes and thins in rain',()=>{
  const draw=sample(surfaceBurstRenderer),cam={position:new Vector3(0,200,1000)};
  const ground=(x,z)=>42+.23*x-.09*z;
  const event={p:new Vector3(0,110,0),phase:.72,floor:ground(0,0),scale:1,material:'metal',surface:true};
  const dust=(age,rain=0)=>draw({...event,age},cam,{rain},1,ground).fire.filter(s=>s.kind===4);
  assert.equal(dust(.1).length,0);
  const dry=dust(.6);
  assert.ok(dry.length>0&&dry.every(({p,tip})=>tip.y===ground(p.x,p.z)&&p.y>tip.y));
  assert.ok(opacity(dust(.6,1))<opacity(dry));
});

test('debris strikes replay from contact time and throw sparks on metal, dust on soil and mist on water',()=>{
  const draw=sample(strikeRenderer),p=new Vector3(55,0,-79);
  const strike=(age,material='metal',water=false,speed=82,budget=1)=>
    draw({age,phase:.72,material},{age:2,p,speed,water},1,{},budget);
  const hit=strike(2.15);
  assert.ok(hit.fire.length>0&&hit.glow.some(s=>s.kind===1&&s.p.distanceTo(s.tip)>0));
  assert.ok(hit.glow.every(s=>s.p.y>=p.y&&s.tip.y>=p.y));
  assert.deepEqual(strike(1.99),{fire:[],glow:[]});
  assert.deepEqual(strike(4),{fire:[],glow:[]});
  assert.deepEqual(strike(2.15),hit);
  const soil=strike(2.15,'soil'),water=strike(2.15,'ship',true);
  assert.ok(soil.fire.length>0&&soil.fire.every(s=>s.kind===4));
  assert.ok(water.fire.length>0&&water.fire.every(s=>s.kind===3&&s.tip.equals(p)));
  assert.equal(soil.glow.length+water.glow.length,0);
  assert.equal(strike(2.15,'metal',false,12).glow.length,0);
  const busy=strike(2.15,'metal',false,82,4);
  assert.ok(busy.fire.length>0&&busy.fire.length<hit.fire.length&&hit.fire.length<=5);
  assert.ok(busy.glow.length>0&&busy.glow.length<hit.glow.length&&hit.glow.length<=5);
});
