import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/three.module.js';
import {Flight,position} from '../dist/flight.js';
import {drawHud} from '../dist/hud.js';
import {sortie} from '../dist/missions.js';
import {attach} from '../dist/payload.js';

function battle(){
  const f=new Flight({pos:[0,1500,0],speed:215,hdg:0,throttle:.6},()=>0,()=>{});
  const cam=new PerspectiveCamera(60,16/9,.1,80000);
  cam.position.copy(f.pos);cam.updateMatrixWorld();
  const a={pos:position(-150,1500,-1450),id:'one',label:'Bandit 1',selected:true,lock:1};
  const b={pos:position(490,1560,-1420),id:'two',label:'Bandit 2',selected:false,lock:1};
  const m=Object.assign(sortie(0,{enemies:true,wingman:true}),{
    airTracks:[a,b],target:a.pos,air:true,ready:true,button:'Fire',code:'LOCK',aim:1
  });
  attach(f,m,{});
  function render(hide=false){
    const arcs=[],labels=[],moves=[],turns=[];
    const ctx=new Proxy({
      strokeText(){},measureText:t=>({width:t.length*7}),
      arc(x,y,r){arcs.push({x,y,r})},
      fillText(t,x,y){labels.push({t,x,y})},
      translate(x,y){moves.push({x,y})},
      rotate(a){turns.push(a)}
    },{get:(o,k)=>o[k]??((...args)=>assert.ok(args.every(Number.isFinite),k))});
    drawHud(ctx,1280,720,f,m,cam,{},1,0,{},hide,0,false);
    return {arcs,labels,moves,turns};
  }
  return {cam,a,b,m,render};
}

test('the visor distinguishes primary and secondary locks and shows a launch without moving its marker',()=>{
  const {cam,m,a,b,render}=battle();
  cam.userData.seekerOnGlass=true;
  const first=render();
  assert.equal(first.arcs.length,1,'physical display owns the primary ring');
  const second=first.labels.find(l=>l.t==='LOCK');
  assert.ok(second.x>640&&first.labels.some(l=>l.t.startsWith('LOCK  ')&&l.x<640));
  a.selected=false;a.away=true;a.lock=0;b.selected=true;
  m.target=b.pos;
  const next=render();
  assert.ok(next.labels.some(l=>l.t==='AWAY'&&l.x<640));
  assert.ok(next.labels.some(l=>l.t.startsWith('LOCK  ')&&l.x>640));
  assert.equal(next.arcs.length,0);
  assert.equal(render(true).labels.length,0);
});

test('outside the combiner the selected contact follows freelook, then points to the correct edge',()=>{
  const {cam,m,a,render}=battle();
  cam.userData.seekerOnGlass=false;
  const before=render();
  assert.equal(before.arcs.length,2);
  cam.rotation.y=.3;cam.updateMatrixWorld();
  const turned=render();
  assert.ok(turned.arcs[0].x>before.arcs[0].x+120);
  cam.rotation.y=0;cam.updateMatrixWorld();
  m.airTracks=[a];
  for(const side of [1,-1]){
    a.pos.set(side*500,1500,1400);
    const view=render();
    assert.equal(view.labels.length,0);
    assert.equal(view.arcs.length,0);
    assert.ok((view.moves[0].x-640)*side>550);
    assert.ok(Math.cos(view.turns[0])*side>.9);
  }
});

test('manual bombs keep hostile contacts and strike sites visible without a false lock',()=>{
  const {m,a,b,render}=battle();
  Object.assign(m,{freeAim:true,air:false,airTracks:undefined,foe:a,site:{aim:b.pos},target:null,surfaceLabel:'SHIP'});
  const view=render();
  assert.deepEqual(view.labels.map(l=>l.t),['SHIP']);
  assert.equal(view.arcs.length,0);
  m.site.disabled=true;
  assert.equal(render().labels.length,0);
});
