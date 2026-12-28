import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {battleResult} from '../dist/battle-hud.js';

function setup(mode,separation=2000){
  const players=['blue','red','blue'].map((team,i)=>({id:String(i),name:'Jet '+i,team}));
  const game=new Match({players,mode,scenario:'sea',match:1,separation},()=>0);
  const [blue,red,wing]=game.actors.values();
  function fly(ticks,...pilots){
    for(let i=0;i<ticks;i++){
      for(const a of pilots)if(a.alive){
        const pose={life:a.life,seq:a.seq+1,pos:a.pos,rot:a.rot,speed:221,burner:0,gear:0,recovery:true,crashed:false};
        assert.ok(game.state(a.id,pose));
      }
      game.step(.05);
    }
  }
  return {game,blue,red,wing,fly};
}
function result(game){
  const frame=game.frame();
  assert.ok(frame.won);
  assert.deepEqual(unpackFrame(JSON.parse(JSON.stringify(packFrame(frame)))),JSON.parse(JSON.stringify(frame)));
  assert.deepEqual(frame.shots,[]);
  assert.ok(frame.actors.every(a=>a.target===null&&a.lock===0));
  const final=JSON.stringify(frame);
  game.step(2);
  game.down(game.actors.get('0'),game.actors.get('1'));
  assert.equal(JSON.stringify(game.frame()),final);
  assert.equal(battleResult(frame.contest,frame.scores,'blue').title,'Victory');
  assert.equal(battleResult(frame.contest,frame.scores,'red').title,'Defeat');
}

test('Team Dogfight counts five enemy aircraft, reloads empty racks and respawns airborne',()=>{
  const {game,blue,red,wing,fly}=setup('dogfight');
  game.down(wing,blue);
  assert.equal(game.scores.blue,0);
  for(let i=1;i<=5;i++){
    if(i>1){
      fly(1,blue,red);
      assert.ok(game.fire(red.id,'contest:engage',red.life));
    }
    fly(18,blue,red);
    assert.ok(red.alive&&!red.relaunch&&red.speed>0);
    assert.ok(!game.fire(blue.id,'base:missile',blue.life));
    assert.ok(game.fire(blue.id,red.id,blue.life));
    if(i===4){assert.equal(blue.ammo,0);assert.equal(blue.cooldown,12)}
    fly(27,blue,red);
    assert.equal(game.scores.blue,i);
    assert.equal(game.won,i===5);
    if(i<5)fly(245,blue);
  }
  result(game);
});

for(const mode of ['dogfight','hill'])test(mode+' protects both airborne returns until expiry or explicit engagement',()=>{
  const {game,blue,red,fly}=setup(mode,4000);
  fly(20,blue,red);
  game.down(blue);game.down(red);
  fly(360);
  assert.ok(blue.alive&&red.alive);
  fly(20,blue,red);
  const frame=game.frame();
  assert.ok(frame.actors.slice(0,2).every(a=>a.grace&&a.target===null));
  assert.deepEqual(unpackFrame(JSON.parse(JSON.stringify(packFrame(frame)))),JSON.parse(JSON.stringify(frame)));
  assert.ok(!game.fire(red.id,blue.id,red.life));
  assert.ok(!game.fire(blue.id,'contest:engage',blue.life-1));
  if(mode==='hill')assert.equal(game.contest.control,'neutral');
  assert.ok(game.fire(blue.id,'contest:engage',blue.life));
  assert.equal(game.shots.length,0);
  game.paused=true;game.step(10);game.paused=false;
  fly(40,blue,red);
  assert.equal(blue.lock,0);assert.equal(red.lock,0);
  assert.ok(!game.fire(blue.id,red.id,blue.life));
  if(mode==='hill'){
    assert.equal(game.contest.control,'blue');
    assert.deepEqual(game.scores,{blue:2,red:0});
    assert.deepEqual(game.frame().contest.hold,{[blue.id]:2});
  }
  fly(40,blue,red);
  assert.equal(blue.lock,1);assert.equal(red.lock,1);
  if(mode==='hill')assert.equal(game.contest.control,'contested');
});

test('Hill credits both pilots for uncontested time without doubling the team clock',()=>{
  const {game,blue,wing,red,fly}=setup('hill');
  fly(20,blue,red,wing);
  red.pos[0]+=4000;
  fly(1200,blue,wing,red);
  assert.equal(game.contest.winner,'blue');
  assert.equal(blue.kills,0);
  assert.deepEqual(game.frame().contest.hold,{[blue.id]:60,[wing.id]:60});
  result(game);
});

test('Hill scores time once per team, excludes stale or low pilots and freezes during pause and contention',()=>{
  const {game,blue,red,wing,fly}=setup('hill');
  fly(20,blue,red,wing);
  assert.equal(game.contest.control,'contested');
  assert.deepEqual(game.scores,{blue:0,red:0});
  game.down(red,blue);
  assert.equal(blue.kills,1);assert.equal(game.scores.blue,0);
  fly(20,blue,wing);
  assert.equal(game.scores.blue,1);
  game.paused=true;game.step(30);game.paused=false;
  fly(30);
  assert.equal(game.contest.control,'neutral');
  assert.equal(game.scores.blue,1);
  blue.pos[1]=99;wing.pos[0]+=3100;
  fly(20,blue,wing);
  assert.equal(game.contest.control,'neutral');
  blue.pos[1]=200;
  fly(1160,blue);
  assert.equal(game.scores.blue,59);
  assert.equal(game.won,false);
  fly(11,blue);
  assert.equal(game.scores.blue,60);
  result(game);
});

test('a kill clears reacquired locks in the same snapshot as the hit',()=>{
  const {game,blue,red,fly}=setup('dogfight');
  fly(18,blue,red);
  assert.ok(game.fire(blue.id,red.id,blue.life));
  // The initial lock can come back before the missile reaches its target.
  fly(20,blue,red);
  assert.equal(blue.lock,1);
  for(let i=0;i<10&&red.alive;i++)fly(1,blue,red);
  assert.equal(red.alive,false);
  const shooter=game.frame().actors.find(a=>a.id===blue.id);
  assert.equal(shooter.target,null);
  assert.equal(shooter.lock,0);
});
