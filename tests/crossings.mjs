import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Raycaster,Scene,Vector3} from '../dist/three.module.js';
import {solidHit} from '../dist/solids.js';
import {createTerrain,ground} from '../dist/terrain.js';
import {Flight,KTS,DEG} from '../dist/flight.js';
import {crossingSpecs,crossingLayout,buildCrossings,crossingImpact} from '../dist/crossings.js';

const scene=new Scene(),update=buildCrossings(scene);
let line,bridge;
before(async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async url=>new Response(await readFile(url));
  try{await createTerrain(scene).ready}finally{globalThis.fetch=fetch}
  [line,bridge]=crossingSpecs.map(crossingLayout);
});

function aircraft(s,height,z=0,x=0,knots=400){
  const pos=s.origin.clone().addScaledVector(s.right,x).addScaledVector(s.forward,-z);
  pos.y+=height;
  return new Flight({pos:pos.toArray(),hdg:-DEG*s.yaw,speed:knots/KTS,throttle:.5,skinSeed:1},ground,()=>{});
}
function traverse(s,height,knots,hz){
  const f=aircraft(s,height,28,0,knots),dt=1/hz;
  for(let i=0;i<Math.ceil(hz*.6);i++){
    f.step(dt,{},false,0);
    const hit=crossingImpact(f,dt);
    if(hit)return hit;
    if(f.distance>60)break;
  }
  assert.ok(f.distance>60);
  return null;
}

for(const hz of [30,60,120,240])test('actual flight through Glacier Pass at '+hz+' Hz',()=>{
  for(const kt of [240,700]){
    assert.equal(traverse(line,146,kt,hz),'power lines');
    assert.equal(traverse(line,160,kt,hz),'power lines');
    assert.equal(traverse(line,112,kt,hz),null);
    assert.equal(traverse(line,185,kt,hz),null);
    assert.equal(traverse(bridge,84,kt,hz),'bridge');
    assert.equal(traverse(bridge,70.9,kt,hz),'bridge');
    assert.equal(traverse(bridge,52,kt,hz),null);
    assert.equal(traverse(bridge,109,kt,hz),null);
  }
});

test('a shield wire can pass between two frames and a banked wing catches it',()=>{
  const wing=aircraft(line,164.65,-1.15,0,700);
  assert.equal(crossingImpact(wing),null);
  wing.rot.multiply(wing.rot.clone().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2));
  wing.sync();
  assert.equal(crossingImpact(wing),'power lines');
  wing.pos.addScaledVector(wing.forward,6);
  assert.equal(crossingImpact(wing),null);
  assert.equal(crossingImpact(wing,1/30),'power lines');
});

test('portal and pylon foundations track both surveyed cliff faces',()=>{
  for(const s of [line,bridge]){
    const base=s===line?122:85;
    for(const x of s.spans){
      assert.ok(Math.abs(x)>75&&Math.abs(x)<300);
      assert.ok(Math.abs(s.heightAt(x)-base)<4);
      assert.equal(crossingImpact(aircraft(s,base+6,0,x-4*Math.sign(x))),s.kind);
    }
  }
});

test('both portal roofs reach solid rock and the entire footing is keyed into the slope',()=>{
  update({position:bridge.origin},1);
  for(const side of [-1,1]){
    const bank=bridge.hits.filter(h=>!h.d&&side*h.x0>0&&h.z0<-8&&h.z1>8);
    const roof=bank.find(h=>h.y0>bridge.height+8);
    const foot=bank.find(h=>h.y1<bridge.height-20);
    assert.ok(roof&&foot);
    const near=h=>side<0?h.x1:h.x0,far=h=>side<0?h.x0:h.x1;
    for(const t of [0,.25,.5,.75,1]){
      const z=roof.z0+t*(roof.z1-roof.z0);
      assert.ok(bridge.heightAt(near(roof),z)<bridge.height,'open portal approach');
      assert.ok(bridge.heightAt(far(roof),z)>roof.y1,'roof buried behind the portal');
      assert.ok(bridge.heightAt(near(foot),foot.z0+t*(foot.z1-foot.z0))>foot.y0+1);
    }
  }
});

