import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {airport,carrier,gearY} from '../dist/airfields.js';
import {baseCue,baseContains,maxHp,pointLimit} from '../dist/base-profile.js';

function setup(mode='teams',ground=()=>0){
  const players=[{id:'a',name:'Alpha',team:'blue'},{id:'b',name:'Bravo',team:'red'}];
  const game=new Match({mode,players:mode==='teams'?players:players.slice(0,1),
    match:1,scenario:'low',separation:4000},ground);
  const [blue,red]=game.actors.values();
  return {game,blue,red};
}

// Put a synthetic flight at the start of its final pass. Every release
// goes through the real room validation, arc solver and collision checks.
function pass(game,a,kind='bomb',offset=0){
  const base=a.team==='blue'?carrier:airport;
  const bomb=kind==='bomb',speed=200,pitch=bomb?0:-Math.atan(.2);
  const dz=bomb?-speed*Math.expm1(-.016*4)/.016:1000;
  const pos=[base.x+offset,base.y+(bomb?9.81*8:200),base.z+dz];
  const rot=[Math.sin(pitch/2),0,0,Math.cos(pitch/2)];
  const pose={pos,rot,gear:0,speed,burner:0,seq:a.seq+1,life:a.life,crashed:false};
  Object.assign(a,{pos,rot});
  assert.ok(game.state(a.id,pose));
  return pose;
}
const fire=(game,a,kind='bomb',pose)=>game.fire(a.id,'base:'+kind,a.life,pose);
const own=(a)=>a.team==='blue'?airport:carrier;
function service(game,a,base=own(a)){
  const pos=[base.x,base.y+gearY,base.z];
  a.pos=pos;
  for(let i=0;i<=20;i++){
    if(i)game.step(.25);
    assert.ok(game.state(a.id,{seq:a.seq+1,life:a.life,pos,rot:[0,0,0,1],
      speed:0,gear:1,burner:0,crashed:false}));
  }
}

test('team bases use deck and surveyed pavement, excluding water and grass',()=>{
  assert.equal(baseContains('red',carrier.x,carrier.z),true);
  assert.equal(baseContains('red',carrier.x+90,carrier.z),false);
  assert.equal(baseContains('red',carrier.x,carrier.z+170),true);
  assert.equal(baseContains('red',carrier.x,carrier.z+carrier.halfLength+1),false);
  assert.equal(baseContains('blue',airport.x,airport.z),true);
  assert.equal(baseContains('blue',airport.x+60,200),false);
});

test('a visible unpowered fall reaches the exact deck and scores two points once',()=>{
  const {game,blue}=setup();
  const pose=pass(game,blue);
  const cue=baseCue({pos:{x:pose.pos[0],y:pose.pos[1],z:pose.pos[2]},
    speed:pose.speed,forward:{x:0,y:0,z:-1}},'red','bomb');
  assert.ok(cue.inRange&&cue.hit&&Math.abs(cue.time-4)<1e-6);
  assert.equal(fire(game,blue),true);
  assert.equal(blue.bombs,1);assert.equal(blue.ammo,4);
  assert.equal(fire(game,blue),false);
  game.step(1);
  const frame=game.frame(),packed=packFrame(frame);
  const round=frame.battle.rounds[0];
  assert.deepEqual(packed[8],frame.battle);
  assert.deepEqual(unpackFrame(packed),frame);
  assert.equal(packed[7],false);
  assert.deepEqual(packed[6][0].slice(6),['bomb',round.id]);
  assert.equal(round.kind,'bomb');
  assert.ok(round.pos[1]<pose.pos[1]&&round.pos[1]>carrier.y);
  assert.ok(pose.pos[2]-round.pos[2]<pose.speed);
  game.step(3.05);
  const event=game.events.at(-1);
  assert.deepEqual([event.type,event.roundId,event.from,event.to],['baseHit',round.id,'a','red']);
  assert.deepEqual(event.pos,[carrier.x,carrier.y,carrier.z]);
  assert.equal(game.scores.blue,2);assert.equal(game.battle.hp.red,maxHp-4);
  assert.equal(frame.battle.hp.red,maxHp);
  game.step(1);assert.equal(game.scores.blue,2);
});

