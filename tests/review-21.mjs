import test from 'node:test';
import assert from 'node:assert/strict';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {prepareOperation} from '../dist/operations.js';
import run from '../dist/breakwater.js';

const sea=()=>0,quiet=()=>{};
function inbound(time){
  const f=new Flight({...run.spec.start,pos:[-18900,360,1600]},sea,quiet);
  const m=prepareOperation({id:21,index:0,difficulty:1,path:run.spec.route.map(p=>position(...p))});
  const s=m.storyFlight={actors:[]},sounds=[];
  m.target=m.path[0];
  run.prepare(m,s);
  attach(f,m,{});
  m.armed=true;m.phase=1;f.time=time;
  function tick(action=false){
    // Match the per-frame HUD reset performed by story-flights.
    m.ready=false;m.button='';m.aim=0;m.action=action;
    run.tick(f,m,1/60,sound=>sounds.push(sound),quiet,sea,s);
    f.pos.addScaledVector(f.forward,f.speed/60);
    f.time+=1/60;
  }
  return {f,m,tick,sounds};
}

test('Breakwater withholds release and acquisition if the tender will launch first',()=>{
  const {m,tick,sounds}=inbound(136.1);
  tick();
  assert.match(m.text,/Impact after launch/i);
  assert.equal(m.ready,false);
  tick(true);
  assert.equal(m.shots,0);
  assert.equal(sounds.includes('locked'),false);
});

test('Breakwater accepts deck contact before launch even when the center estimate is late',()=>{
  for(const start of [134.1,135.2]){
    const {m,f,tick}=inbound(start);
    tick(true);
    const bomb=m.bomb;
    assert.ok(bomb,m.text);
    assert.equal(start+bomb.time>145,start===135.2);
    while(m.bomb&&!f.failure&&f.time<146)tick();
    assert.equal(bomb.result,'hit',f.failure);
    assert.ok(m.ships[0].hitTime<145);
  }
});

test('Breakwater sounds acquisition once on each uninterrupted green window',()=>{
  const {f,m,tick,sounds}=inbound(90);
  for(const bank of [0,.6,0]){
    f.bank=bank;
    for(let i=0;i<10;i++)tick();
    assert.equal(m.ready,bank===0);
  }
  assert.equal(sounds.filter(sound=>sound==='locked').length,2);
});

test('Breakwater gives one distinct reminder in the last half-second of a green window',()=>{
  const {m,tick,sounds}=inbound(90);
  const reminders=[];
  for(let i=0;i<100;i++){
    const count=sounds.length;
    tick();
    if(sounds.slice(count).includes('select')){
      assert.ok(m.ready);
      reminders.push(m.drop.seconds+m.drop.window);
    }
  }
  assert.equal(reminders.length,1);
  assert.ok(reminders[0]>0&&reminders[0]<=.5);
  assert.equal(sounds.filter(sound=>sound==='locked').length,1);
  assert.equal(m.ready,false);
});