test('both tunnel mouths carry the deck and its paint under an unbroken vault',t=>{
  update({position:bridge.origin},1);
  const group=scene.getObjectByName('Glacier Pass bridge');
  group.updateMatrixWorld(true);
  const steel=group.children.find(m=>m.material.isMeshLambertMaterial);
  const cast=(p,dir)=>new Raycaster(p,dir,0,10).intersectObject(steel,false)[0]?.distance;
  const H=bridge.height;
  for(const x of bridge.spans){
    const d=Math.sign(x),wall=x-7*d;
    const point=(u,z=0)=>group.localToWorld(new Vector3(wall+d*u,H+2,z));
    const depth=cast(point(0),bridge.right.clone().multiplyScalar(d));
    assert.ok(depth>4.5&&depth<7);
    assert.ok(Math.abs(solidHit(point(0),point(7))*7-depth)<.001);
    for(const u of [-.25,.25,depth-.1]){
      for(const z of [-4.07,-2,-.14,0,.14,.35,2,4.07]){
        assert.ok(bridge.heightAt(wall+d*u,z)<H);
        const paint=Math.abs(z)===.14 ? .035 : Math.abs(z)>4 ? .038 : 0;
        const hit=cast(point(u,z),new Vector3(0,-1,0));
        assert.ok(Math.abs(2-hit-paint)<.001,'continuous pavement and stripes');
        if(u<0)continue;
        const vault=2+cast(point(u,z),new Vector3(0,1,0));
        assert.ok(Math.abs(vault-3.17-Math.sqrt(5.24**2-z*z))<.05,'arched lining');
      }
    }
    t.diagnostic('Tunnel depth '+depth.toFixed(2)+' m');
  }
  const triangles=group.children.reduce((n,m)=>n+(m.geometry.index?.count??0)/3,0);
  const segments=group.children.find(m=>m.isLineSegments).geometry.attributes.position.count/2;
  t.diagnostic(JSON.stringify({triangles,segments}));
});

test('all six conductors and the shield continue past each pylon with matching collision',()=>{
  update({position:line.origin},1);
  const wire=scene.getObjectByName('Glacier Pass power lines').children.find(o=>o.isLineSegments);
  const pos=wire.geometry.attributes.position;
  for(const x of line.spans){
    const incoming=[],outgoing=[];
    for(let i=0;i<pos.count;i++){
      const p=new Vector3().fromBufferAttribute(pos,i);
      if(Math.abs(p.x-x)>.001)continue;
      const q=new Vector3().fromBufferAttribute(pos,i^1);
      if((q.x-x)*x<0)incoming.push(p);
      else outgoing.push([p,q]);
    }
    assert.equal(incoming.length,7);
    assert.equal(outgoing.length,7);
    for(const [p,q] of outgoing){
      const match=incoming.findIndex(end=>end.distanceTo(p)<.001);
      assert.notEqual(match,-1);
      incoming.splice(match,1);
      assert.ok(line.heightAt(q.x,q.z)>q.y);
      assert.ok(line.hits.some(h=>h.d&&h.a.distanceTo(p)<.001&&
        h.a.clone().addScaledVector(h.d,h.length).distanceTo(q)<.001));
    }
  }
});

test('terrain can load after setup and each culled crossing needs at most three draws',()=>{
  const groups=()=>scene.children.filter(o=>o.name?.startsWith('Glacier Pass '));
  for(const s of [line,bridge])update({position:s.origin},1);
  assert.equal(groups().length,2);
  assert.equal(scene.userData.crossingLayouts.length,2);
  for(const group of groups()){
    assert.ok(group.children.length<=3);
    let triangles=0;
    for(const mesh of group.children){
      mesh.geometry.computeBoundingSphere();
      assert.ok(mesh.geometry.boundingSphere.radius>75&&mesh.geometry.boundingSphere.radius<400);
      if(mesh.isMesh){
        assert.ok(mesh.geometry.index.array instanceof Uint16Array);
        triangles+=mesh.geometry.index.count/3;
      }
    }
    assert.ok(triangles<15000);
  }
  update({position:new Vector3()},3);
  assert.ok(groups().every(g=>!g.visible));
});
