import test from 'node:test';
import assert from 'node:assert/strict';
import {Match} from '../server/simulation.mjs';
import {frameLine} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {createFormation} from '../dist/formation.js';
import {Flight} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';
import {attach,presets} from '../dist/payload.js';
import {handoffDelay} from '../dist/air-tracks.js';

const quiet=()=>{},dt=.05;
function exercise(count=2,mode='teams'){
  let ridge=false;
  const ground=x=>ridge&&x>20?3000:0;
  const players=new Map(['pilot',...Array.from({length:mode==='coop'?0:count},(_,i)=>'red'+i)]
    .map((id,i)=>[id,{id,name:id,team:i?'red':'blue'}]));
  const match=new Match({players,mode,aiCount:count,scenario:'sea',separation:4000,match:1},ground);
  const [pilot,...foes]=match.actors.values();
  pilot.pos=[0,1500,1000];
  foes.forEach((a,i)=>{a.pos=[i*84,1500,-2850+i*10]});
  const f=new Flight({pos:pilot.pos,speed:222,hdg:0,throttle:.65},ground,quiet);
  const m=Object.assign(sortie(0),{playerId:pilot.id,online:true,air:true,sandbox:true});
  attach(f,m,presets.Dogfight);
  const compact=()=>unpackFrame(JSON.parse(frameLine(match.frame(),true)).compact);
  const sent=[],fired=[],sounds=[];
  const net={id:pilot.id,frame:compact(),room:{match:1},sample:()=>net.frame,
    send:(_,target)=>sent.push(target),
    fire:async mark=>{fired.push([mark,match.fire(pilot.id,mark,pilot.life)])}};
  const view=createFormation(net);
  function render(){
    net.frame=compact();
    view.update(f,m,dt,s=>sounds.push(s),quiet);
  }
  function step(n=1){
    for(let i=0;i<n;i++){
      for(const a of match.actors.values())if(a.alive&&!a.npc){
        const target=a===pilot?sent.at(-1):a.designated??pilot.id;
        assert.ok(match.state(a.id,{...a,target,seq:a.seq+1,crashed:false}));
      }
      f.time+=dt;match.step(dt);render();
    }
  }
  return {m,net,match,pilot,foes,step,render,sent,fired,sounds,block:()=>{ridge=true}};
}

test('a confirmed multiplayer launch promotes a locked spare with the original missile still in flight',()=>{
  const {match,pilot,m,step,render,fired,sounds}=exercise();
  step(20);
  assert.equal(m.targetId,'red0');
  assert.ok(m.ready);
  assert.deepEqual(m.airTracks.map(t=>[t.id,t.lock,t.selected,t.away]),
    [['red0',1,true,false],['red1',1,false,false]]);
  m.action=true;render();
  assert.deepEqual(fired,[['red0',true]]);
  const first=match.shots[0];
  assert.equal(match.frame().events.at(-1).roundId,first.id);
  step();
  assert.equal(m.targetId,'red1');assert.equal(m.aim,1);assert.ok(!m.ready);
  assert.equal(m.airTracks.find(t=>t.id==='red0').away,true);
  assert.equal(m.airTracks.find(t=>t.id==='red1').selected,true);
  assert.equal(m.cooldown,.65);
  m.action=true;render();
  assert.equal(fired.length,1);
  step(Math.round(handoffDelay/dt)-1);
  assert.equal(m.targetId,'red1');assert.ok(m.ready);
  assert.equal(fired.length,1,'a held or stale press must not auto-fire');
  m.action=true;render();
  assert.deepEqual(fired,[['red0',true],['red1',true]]);
  assert.equal(match.shots[0],first);
  assert.deepEqual(match.shots.map(s=>s.to),['red0','red1']);
  const serials=match.shots.map(s=>s.id);
  step(35);
  assert.equal(fired.length,2);
  assert.equal(pilot.ammo,2);
  assert.equal(sounds.filter(v=>v==='missile').length,2);
  step(30);
  assert.equal(pilot.kills,2);
  assert.deepEqual(match.events.filter(e=>e.type==='kill').map(e=>e.roundId),serials);
});

