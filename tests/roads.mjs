import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3,PerspectiveCamera,Raycaster} from '../dist/three.module.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {fronts} from '../dist/atmosphere.js';
import {lanes,roads,tracks,roadCurve,streetPlan} from '../dist/roads.js';
import {span,highways,marinaRoad} from '../dist/landmarks.js';
import {expressway,deckHeight,bypassHit,junctions} from '../dist/gateway.js';
import {onField} from '../dist/field.js';
import {solidHit} from '../dist/solids.js';

const scene=new Scene(),plan=streetPlan();
let terrain;
const streets=[...roads,...lanes].filter(r=>r!==span);
before(async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  for(const road of streets)plan.survey(road,roadCurve(road));
});

test('both verges stay dry and the roadbed limits sustained grades through forks and hillside cuts',()=>{
  for(const line of [...streets,expressway]){
    const curve=roadCurve(line),length=curve.getLength(),n=Math.ceil(length/3);
    const track=tracks.includes(line),motorway=line===expressway;
    const radius=track?2.6:motorway?12.5:roads.includes(line)?9.63:4.63;
    const height=motorway?(x,z)=>deckHeight(x,z,ground):ground;
    const samples=[];
    for(let i=0;i<=n;i++){
      const {x,z}=curve.getPointAt(i/n),t=curve.getTangentAt(i/n);
      const a=height(x+t.z*radius,z-t.x*radius),b=height(x-t.z*radius,z+t.x*radius);
      assert.ok(Math.min(a,b)>0,'submerged road at '+[x,z]);
      assert.ok(Math.abs(a-b)/(2*radius)<.152,'tilted shoulder at '+[x,z]);
      samples.push(height(x,z));
      if(i>=8){
        const grade=Math.abs(samples[i]-samples[i-8])/(8*length/n);
        assert.ok(grade<(track?.155:motorway?.07:.135),'grade '+grade+' at '+[x,z]);
      }
    }
  }
});

test('street tiles and multi-way junctions have continuous pavement without duplicate patches',()=>{
  const bins=new Map(),faces=[];
  function overlaps(x,z){
    const bin=bins.get(Math.floor(x/24)*65536+Math.floor(z/24))||[];
    return bin.filter(poly=>poly.every(([a,b],i)=>{
      const [u,v]=poly[(i+1)%poly.length];
      return (v-b)*(x-a)-(u-a)*(z-b)>=-1e-8;
    })).length;
  }
  const centre=poly=>poly.reduce(([u,v],[x,z])=>[u+x/poly.length,v+z/poly.length],[0,0]);
  plan.emit(poly=>{
    faces.push(poly);
    const xs=poly.map(p=>p[0]/24),zs=poly.map(p=>p[1]/24);
    for(let i=Math.floor(Math.min(...xs));i<=Math.max(...xs);i++){
      for(let j=Math.floor(Math.min(...zs));j<=Math.max(...zs);j++){
        const id=i*65536+j;
        if(!bins.has(id))bins.set(id,[]);
        bins.get(id).push(poly);
      }
    }
  });
  for(const poly of faces)assert.equal(overlaps(...centre(poly)),1);
  for(const {quad} of plan.tiles){
    const [x,z]=centre(quad);
    assert.ok(overlaps(x,z)>0&&!onField(x,z));
  }
  for(const [x,z,dx,dz] of junctions){
    assert.equal(overlaps(x-dz*.1,z+dx*.1),1,'missing asphalt inside the mouth');
    assert.equal(overlaps(x+dz*.1,z-dx*.1),0,'road under the merging lane');
  }
});

