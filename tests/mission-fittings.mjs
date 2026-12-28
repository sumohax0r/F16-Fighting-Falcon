import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3,PerspectiveCamera} from '../dist/three.module.js';
import {createSortieLayer} from '../dist/sortie-models.js';
import {recorder} from '../dist/recorder.js';
import {Flight} from '../dist/flight.js';
import {sortie,missions} from '../dist/missions.js';
import {weather} from '../dist/atmosphere.js';

test('hidden surface actors break up only at a matching impact and release their slots',()=>{
  for(const [kind,label,hitKind,offset] of [
    ['launcher','Roadblock','ground',12],['beacon','Mine buoy','water',10],
    ['boat','North gunboat','ground',0],['boat','White pennant','water',0],
    ['ferry','Survey','water',0],['beacon','Hospital feeder','terrain',0]
  ]){
    const scene=new Scene(),draw=createSortieLayer(scene);
    const actor={kind,label,pos:new Vector3(),hidden:true,hostile:label==='North gunboat'};
    const mission={storyFlight:{actors:[actor]}};
    const frame=time=>draw({time},mission);
    frame(0);
    assert.equal(scene.children.length,0);
    const p=new Vector3(0,offset,0);
    if(hitKind==='terrain')Object.assign(mission,{burstGround:true,burst:p,burstTime:1});
    else mission.impacts=[{kind:hitKind,pos:p,time:1}];
    frame(.9);
    assert.equal(scene.children.length,0);
    frame(1.3);
    const [wreck]=scene.children;
    assert.equal(wreck.children.length,4,label);
    const poses=()=>wreck.children.map(o=>[...o.position,...o.quaternion]);
    const initial=poses();
    assert.ok(initial.flat().every(Number.isFinite));
    frame(2);
    assert.notDeepEqual(poses(),initial);
    frame(4.5);
    assert.equal(scene.children.length,0);
    frame(1.3);
    assert.equal(scene.children[0],wreck);
    assert.deepEqual(poses(),initial);
    actor.hidden=false;
    frame(1.3);
    assert.equal(scene.children.length,1);
    assert.equal(wreck.parent,null);
  }
});

test('simultaneous launcher losses share intact buffers after distance changes',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const camera=new PerspectiveCamera(60,16/9,1,40000);
  const actors=[0,200].map(x=>({kind:'launcher',pos:new Vector3(x,0,-2200)}));
  const m={storyFlight:{actors}};
  draw({time:0},m,camera,1080);
  const body=scene.children[0].children[0].geometry;
  for(const a of actors)a.hidden=true;
  m.impacts=actors.map(({pos},i)=>({time:i+.5,pos,kind:'ground'}));
  draw({time:1.75},m,camera,1080);
  assert.equal(scene.children.length,2);
  for(const wreck of scene.children){
    for(const pivot of wreck.children)
      assert.equal(pivot.children[0].geometry.attributes.position,body.attributes.position);
    assert.ok(visibleTriangles(wreck)>body.index.count/3);
  }
  draw({time:2},null,camera,1080);
  assert.equal(scene.children.length,0);
});

test('tape damage is discrete and references the sampled actors on every seek',()=>{
  const tape=recorder(),f=new Flight(missions[0].start,()=>0,()=>{}),m=sortie(0),w=weather(1);
  const actors=['truck','boat','boat','ferry','pier','pier','boat'].map(kind=>({
    kind,label:'',pos:new Vector3()
  }));
  const [truck,boat,other,ferry,a,b,tug]=actors;
  const s=m.storyFlight={actors,truck,boat,ferry,tug,hull:3,hits:0,lanes:[{ship:other,hits:0}],
    gates:[{open:0,p:{z:12},leaves:[a,b]}]};
  tape.record(f,m,w,0);
  f.time=.5;s.hits=2;s.hull=1;s.disabled=true;s.lanes[0].hits=1;
  tape.record(f,m,w,0);
  s.gates[0].p.z=80;s.gates[0].leaves.reverse();s.lanes[0].hits=3;
  for(const t of [.5,.35,.5]){
    const frame=tape.sample(t).op.storyFlight;
    assert.notEqual(frame.truck,truck);
    assert.equal(frame.truck,frame.actors[0]);
    assert.equal(frame.boat,frame.actors[1]);
    assert.equal(frame.lanes[0].ship,frame.actors[2]);
    assert.equal(frame.ferry,frame.actors[3]);
    assert.equal(frame.gates[0].leaves[0],frame.actors[4]);
    assert.equal(frame.tug,frame.actors[6]);
    assert.equal(frame.gates[0].p.z,12);
    assert.equal(frame.hits,t===.5?2:0);
    assert.equal(frame.disabled,t===.5);
    assert.equal(frame.hull,t===.5?1:3);
    assert.equal(frame.lanes[0].hits,t===.5?1:0);
  }
});

function visibleTriangles(root){
  let count=0;
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry;
    count+=Math.min(g.drawRange.count,(g.index??g.attributes.position).count)/3;
  });
  return count;
}

test('station fittings follow zoom, including a close clone of a distant station',()=>{
  const scene=new Scene(),draw=createSortieLayer(scene);
  const camera=new PerspectiveCamera(60,16/9,1,40000);
  const actors=[-2200,-30].map(z=>({kind:'station',pos:new Vector3(0,0,z)}));
  const mission={storyFlight:{actors}};
  draw({time:0},mission,camera,1080);
  const [far,near]=scene.children,full=visibleTriangles(near);
  assert.ok(full>visibleTriangles(far));
  mission.sensor=true;
  draw({time:1},mission,camera,1080);
  assert.equal(visibleTriangles(far),full);
  actors[0].hidden=true;
  mission.sensor=false;
  draw({time:0},mission,camera,1080);
  assert.equal(scene.children.length,1);
  assert.equal(visibleTriangles(scene.children[0]),full);
});

test('launch flooding and ferry breaches follow story hits through slot reuse and retry',()=>{
  for(const kind of ['boat','ferry']){
    const scene=new Scene(),draw=createSortieLayer(scene);
    const actors=[0,1].map(x=>({kind,label:'Civilian',pos:new Vector3(x,0,0)}));
    const storyFlight={actors,[kind]:actors[0]};
    const frame=hits=>{
      Object.assign(storyFlight,{hits,hull:3-hits});
      draw({time:hits},{storyFlight});
      return scene.children.map(visibleTriangles);
    };
    const [clean]=frame(0);
    const [first,other]=frame(1);
    assert.ok(first>clean);
    assert.equal(other,clean);
    const [second]=frame(2);
    assert.ok(second>first);
    if(kind==='boat')assert.ok(scene.children[0].position.y<0);
    actors.reverse();
    assert.deepEqual(frame(2),[clean,second]);
    assert.deepEqual(frame(0),[clean,clean]);
    assert.equal(scene.children[1].position.y,0);
  }
});
