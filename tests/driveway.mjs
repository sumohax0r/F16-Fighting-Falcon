import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene,PerspectiveCamera,Vector3,Matrix4,BufferGeometry,ShaderMaterial} from '../dist/three.module.js';
import {cities,cityLots} from '../dist/skyline-plan.js';
import {parkDriveway,drivewayTrim} from '../dist/driveway.js';
import {parkedCar,parkedTrim} from '../dist/traffic.js';
import {createTerrain} from '../dist/terrain.js';
import {traceBuildings,damageScenery,resetScenery} from '../dist/settlements.js';
import {solidHit} from '../dist/solids.js';
import {fronts} from '../dist/atmosphere.js';

function survey(city){
  const layer={cursor:0,face(c,q,code){
    assert.equal(code,undefined);
    this.cursor+=3*(q.length-2);
  },mark(owner,start){owner.parts.push({start,count:this.cursor-start})}};
  const register=(x,z,w,d,eaves,rise,dx,dz)=>({x,z,w,d,eaves,dx,dz});
  const entries=[];
  for(const lot of cityLots(city)){
    const car=parkDriveway(layer,register,lot,city);
    if(car)entries.push({lot,car});
  }
  return entries;
}

test('four rooflines fit the original parking envelope and share one set of fittings',()=>{
  const P=(x,y,z)=>[x,y,z],roofs=new Set();
  let triangles=0,tip;
  const layer={face(c,q){
    triangles+=q.length-2;
    for(const [x,y,z] of q){
      assert.ok(Math.abs(x)<=1&&Math.abs(z)<=2.21&&y>=0&&y<=1.55);
      if(y===1.41)tip=Math.max(tip,z);
    }
  }};
  parkedTrim(layer);
  const trim=triangles;
  for(let style=0;style<4;style++){
    const paint=0x933b30+style;
    tip=-Infinity;triangles=0;
    parkedCar(layer,P,paint,{});
    roofs.add(tip);
    assert.ok(triangles>=100&&triangles<180);
    assert.ok(triangles+trim>=420&&triangles+trim<500);
  }
  assert.equal(roofs.size,4);
});

test('a banked street car shares one trim instance across registration cells',()=>{
  const car={x:64,z:-64},P=(u,h,v)=>[car.x-v,4+h+.07*u-.12*v,car.z-u];
  const batch=()=>({face(){},geometry:()=>new BufferGeometry()});
  parkedCar(batch(),P,0x922b24,car);
  const cells=new Map([[0,[car]],[1,[car,{}]]]);
  const scene=new Scene(),camera=new PerspectiveCamera(60,1,.1,5000);
  const draw=drivewayTrim(scene,cells,batch,new ShaderMaterial({uniforms:{quality:{value:1}}}));
  const mesh=scene.getObjectByName('Driveway fittings'),matrix=new Matrix4();
  camera.position.set(car.x,6,car.z+20);
  camera.updateMatrixWorld();
  draw(camera);
  assert.equal(mesh.count,1);
  assert.equal(mesh.instanceMatrix.count,1);
  mesh.getMatrixAt(0,matrix);
  for(const u of [-.929,.929])for(const v of [-1.39,1.38]){
    const tyre=new Vector3(u,0,v).applyMatrix4(matrix);
    assert.ok(tyre.distanceTo(new Vector3(...P(u,0,v)))<1e-5);
  }
  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  draw(camera);
  assert.equal(mesh.visible,false);
});

for(const city of cities)test(city.name+' cars leave a clear porch and sidewalk',()=>{
  const entries=survey(city),rate=entries.length/cityLots(city).filter(l=>!l.core).length;
  assert.ok(rate>=.15&&rate<=.22);
  assert.equal(new Set(entries.map(e=>e.car.d)).size,3);
  for(const {lot,car} of entries){
    assert.equal(lot.core,false);
    assert.ok(lot.h<13);
    assert.equal(car.kind,'car');
    assert.equal(car.parts.length,1);
    assert.ok(car.parts[0].count>=300);
    const edge=Math.hypot(city.x+lot.entry[0]-lot.x,city.z+lot.entry[1]-lot.z)
      -lot.streetWidth-(lot.streetWidth>7?5.5:3);
    for(const u of [-car.w/2,car.w/2])for(const v of [-car.d/2,car.d/2]){
      const x=car.x-lot.x+car.dx*u-car.dz*v,z=car.z-lot.z+car.dz*u+car.dx*v;
      assert.ok(Math.abs(x*lot.dx+z*lot.dz)<2.3);
      const along=z*lot.dx-x*lot.dz;
      assert.ok(along>lot.d/2+2.8&&along<edge);
      if(lot.turn)assert.ok(along<lot.turn-3.6);
    }
  }
});

test('a driveway strike removes one car independently and rewinds its collision',async()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(60,1,.1,50000);
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  let terrain;
  try{terrain=createTerrain(scene);await terrain.ready}finally{globalThis.fetch=original}
  const trim=scene.getObjectByName('Driveway fittings'),matrix=new Matrix4();
  assert.ok(trim.isInstancedMesh);
  for(const city of cities){
    const [{car,lot}]=survey(city);
    const a=new Vector3(car.x,city.y+3,car.z),b=a.clone().setY(city.y+1.4);
    const home=new Vector3(lot.x,city.y+25,lot.z);
    const roof=()=>traceBuildings(home,home.clone().setY(city.y+1));
    const draw=t=>{camera.updateMatrixWorld();terrain.update(camera,t,fronts[0],1)};
    function fitted(){
      for(let i=0;i<trim.count;i++){
        trim.getMatrixAt(i,matrix);
        const m=matrix.elements;
        if(Math.hypot(m[12]-car.x,m[14]-car.z)>.01)continue;
        assert.ok(Math.abs(m[13]-car.bottom)<.001);
        assert.ok(Math.hypot(m[0]-car.dx,m[2]-car.dz)<1e-6);
        assert.ok(Math.hypot(m[8]+car.dz*car.d/4.42,m[10]-car.dx*car.d/4.42)<1e-6);
        return true;
      }
      return false;
    }
    camera.position.copy(a);
    camera.lookAt(b);
    draw(1);
    assert.ok(fitted());
    const version=trim.instanceMatrix.version;
    draw(1);
    assert.equal(trim.instanceMatrix.version,version);
    camera.position.y+=270;
    draw(1);
    assert.equal(trim.visible,false);
    camera.zoom=3;camera.updateProjectionMatrix();
    draw(1);
    assert.ok(fitted());
    camera.zoom=1;camera.updateProjectionMatrix();
    camera.position.copy(a);
    const hit=traceBuildings(a,b);
    assert.equal(hit?.kind,'car');
    assert.ok(solidHit(a,b)<1);
    assert.equal(damageScenery(hit,.3,2),1);
    draw(3);
    assert.equal(fitted(),false);
    assert.equal(traceBuildings(a,b),null);
    assert.equal(solidHit(a,b),Infinity);
    assert.equal(roof().kind,'house');
    draw(1);
    assert.ok(fitted());
    assert.equal(traceBuildings(a,b)?.kind,'car');
    assert.ok(solidHit(a,b)<1);
    draw(3);
    resetScenery();
    assert.ok(solidHit(a,b)<1);
  }
});