test('deck misses and intervening terrain consume inventory without damage',()=>{
  for(const [offset,ground] of [[120,()=>0],[0,()=>220]]){
    const {game,blue}=setup('teams',ground);
    pass(game,blue,'bomb',offset);
    assert.ok(fire(game,blue));
    game.step(4.5);
    assert.equal(game.events.at(-1).type,'baseMiss');
    assert.equal(game.battle.hp.red,maxHp);
    assert.equal(game.scores.blue,0);assert.equal(blue.bombs,1);
  }
});

test('four direct missile hits equal one bomb and share the air-to-air magazine',()=>{
  const {game,red}=setup();
  for(let i=1;i<=4;i++){
    pass(game,red,'missile');
    assert.ok(fire(game,red,'missile'));
    assert.equal(fire(game,red,'missile'),false);
    game.step(3.1);
    assert.equal(game.battle.hp.blue,maxHp-i);
    assert.equal(game.scores.red,i===4?2:0);
  }
  pass(game,red,'missile');
  assert.equal(fire(game,red,'missile'),false);
  assert.equal(red.ammo,0);assert.equal(red.bombs,2);
});

test('stale, forged, distant and airborne rearm requests cannot create a base strike',()=>{
  const {game,blue}=setup();
  const pose=pass(game,blue);
  for(const changes of [{seq:pose.seq},{life:0},{pos:[0,700,0]},{crashed:true},{rot:[0,0,0,5]}]){
    assert.equal(fire(game,blue,'bomb',{...pose,seq:blue.seq+1,...changes}),false);
  }
  assert.equal(blue.bombs,2);
  game.step(.57);assert.equal(fire(game,blue),false);
  assert.equal(fire(game,blue,'bomb',{...pose,seq:blue.seq+1}),true);
  game.step(4.1);pass(game,blue);
  assert.ok(fire(game,blue));game.step(4.1);
  pass(game,blue);assert.equal(fire(game,blue),false);
  service(game,blue,carrier);assert.equal(blue.bombs,0);
  service(game,blue);assert.equal(blue.bombs,2);
  blue.pos=[carrier.x,500,carrier.z+18000];blue.updated=game.time;blue.speed=200;blue.gear=0;
  assert.equal(fire(game,blue),false);
});

test('fifteen direct hits destroy a base, freeze the final frame and award victory',()=>{
  const {game,blue,red}=setup();
  for(let i=0;i<15;i++){
    if(!blue.bombs)service(game,blue);
    assert.equal(game.won,false);
    pass(game,blue);
    assert.ok(fire(game,blue));
    game.step(4.1);
  }
  const frame=game.frame();
  assert.deepEqual(frame.battle.hp,{blue:60,red:0});
  assert.equal(frame.battle.reason,'base');assert.equal(frame.battle.winner,'blue');
  assert.equal(frame.won,true);assert.equal(frame.scores.blue,30);
  assert.deepEqual(frame.battle.rounds,[]);
  assert.equal(packFrame(frame)[7],true);
  const frozen=JSON.stringify(frame);
  game.down(red,blue);game.step(6);
  assert.equal(JSON.stringify(game.frame()),frozen);
});

test('dogfight points can end a round with a surviving base',()=>{
  const {game,red,blue}=setup();
  game.scores.red=pointLimit-3;
  pass(game,red);assert.ok(fire(game,red));game.step(4.1);
  assert.equal(game.scores.red,pointLimit-1);
  game.down(blue,red);
  assert.equal(game.won,true);assert.equal(game.battle.winner,'red');
  assert.equal(game.battle.reason,'points');assert.equal(game.scores.red,pointLimit);
  assert.equal(game.battle.hp.blue,56);
});

test('co-op does not expose base combat or change the compact protocol',()=>{
  const {game,blue}=setup('coop');
  pass(game,blue);
  assert.equal(fire(game,blue),false);
  assert.equal(game.frame().battle,undefined);
  assert.equal(packFrame(game.frame()).length,7);
});
