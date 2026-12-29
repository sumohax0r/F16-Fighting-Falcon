import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {elevationMap,ground} from '../dist/terrain.js';
import {chartBounds,chartGround} from '../dist/chart.js';
import {chartLabels,labelLeader} from '../dist/chart-labels.js';
import {chartPlaces} from '../dist/chart-places.js';
import {cities} from '../dist/skyline-plan.js';
import {landmarks} from '../dist/landmarks.js';
import {regionStarts} from '../dist/region-starts.js';
import {portX,portZ} from '../dist/port-site.js';
import {hamletLayout} from '../dist/roadside.js';
import {campaign,missions,sortie,tick} from '../dist/missions.js';
import {Flight,position} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {campaignRoute} from '../dist/chart-campaign.js';
import {sortieRoute} from '../dist/chart-sorties.js';

test('only the original 4096 × 4096 elevation survey contains land on the chart',async t=>{
  t.mock.method(globalThis,'fetch',async url=>new Response(await readFile(url)));
  await elevationMap();
  const {x,z,span}=chartBounds;
  assert.deepEqual([x,z,span],[-1608*25,-2448*25,4096*25]);
  // A displaced runway is land in the repeating flight heightfield. Check
  // every adjoining tile against the chart's independent open-water border.
  for(const p of [...cities,{x:2000,z:0}]){
    assert.ok(ground(p.x,p.z)>0);
    assert.equal(chartGround(p.x,p.z),ground(p.x,p.z));
    for(const i of [-1,0,1])for(const j of [-1,0,1]){
      if(i||j)assert.ok(chartGround(p.x+i*span,p.z+j*span)<0);
    }
  }
});

test('geographic labels use world coordinates and cover the settlements and regional starts',()=>{
  const places=chartPlaces(),{x,z,span}=chartBounds;
  assert.equal(new Set(places.map(p=>p.id)).size,places.length);
  for(const p of places){
    assert.ok(p.name&&p.kind&&p.x>=x&&p.x<x+span&&p.z>=z&&p.z<z+span,p.name);
  }
  const regions=regionStarts.filter(r=>r.focus).map(({name,focus:[x,z]})=>({name,x,z}));
  for(const p of [...cities,...landmarks,...regions,{name:'Summit Ferry',x:portX,z:portZ}]){
    const found=places.filter(q=>q.name.toUpperCase()===p.name.toUpperCase());
    assert.equal(found.length,1,p.name);
    assert.deepEqual([found[0].x,found[0].z],[p.x,p.z],p.name);
  }
  for(const {name,curves} of hamletLayout()){
    const town=places.find(p=>p.kind==='town'&&p.name.toLowerCase()===name.toLowerCase());
    assert.ok(town,name);
    const lanes=curves.flatMap(c=>c.points);
    assert.ok(lanes.some(([x,z])=>Math.hypot(x-town.x,z-town.z)<300),name);
  }
});

test('nearby labels avoid one another, marker symbols and controls on narrow charts',()=>{
  for(const [w,h] of [[375,660],[740,240],[1280,720]]){
    const x=w/2,y=h/2,controls=[w-62,y-80,w,y+80];
    const layout=chartLabels(w,h,w<600||h<350,[controls]);
    layout.reserve(x,y,22);
    const used=[controls,[x-22,y-22,x+22,y+22]];
    for(const [u,v] of [[x,y],[x+2,y],[x-2,y],[x,y+4],[x,y-4],[w-1,y],[1,1]]){
      const box=layout.place(u,v,86,16);
      assert.ok(box,w+' × '+h+' at '+u+','+v);
      const [l,t,r,b]=box;
      assert.ok(l>=0&&t>=0&&r<=w&&b<=h);
      assert.equal(r-l,86);assert.equal(b-t,16);
      for(const [a,c,d,e] of used)assert.ok(l>=d||r<=a||t>=e||b<=c);
      assert.ok(!layout.room(...box));
      used.push(box);
    }
    assert.equal(layout.place(-1,y,60,16),null);
    assert.equal(layout.place(x,y,w+1,16),null);
  }
  const [[start],[end]]=labelLeader(30,50,[100,40,150,60],12);
  assert.equal(start,42);
  assert.ok(end>start&&end<100);
});

test('fractional panning moves a dense cluster without flipping its labels',()=>{
  function cluster(x,z){
    const layout=chartLabels(1200,840,false);
    const pins=Array.from({length:25},(_,i)=>[x+116*Math.sin(i),z+92*Math.cos(i)]);
    for(const p of pins)layout.reserve(...p,5);
    return pins.map(p=>layout.place(...p,86.14,18.72));
  }
  const start=cluster(600,420),pan=cluster(600.101,420.372);
  for(const [i,box] of start.entries()){
    if(!box){assert.equal(pan[i],null);continue}
    assert.ok(pan[i]);
    for(let j=0;j<4;j++)assert.ok(Math.abs(pan[i][j]-box[j]-(j%2?.372:.101))<1e-5);
  }
});

