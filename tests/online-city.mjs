import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Match} from '../server/simulation.mjs';
import {packFrame} from '../server/frames.mjs';
import {unpackFrame} from '../dist/multiplayer-client.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {createFormation} from '../dist/formation.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Scene,Vector3} from '../dist/three.module.js';
import {traceBuildings,resetScenery} from '../dist/settlements.js';
import {Flight} from '../dist/flight.js';
import {sortie} from '../dist/missions.js';
import {attach,presets} from '../dist/payload.js';

const city=cities[0],lots=cityLots(city),tower=lots.reduce((a,b)=>a.h>b.h?a:b);
const match=()=>new Match({mode:'teams',scenario:'low',separation:2000,match:1,
  players:[{id:'a',team:'blue'},{id:'b',team:'red'}]},()=>city.y);
const wire=frame=>unpackFrame(JSON.parse(JSON.stringify(packFrame(frame))));
function launch(game,kind='missile',gear=0){
  const a=game.actors.get('a'),bomb=kind==='bomb';
  const pos=[tower.x,city.y+tower.h+(bomb?4.905:-10),tower.z+(bomb?-200*Math.expm1(-.016)/.016:55)];
  a.pos=pos;
  return game.fire(a.id,'base:'+kind,a.life,{seq:a.seq+1,pos,rot:[0,0,0,1],speed:200,
    life:a.life,burner:0,gear,crashed:false});
}

test('team missiles and bombs strike a wall or roof without scoring or bypassing release checks',()=>{
  for(const kind of ['bomb','missile']){
    const game=match(),before=game.frame();
    assert.equal(before.cityDamage,undefined);
    assert.equal(launch(game,kind,1),false);
    assert.equal(launch(game,kind),true);
    assert.equal(launch(game,kind),false);
    game.step(1.2);
    const frame=game.frame(),event=frame.events.at(-1);
    assert.equal(event.type,'baseCity');
    assert.equal(frame.battle.rounds.length,0);
    assert.equal(frame.cityDamage.length,1);
    assert.deepEqual(frame.cityDamage[0].slice(0,2),[0,lots.indexOf(tower)]);
    assert.deepEqual(frame.scores,{blue:0,red:0});
    assert.deepEqual(frame.battle.hp,before.battle.hp);
    assert.equal(frame.battle.bombs.a,kind==='bomb'?1:2);
    assert.equal(frame.actors[0].ammo,kind==='bomb'?4:3);
    if(kind==='bomb')assert.ok(Math.abs(event.pos[1]-city.y-tower.h)<.1);
    else assert.ok(Math.abs(event.pos[2]-tower.z-tower.d/2)<.1);
    game.step(6);
    assert.equal(game.events.length,0);
    const recovered=wire(game.frame());
    assert.deepEqual(recovered.cityDamage,frame.cityDamage);
    assert.equal(match().frame().cityDamage,undefined);
  }
});

test('a rotated frontage blocks one swept segment per match, leaving the next shot clear',()=>{
  const game=match(),c=cities[2],lots=cityLots(c);
  const l=lots.find(b=>!b.core&&Math.abs(b.dx)>.3&&Math.abs(b.dz)>.3);
  const p=u=>[l.x+u*l.dx,c.y+l.h/2,l.z+u*l.dz],r=l.w/2+2;
  assert.equal(game.cityStrikes.strike(p(-r),p(r),1)[1],c.y+l.h/2);
  assert.deepEqual(game.frame().cityDamage[0].slice(0,2),[2,lots.indexOf(l)]);
  assert.equal(game.cityStrikes.strike(p(-r),p(r),2),null);
});

test('a guided missile hits the intervening tower before it can score a kill',()=>{
  const game=match(),[a,b]=game.actors.values();
  for(const [jet,offset] of [[a,55],[b,-55]]){
    jet.pos=[tower.x,city.y+tower.h-10,tower.z+offset];
    jet.updated=0;
  }
  game.step(.95);
  assert.ok(game.fire(a.id,b.id,a.life));
  game.step(1.2);
  assert.equal(game.events.at(-1).type,'miss');
  assert.equal(game.shots.length,0);
  assert.ok(b.alive);
  assert.equal(a.kills,0);
  assert.deepEqual(game.frame().cityDamage[0].slice(0,2),[0,lots.indexOf(tower)]);
});

test('a fresh formation restores city collision loss from history after the event expires',async()=>{
  const scene=new Scene(),fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=fetch}
  const game=match();
  const before=wire(game.frame()),fires=[];
  const sight=createFormation({id:'a',frame:before,sample:()=>before,send(){},
    async fire(mark){fires.push(mark)}});
  const pilot=new Flight({pos:[tower.x,city.y+tower.h-10,tower.z+55],hdg:0,
    speed:200,throttle:.62},ground,()=>{});
  const mission=Object.assign(sortie(0,{}),{online:true,playerId:'a',baseMode:'missile',action:true});
  attach(pilot,mission,presets.Dogfight);
  sight.update(pilot,mission,0,()=>{},()=>{});
  assert.deepEqual(fires,['base:missile']);
  assert.ok(mission.prediction.hit);
  assert.ok(launch(game));game.step(.2);
  assert.ok(Math.abs(mission.prediction.point.z-game.events.at(-1).pos[2])<.1);
  game.step(6);
  const frame=wire(game.frame());
  assert.equal(frame.events.length,0);
  const p=new Vector3(tower.x,city.y+tower.h-10,tower.z);
  for(const id of ['a','b']){
    resetScenery();
    assert.ok(traceBuildings(p,p));
    const net={id,frame,sample:()=>frame,send(){}};
    const formation=createFormation(net),f=new Flight(game.actors.get(id).spawn,ground,()=>{});
    const m=Object.assign(sortie(0,{}),{online:true,playerId:id,air:true});
    attach(f,m,presets.Dogfight);
    const count=()=>scene.getObjectsByProperty('name','Scorched lots').length;
    for(let i=0;i<2;i++){
      formation.update(f,m,.05,()=>{},()=>{});
      assert.equal(traceBuildings(p,p),null);
      assert.equal(count(),1);
    }
  }
  resetScenery();
});

test('blast reaches nearby subdivision roofs in the shared room without repeat credit',()=>{
  const game=match(),target=lots.find(l=>l.district==='suburb');
  const start=[target.x,city.y+200,target.z],end=[target.x,city.y,target.z];
  const hit=game.cityStrikes.strike(start,end,1,43);
  assert.ok(hit);
  const before=wire(game.frame()).cityDamage;
  assert.ok(before.length>1);
  assert.equal(new Set(before.map(e=>e[1])).size,before.length);
  assert.equal(game.cityStrikes.strike(start,end,2,43),null);
  assert.deepEqual(wire(game.frame()).cityDamage,before);
});