test('Skala Bridge approaches match both deck edges and airport slip roads meet the traffic surface',()=>{
  for(const [i,road] of highways.slice(0,2).entries()){
    const approach=plan.tiles.filter(tile=>tile.road===road);
    const [x,z]=span[1-i],edges=i?approach[0].quad.slice(0,2):approach.at(-1).quad.slice(2);
    for(const [u,v] of edges){
      assert.ok(Math.abs(Math.hypot(u-x,v-z)-12.45)<1e-6);
      assert.ok(Math.abs((u-x)*1500+(v-z)*1100)<1e-5);
      assert.equal(ground(u,v),i?119:124);
    }
  }
  const {position:p,surface}=scene.getObjectByName('Airport bypass · houses').geometry.attributes;
  const tips=new Set();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),kind=surface.getZ(i);
    if(!((kind>=6&&kind<6.5)||(kind>5.3&&kind<5.5&&Math.abs(z-120)>205)))continue;
    if(kind<6)tips.add((x<2930?1:2)+(z<120?0:2));
    assert.ok(Math.abs(y-deckHeight(x,z,ground))<.002);
  }
  assert.equal(tips.size,4);
  const aircraft={ground,forward:new Vector3(1,0,0),right:new Vector3(0,0,1),pos:new Vector3(2930,39,120)};
  assert.equal(bypassHit(aircraft),false);
  aircraft.pos.y=deckHeight(2930,120,ground);
  assert.equal(bypassHit(aircraft),true);
});

test('all four Skala lanes clear both tower crossbeams and meet solid pavement at the anchorages',()=>{
  const length=Math.hypot(1500,1100),dx=1500/length,dz=1100/length;
  for(const lateral of [-8,-2.7,2.7,8])for(let i=0;i<=192;i++){
    const t=i/192,x=1100+1500*t-dz*lateral,z=-7550+1100*t+dx*lateral;
    const y=119.22+5*t+68*t*(1-t);
    const p=h=>new Vector3(x,y+h,z);
    assert.equal(solidHit(p(5),p(.3),.05),Infinity,'obstruction at '+[x,z]);
    assert.ok(solidHit(p(.3),p(-.4),.05)<1,'missing deck at '+[x,z]);
  }
});

test('paired surveys share a single curb across the seam, even on sharp bends',()=>{
  for(const [x,z] of [[2525,-5950],[-1125,1750],[2400,3975],[2280,6660],
    [240,-2000],[204,-1676],[333,-2030],[308,-1686],[2800,-92]]){
    const ends=[];
    for(const {quad,prev,next} of plan.tiles){
      for(const [a,b] of [[0,1],[2,3]]){
        if(a===0?prev:next)continue;
        if(Math.hypot((quad[a][0]+quad[b][0])/2-x,(quad[a][1]+quad[b][1])/2-z)<.001)
          ends.push([quad[a],quad[b]]);
      }
    }
    assert.equal(ends.length,2);
    for(const [i,[u,v]] of ends[0].entries()){
      const [a,b]=ends[1][1-i];
      assert.ok(Math.hypot(u-a,v-b)<.001,'broken curb at '+[x,z]);
    }
  }
});

test('the Lindvik drop-off leads down to the boatyard in walkable steps above the bank',()=>{
  const parts=['houses','yards'].map(s=>scene.getObjectByName('Lindvik · '+s));
  const probe=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(const z of [6857.6,6862.4]){
    let last=Infinity;
    for(let x=-2103.9;x<-2029;x+=.265){
      probe.ray.origin.set(x,100,z);
      const y=probe.intersectObjects(parts,false)[0]?.point.y;
      assert.ok(y>ground(x,z),'bank over pavement at '+[x,z]);
      if(last<Infinity)assert.ok(Math.abs(last-y)<.19,'abrupt drop at '+[x,z]);
      last=y;
    }
    assert.ok(Math.abs(last-3.6)<.01);
  }
});