const quiet=()=>{};
const coord=({x,y,z})=>[x,y,z];
function checkRoute(m,route){
  const {points,index,contacts}=route,active=points[index];
  assert.ok(active,missions[m.id].name);
  assert.deepEqual(coord(active),coord(m.target),missions[m.id].name);
  for(const p of [...points,...contacts]){
    assert.ok(p.label?.trim()&&coord(p).every(Number.isFinite),missions[m.id].name);
  }
  return active;
}

test('all campaign chapters and board sorties track the live objective without rerouting the flight',()=>{
  const board=[21,20,22,23,24,18,25];
  for(const id of [...campaign,...board]){
    const m=sortie(id,{difficulty:1}),f=new Flight(missions[id].start,ground,quiet);
    attach(f,m);
    const route=campaign.includes(id)?campaignRoute:sortieRoute;
    for(const dt of [0,1/60]){
      if(dt)tick(f,m,dt,quiet,quiet,ground);
      const state=[m.index,...coord(m.target),...m.path.map(coord)];
      checkRoute(m,route(m));
      assert.deepEqual([m.index,...coord(m.target),...m.path.map(coord)],state,missions[id].name);
    }
  }
});

test('live escorts retain their onward route and undiscovered mines stay off the map',()=>{
  const m=sortie(26);
  m.target.z-=400;
  const route=campaignRoute(m);
  assert.equal(checkRoute(m,route).label,'MERCY');
  assert.ok(route.points.some(p=>p.z===m.path.at(-1).z&&p.x===m.path.at(-1).x));
  assert.deepEqual(campaignRoute(sortie(27)).points.map(p=>p.label),
    ['FIR HILL','CEDAR RIDGE','SOUTH BLUFF','LISTENING BOAT']);
  for(const c02 of [false,true]){
    const boat=sortie(28,{storyFlags:{c02}}),plan=campaignRoute(boat);
    assert.equal(checkRoute(boat,plan).label,c02?'SHORE BATTERY':'WHITE PENNANT');
    assert.ok(![...plan.points,...plan.contacts].some(p=>/MINE|BUOY/.test(p.label)));
  }
});

test('board labels distinguish ship targets, exit and photo gates',()=>{
  const ships=sortie(21);
  assert.deepEqual(sortieRoute(ships).points.map(p=>p.label),['TENDER','SUPPLY SHIP','EXIT']);
  const race=sortie(25),{points}=sortieRoute(race);
  assert.equal(points.length,race.path.length);
  assert.deepEqual(points.map(coord),race.path.map(coord));
  assert.deepEqual(points.flatMap((p,i)=>p.label.includes('PHOTO')?[i+1]:[]),missions[25].boards);
});

test('a moving intercept leaves the Double or Nothing briefing route intact',()=>{
  const m=sortie(23),{jets}=m.storyFlight;
  m.index=2;
  jets[0].hidden=jets[1].hidden=true;
  m.target=jets[2].pos;
  m.target.x+=800;
  const plan=sortieRoute(m);
  assert.equal(checkRoute(m,plan).label,'GOLD');
  assert.deepEqual(plan.track.map(coord),m.path.map(coord));
  assert.ok(plan.contacts.every(p=>!['RED','BLUE','GOLD'].includes(p.label)));
});

test('free flight keeps air and surface contacts separate as the pilot switches targets',()=>{
  const jet=position(-1100,1760,5200),radar=position(1230,70,-4460);
  const m={id:0,sandbox:true,foe:{pos:jet},site:{aim:radar},surfaceLabel:'RADAR'};
  for(const air of [true,false]){
    Object.assign(m,{air,target:air?jet:radar,lead:air?radar:jet});
    const plan=sortieRoute(m);
    assert.equal(checkRoute(m,plan).label,air?'JET':'RADAR');
    assert.deepEqual(plan.contacts.map(p=>p.label),[air?'RADAR':'JET']);
    assert.deepEqual(coord(plan.contacts[0]),coord(m.lead));
  }
});

test('multiplayer marks the lock once and applies HUD range and identification limits to other pilots',()=>{
  const target=position(100,900,440);
  const actors=[
    ['Own',0,'blue'],['Rival',100],['Down',200],['Close',1400],['Far',5600,'blue'],['Beyond',21000]
  ].map(([name,x,team='red'],id)=>({id,name,team,alive:name!=='Down',pos:[x,900,440]}));
  const m={id:0,air:true,online:true,sandbox:true,playerId:0,targetId:1,target,networkFrame:{actors}};
  const plan=sortieRoute(m);
  assert.equal(checkRoute(m,plan).label,'RIVAL');
  assert.deepEqual(plan.points.map(p=>p.label),['RIVAL']);
  assert.deepEqual(plan.contacts.map(p=>p.label).sort(),['ALLY','CLOSE']);
});