test('co-op launches keep each bandit on its own warning and defensive schedule',()=>{
  const {match,m,foes,step,render,fired}=exercise(2,'coop');
  for(const a of foes)a.pos[2]=-1120;
  step(20);
  assert.ok(foes.every(a=>a.warning));
  const [first,second]=m.targetId==='npc0'?foes:[foes[1],foes[0]];
  assert.equal(m.airTracks.length,2);
  m.action=true;render();step(14);
  assert.equal(m.targetId,second.id);assert.ok(m.ready);
  assert.ok(first.breakAt>0);assert.equal(second.breakAt,-Infinity);
  m.action=true;render();
  assert.ok(second.breakAt>first.breakAt);
  assert.deepEqual(fired,[[first.id,true],[second.id,true]]);
  assert.deepEqual(match.shots.map(s=>s.to),[first.id,second.id]);
});

test('handoff does not bypass per-contact cooldown, stale-life or launch spacing checks',()=>{
  const {match,pilot,step}=exercise(3);
  step(20);
  const fire=id=>match.fire(pilot.id,id,pilot.life);
  assert.ok(fire('red0'));
  step(13);assert.equal(fire('red1'),false);
  step();assert.equal(match.fire(pilot.id,'red1',pilot.life-1),false);
  assert.ok(fire('red1'),'spare lock remains valid before the designation pose arrives');
  step(14);
  assert.equal(fire('red0'),false);
  assert.ok(fire('red2'));
  assert.equal(pilot.ammo,1);
});

test('a missed shot at a lone fighter keeps the original three-second reload',()=>{
  const {match,pilot,m,foes,step}=exercise(1);
  foes[0].pos[0]=760;
  step(20);
  const fire=()=>match.fire(pilot.id,'red0',pilot.life);
  assert.ok(fire());
  step(59);
  assert.equal(match.events.at(-1).type,'miss');
  assert.equal(m.cooldown,.05);
  assert.equal(fire(),false);
  step();
  assert.equal(m.cooldown,0);
  assert.ok(fire());
});

test('secondary tracks respond to sight lines and never inherit a lock from a different actor',()=>{
  const {pilot,step,foes,match,m,block}=exercise(3);
  foes[2].pos[0]=2600;step(20);
  assert.equal(pilot.secondary.get('red1'),1);assert.ok(!pilot.secondary.has('red2'));
  foes[2].pos[0]=100;step(2);
  assert.ok(pilot.secondary.get('red2')<.15);
  m.switchTarget=m.action=true;step();
  assert.equal(m.targetId,'red1');assert.ok(m.ready);
  assert.equal(match.shots.length,0,'new designation needs a new button press');
  block();
  assert.equal(match.fire(pilot.id,'red1',1),false);
  step();assert.equal(m.aim,0);
  assert.equal(m.airTracks.find(t=>t.id==='red0').lock,1);
  assert.ok(!m.airTracks.find(t=>t.id==='red2'));
  match.down(foes[0]);assert.equal(pilot.secondary.size,0);
});

test('sparse multiplayer contacts round-trip in compact frames and clear in base mode',()=>{
  const {net,pilot,m,step,match}=exercise(8);
  step(20);
  assert.equal(pilot.secondary.size,3);
  assert.equal(m.airTracks.length,4);
  assert.equal(frameLine(net.frame,false),frameLine(match.frame(),false));
  m.chooseWeapon=true;step(2);
  assert.equal(m.baseMode,'bomb');
  assert.equal(m.airTracks.length,0);
  assert.equal(pilot.target,null);
  assert.equal(pilot.secondary.size,0);
  assert.equal(match.fire(pilot.id,'red1',pilot.life),false);
});

test('a multiplayer pilot sees warnings for a secondary lock as well as the primary',()=>{
  const {net,step,foes,m,pilot}=exercise();
  const [marker,wing]=foes;
  wing.team=pilot.team;wing.pos=[75,1500,960];
  marker.designated=wing.id;
  step(15);
  assert.equal(marker.target,wing.id);
  assert.equal(m.threat,.88);
  assert.deepEqual(net.frame.actors[1].tracks,[[pilot.id,.88,0]]);
  assert.equal(m.airTracks.length,1,'friendly jet must never become a spare lock');
});
