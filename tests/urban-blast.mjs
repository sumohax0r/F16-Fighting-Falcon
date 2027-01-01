import test from 'node:test';
import assert from 'node:assert/strict';
import {urbanParticles} from '../dist/urban-blast.js';
import {fallProfile,sectionImpact} from '../dist/collapse.js';

const lot={kind:'office',x:20,z:35,dx:.6,dz:.8,bottom:10,eaves:144,rise:0,w:12,d:7};
const wall={x:lot.x+lot.dx*lot.w,y:94,z:lot.z+lot.dz*lot.w};
const ground=()=>10;
function effect(p,support=null,wave=false){
  const fall=fallProfile(lot,p,ground,support);
  const g=urbanParticles([{b:lot,fall,foundation:!!support}],2,p,wave,ground);
  return {g,fall,...g.attributes};
}
function near(a,b){assert.ok(Math.abs(a-b)<1e-4,`${a} expected ${b}`)}

test('secondary fire vents from the struck storey and particle schedules replay exactly',()=>{
  const p={...wall,x:wall.x+1.2,z:wall.z+1.6};
  const {g,site,style,travel}=effect(p);
  const kinds=new Set();
  for(let i=0;i<g.instanceCount;i++){
    const kind=style.getX(i);
    kinds.add(kind);
    assert.ok(travel.getW(i)>0);
    if(kind===2||kind===3){
      near(site.getX(i),wall.x);near(site.getY(i),wall.y);near(site.getZ(i),wall.z);
      assert.ok(site.getW(i)<.4);
    }
  }
  assert.deepEqual(kinds,new Set([0,1,2,3,4]));
  const replay=effect(p);
  for(const name of ['site','style','travel']){
    assert.ok(g.attributes[name].array.every(Number.isFinite));
    assert.deepEqual(g.attributes[name].array,replay[name].array);
  }
});

test('a remote interior strike vents at the correct wall and altitude',()=>{
  const {g,style,site}=effect({x:lot.x+lot.dx,y:94,z:lot.z+lot.dz});
  const fire=Array.from({length:g.instanceCount},(_,i)=>i).find(i=>style.getX(i)===2);
  assert.ok(fire!==undefined);
  near(site.getX(fire),wall.x);near(site.getY(fire),wall.y);near(site.getZ(fire),wall.z);
});

test('undermined walls throw cold grit and rolling dust at the local crater floor',()=>{
  const floor=(x,z)=>6+.25*(x-lot.x);
  const support={failed:true,grade:10,floor,depth:4,loss:.62,bias:.6,nx:-.6,nz:-.8};
  const {g,site,style,travel,fall}=effect(wall,support);
  let early=false,late=false;
  for(let i=0;i<g.instanceCount;i++){
    const kind=style.getX(i);
    assert.ok(kind===1||kind===4,'no fire, embers or fuel smoke');
    const x=site.getX(i),z=site.getZ(i),delay=site.getW(i);
    const a=x-lot.x,b=z-lot.z;
    near(Math.max(Math.abs(a*lot.dx+b*lot.dz)/lot.w,Math.abs(b*lot.dx-a*lot.dz)/lot.d),1);
    near(site.getY(i),floor(x,z)+.28);
    assert.ok(a*travel.getX(i)+b*travel.getZ(i)>0);
    if(delay<fall.delay+.001)early=true;
    else{
      assert.ok(delay>=sectionImpact(lot,fall,x,z,.04)-.001);
      assert.ok(delay<=sectionImpact(lot,fall,x,z,1)+.001);
      if(delay>=sectionImpact(lot,fall,x,z,.84)-.001)late=true;
    }
  }
  assert.ok(early&&late);
});

test('large blasts keep the direct hit within the budget and district waves omit local flashes',()=>{
  const hits=Array.from({length:150},(_,i)=>{
    const b={...lot,x:lot.x+30*(149-i)};
    return {b,fall:fallProfile(b,wall,ground)};
  });
  const g=urbanParticles(hits,2,wall,false,ground),{style}=g.attributes;
  assert.ok(g.isInstancedBufferGeometry&&g.instanceCount<=768);
  assert.ok(Array.from({length:g.instanceCount},(_,i)=>style.getX(i)).includes(2));
  const wave=effect(wall,null,true);
  for(let i=0;i<wave.g.instanceCount;i++)assert.ok(wave.style.getX(i)<2);
});
