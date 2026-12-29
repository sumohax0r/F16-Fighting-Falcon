import test from 'node:test';
import assert from 'node:assert/strict';
import {drawRescueHud} from '../dist/rescue-hud.js';
import {onStrike} from '../dist/worldDamage.js';

const clear=()=>12;
function recovery(state={}){
  return {rescue:{status:'descending',deploy:1,agl:52,pos:{x:-36000,y:64,z:27000},
    heading:0,vel:{x:0,y:-5.2,z:-13},time:7,sink:5.2,bank:0,elapsed:0,...state}};
}
function render(m,ground=clear,W=1280,H=720,u={},caps=[]){
  const stack=[],labels=[];
  let x=0,y=0,k=1;
  const c=new Proxy({
    save(){stack.push([x,y,k])},
    restore(){[x,y,k]=stack.pop()},
    translate(a,b){x+=a;y+=b},
    scale(a,b){assert.equal(a,b);k*=a},
    roundRect(a,b,w,h){
      assert.ok(x+a*k>=0&&x+(a+w)*k<=W);
      assert.ok(y+b*k>=0&&y+(b+h)*k<=H-62,'keycaps stay above the hold buttons');
      caps.push([a,a+w]);
    },
    fillText(text,a,b,w){
      assert.ok(x+a*k>=0&&x+(a+w)*k<=W+1&&y+b*k>=0&&y+b*k<=H);
      labels.push(text);
    }
  },{get:(o,key)=>o[key]??((...args)=>assert.ok(args.every(Number.isFinite)))});
  drawRescueHud(c,W,H,{},m,u,!!u.bounds,ground);
  assert.deepEqual(stack,[]);
  return labels.join(' / ');
}
test('parachute guidance follows the landing footprint and limits terrain scans',()=>{
  let reads=0;
  const shore=x=>{reads++;return x<-36010?12:-2};
  const m=recovery();
  const text=render(m,shore);
  assert.match(text,/171 FT AGL/);
  assert.match(text,/Water below/);
  assert.match(text,/Water ahead  ·  Turn left/);
  const once=reads;
  assert.ok(once>0);
  for(let i=0;i<12;i++){m.rescue.time+=1/120;render(m,shore)}
  assert.equal(reads,once);
  m.rescue.heading=-Math.PI/2;
  Object.assign(m.rescue.vel,{x:-13,z:0});
  assert.match(render(m,shore),/Open ground ahead/);
  assert.ok(reads>once);
});
test('deployment, low-altitude corrections and controls fit a phone screen',()=>{
  const finger={bounds:{top:42,bottom:30,left:12,right:12}};
  assert.match(render(recovery({deploy:.8}),clear,320,568,finger),/DEPLOYING/);
  const text=render(recovery({agl:8,sink:9}),clear,320,568,finger);
  assert.match(text,/Brake for landing/);assert.match(text,/Turn with stick/);
  assert.match(render(recovery({agl:8,bank:.6})),/Level the canopy/);
  assert.match(render(recovery({agl:8}),clear,844,390,{gamepad:true}),/Left stick/);
  assert.match(render(recovery({agl:8})),/Hold steady for landing/);
});
test('the canopy shows measured descent and brake response, and distinguishes an intentional cut',()=>{
  const active=render(recovery({brake:.806}));
  assert.match(active,/AIRBRAKE  81%/);
  assert.match(active,/25 KT.*17 FT\/S/);
  const cut=render({...recovery({status:'cut'}),online:true,respawn:4.7,returnBase:'Carrier'});
  assert.match(cut,/CHUTE CUT.*Return to Carrier in 5 s/);
  assert.doesNotMatch(cut,/PILOT LOST|BEACON ACTIVE|Turn/);
});
test('the approach scan distinguishes tree crowns, buildings and steep slopes',()=>{
  for(const kind of ['tree','structure']){
    const off=onStrike({trace(a,b){
      return a.z<26950?Object.assign(b.clone().setY(26),{kind}):null;
    }});
    try{
      assert.match(render(recovery()),kind==='tree'?/Trees ahead/:/Structure ahead/);
    }finally{off()}
  }
  assert.match(render(recovery(),x=>12+x+36000),/Steep slope ahead/);
});
test('safe recovery and the longer failed recovery show server timers and team bases',()=>{
  for(const safe of [true,false]){
    const m=recovery({status:safe?'safe':'lost',reason:safe?'Beacon transmitting':'Water landing'});
    const solo=render(m);
    assert.match(solo,safe?/BEACON ACTIVE/:/PILOT LOST.*Water landing/);
    assert.doesNotMatch(solo,/Return to/);
    Object.assign(m,{online:true,respawn:null,returnBase:safe?'Carrier':'Runway 36'});
    assert.doesNotMatch(render(m),/ in \d+ s/);
    m.respawn=safe?2.5:11.2;
    assert.match(render(m),safe?/Carrier in 3 s/:/Runway 36 in 12 s/);
  }
});

test('skydiving instructions and automatic deployment fit desktop and phone',()=>{
  const sky=recovery({deploy:0,freefall:true,agl:480,dive:.85});
  const phone={bounds:{top:42,bottom:30,left:12,right:12}};
  assert.match(render(sky,clear,320,568,phone),/FREEFALL.*DIVE.*Automatic chute.*Stick to steer/);
  assert.match(render(sky),/Steer toward clear ground.*Dive.*Slow/);
  assert.doesNotMatch(render(sky),/DEPLOYING|CANOPY OPEN/);
  assert.match(render(recovery({status:'cut',deploy:0})),/RECOVERY SKIPPED/);
});

test('freefall and canopy controls reserve separate keycaps for physical inputs',()=>{
  for(const phase of [{freefall:true,deploy:0},{deploy:1}]){
    for(const gamepad of [true,false]){
      const caps=[];
      const labels=render(recovery(phase),clear,568,320,{gamepad},caps);
      assert.equal(caps.length,gamepad?3:4);
      assert.ok(caps.every(([left],i)=>!i||caps[i-1][1]<left));
      assert.match(labels,gamepad?/Left stick .*Turn .*Up .*Dive .*Down/:/← .*→ .*Turn .*↑ .*Dive .*↓/);
      assert.match(labels,phase.freefall?/Slow$/:/Brake$/);
    }
  }
});
