import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {connectDamage,damageScenery,resetScenery,traceBuildings} from '../dist/ruins.js';
import {solidHit} from '../dist/solids.js';
import {craterOffset,resetTerrain,seekCraters,stampCrater} from '../dist/craters.js';
import {looseSlab,tumblingSlabs} from '../dist/rubble.js';

afterEach(()=>{resetScenery();resetTerrain()});
const impact=new T.Vector3(32,20,32);
const above=impact.clone().setY(40),below=impact.clone().setY(5);

// Position-only district batch for a single isolated property.
function batch(){
  const xyz=[],indices=[],interiors=[];
  function face(color,points){
    const start=xyz.length/3;
    for(const point of points)xyz.push(...point);
    for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
  }
  function solid(P,x,y,z,w,h,d,color){
    const ring=level=>[P(x-w/2,level,z-d/2),P(x+w/2,level,z-d/2),
      P(x+w/2,level,z+d/2),P(x-w/2,level,z+d/2)];
    const low=ring(y),high=ring(y+h);
    if(w>=1&&d>=1&&h>=1)interiors.push({q:low,top:high[0][1],start:indices.length});
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face(color,[low[i],low[j],high[j],high[i]]);
    }
    face(color,high);
  }
  function geometry(){
    const g=new T.BufferGeometry();
    g.interiors=interiors;
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setIndex(indices);
    g.computeBoundingBox();g.computeBoundingSphere();
    return g;
  }
  return {face,solid,geometry,get vertexCount(){return xyz.length/3}};
}

function strike(ground,wreck){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const lot={kind:wreck?'cargo':'house',x:impact.x,z:impact.z,w:9,d:8,dx:1,dz:0,
    bottom:impact.y,eaves:impact.y+7,rise:2,parts:[],wreck};
  const uniforms={street:{value:new T.DataTexture()}};
  const update=connectDamage(new Map([[0,[lot]]]),scene,ground,uniforms,'',batch,new T.MeshBasicMaterial());
  assert.equal(damageScenery(impact,3,5),1);
  const rubble=scene.getObjectByName('Scorched lots');
  return (age,distance=30)=>{
    camera.position.copy(above).setZ(impact.z+distance);
    update(camera,5+age);
    return rubble.geometry.attributes.position.array.slice();
  };
}

test('moving house fragments settle inside the crater and replay the same fall',()=>{
  const ground=(x,z)=>impact.y-Math.max(0,8-.7*Math.hypot(x-impact.x,z-impact.z));
  const seek=strike(ground);
  const flying=seek(.65),settled=seek(16);
  assert.ok(flying.every(Number.isFinite)&&settled.every(Number.isFinite));
  assert.ok(settled.some((y,i)=>i%3===1&&flying[i]>impact.y&&y<impact.y-3&&
    y>=ground(settled[i-1],settled[i+1])),
    'airborne debris comes to rest below the old foundation');
  assert.deepEqual(seek(45),settled);
  assert.equal(traceBuildings(above,below),null);
  seek(-1);
  assert.equal(traceBuildings(above,below)?.kind,'house');
  assert.deepEqual(seek(.65),flying);
  assert.deepEqual(seek(16),settled);
});

test('a custom cargo fragment only blocks its landing spot after landing, even off camera',()=>{
  function cargo(batch,b,ground,origin,chunks){
    const {x,z}=b,y=b.bottom,above=5,speed=3;
    batch.solid((u,h,v)=>[x+u,y+h,z+v],0,0,0,2,1.2,2,0x444444);
    chunks.push({start:0,end:3*batch.vertexCount,x,y,z,above,speed,dx:5,dz:0,bearing:0,spin:2,
      duration:(speed+Math.sqrt(speed*speed+19.62*above))/9.81});
  }
  const seek=strike(()=>impact.y,cargo);
  const blocked=(p=impact)=>Number.isFinite(solidHit(p.clone().setY(40),p.clone().setY(5)));
  assert.ok(!blocked(),'the landing spot is clear immediately after impact');
  const interior=impact.clone().setY(impact.y+.6);
  assert.equal(solidHit(interior,interior),Infinity,'no static volume ahead of the falling piece');
  const airborne=new T.Box3().setFromArray(seek(.25)).getCenter(new T.Vector3());
  seek(10);
  assert.ok(blocked());
  assert.ok(!blocked(airborne));
  seek(.25,30000);
  assert.ok(!blocked());
  assert.ok(blocked(airborne),'the culled piece still collides where it was visible');
  seek(10,30000);
  assert.ok(blocked());
  seek(-1);
  assert.ok(!blocked());
});

test('a second explosion lowers an old heap and its collisions even while culled',()=>{
  const seek=strike((x,z)=>impact.y+craterOffset(x,z));
  const before=seek(16);
  const high=impact.clone().setY(22),low=impact.clone().setY(18);
  assert.ok(solidHit(high,low)<1);
  assert.ok(stampCrater(()=>impact.y,impact,72,30,'bomb'));
  const lower=seek(30,30000);
  assert.ok(lower[1]<before[1]-8);
  assert.equal(solidHit(high,low),Infinity);
  assert.ok(solidHit(low,impact.clone().setY(1))<1);
  seekCraters(21);
  assert.deepEqual(seek(16),before);
  assert.ok(solidHit(high,low)<1);
  seekCraters(35);
  assert.deepEqual(seek(30),lower);
});

test('a kicked slab accelerates downwards, rebounds once and slides to rest',()=>{
  const mesh=batch(),chunks=[];
  const lot={x:32,z:32,dx:1,dz:0,w:8,d:8};
  const fall={height:12,base:20,delay:0,span:2};
  looseSlab(mesh,chunks,lot,fall,()=>20,impact,()=>.42,
    {u:2,v:1,a:0,length:3,width:2,thickness:.6,color:0x777777,roof:false});
  const geo=mesh.geometry(),pose=tumblingSlabs(geo,chunks);
  const [c]=chunks;
  function center(t){
    pose(c.delay+t);
    return new T.Box3().setFromArray(geo.attributes.position.array).getCenter(new T.Vector3());
  }
  const a=center(0),b=center(.25),d=center(.5);
  assert.ok(Math.abs((d.y-2*b.y+a.y)/(.25**2)+9.81)<.001);
  const first=center(c.duration),second=center((c.duration+c.stop)*.5),last=center(9);
  assert.ok(second.y>first.y&&Math.abs(last.y-first.y)<.001);
  assert.ok(second.x>first.x&&last.x>second.x&&second.x-first.x>last.x-second.x);
  const version=geo.attributes.position.version;
  assert.deepEqual(center(15),last);
  assert.equal(geo.attributes.position.version,version);
  assert.deepEqual(center(.25),b);
});