test('Lindvik’s southern quay brings vehicles onto the lower street without a ledge or a submerged shoulder',()=>{
  const curve=roadCurve(marinaRoad),length=curve.getLength();
  assert.deepEqual(marinaRoad[0],lanes[61].at(-1));
  const road=scene.getObjectByName('Lindvik · houses');
  const probe=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  let previous;
  for(let j=0;j<160;j++){
    const s=(j+.5)/160,{x,z}=curve.getPointAt(s),t=curve.getTangentAt(s);
    for(const u of [-3.66,0,3.66]){
      const a=x-u*t.z,b=z+u*t.x;
      probe.ray.origin.set(a,100,b);
      const hits=probe.intersectObject(road,false);
      assert.equal(hits.length,1);
      const y=hits[0].point.y;
      assert.ok(y>Math.max(3.5,ground(a,b)));
      if(u===0){
        if(previous)assert.ok(Math.abs(y-previous)<.1*length/160);
        previous=y;
      }
    }
  }
  assert.ok(Math.abs(previous-3.59)<.08);
});

test('driveway mouths cut the verge once, leave the opposite kerb intact and reserve room for the gate',()=>{
  const road=roads[9],street=streetPlan();
  street.survey(road,roadCurve(road));
  const tile=street.tiles.find(t=>t.z0>10&&t.z1<70);
  const [a,b,c,d]=tile.quad;
  const x=(b[0]+c[0])/2,z=(b[1]+c[1])/2;
  street.markDriveway([x,0,z],2.6,{dx:0,dz:1,sign:1,road:9.65});
  assert.ok(!street.clearVerge(x,z+3,.5));
  assert.ok(street.clearVerge(x,z+5,.5));
  assert.ok(streetPlan().clearVerge(x,z),'the next map must have fresh reservations');
  const patches=[];
  street.emit((poly,type,t)=>{if(t===tile)patches.push({poly,type})});
  function at(x,z){
    return patches.filter(({poly})=>poly.every(([u,v],i)=>{
      const [q,r]=poly[(i+1)%poly.length];
      return (r-v)*(x-u)>(q-u)*(z-v);
    })).map(p=>p.type);
  }
  assert.deepEqual(at(x+1,z),[5.4]);
  assert.deepEqual(at(x+1,z+4.13),[6]);
  assert.deepEqual(at((a[0]+d[0])/2-1,z),[6]);
});

test('a dirt track does not paint zebra crossings on the farm road',()=>{
  const street=streetPlan();
  for(const line of [roads[15],tracks[0]])street.survey(line,roadCurve(line));
  const kinds=new Set();
  street.emit((poly,type)=>kinds.add(type));
  assert.ok(kinds.has(5.4)&&kinds.has(4.75)&&kinds.has(6));
  assert.ok(!kinds.has(6.18));
});

test('moving vehicles stay on the surfaced network and split into distinct lanes on the shared airport route',()=>{
  const fleet=['Road traffic','Delivery vans'].map(name=>scene.getObjectByName(name));
  const portals=plan.portals.map(({pair:[a,b],side})=>({
    x:(a[0]+b[0])*.5,z:(a[1]+b[1])*.5,
    dx:side*(b[0]-a[0])/19.26,dz:side*(b[1]-a[1])/19.26
  }));
  const poses=new Set();
  let approaches=0;
  const camera=new PerspectiveCamera(60,1,1.5,50000);
  camera.position.set(2600,140,0);
  camera.lookAt(2600,0,0);camera.updateMatrixWorld();
  for(let t=0;t<96;t+=3){
    terrain.update(camera,t,fronts[0],1);
    for(const mesh of fleet)for(let i=0;i<mesh.count;i++){
      const m=mesh.instanceMatrix.array,x=m[16*i+12],z=m[16*i+14];
      if(Math.abs(x-2600)<7&&z>0&&z<260)poses.add(Math.round(x-2600));
      for(const q of portals){
        const a=x-q.x,b=z-q.z,d=a*q.dz-b*q.dx;
        if(Math.abs(a*q.dx+b*q.dz)>7||Math.abs(d)>20)continue;
        assert.ok(d<.01&&plan.obstructed(x,z),'vehicle drove through a tunnel mouth at '+[x,z]);
        approaches++;
      }
    }
  }
  assert.ok(approaches>0);
  assert.deepEqual([...poses].sort((a,b)=>a-b),[-4,-1,1,4]);
});
