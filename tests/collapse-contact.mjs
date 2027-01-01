import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {foundationFloor} from '../dist/foundation-floor.js';
import {collapse,fallProfile,sectionImpact} from '../dist/collapse.js';

const lot={x:30,z:40,dx:1,dz:0,w:6,d:4,bottom:64,eaves:72,rise:0};
const impact={x:24,z:40,y:64};

function house(support){
  const parent=new T.Group(),geometry=new T.BoxGeometry(12,8,8).translate(30,68,40);
  geometry.setAttribute('color',geometry.attributes.position.clone());
  const b={...lot,parts:[{geometry,saved:geometry.index.array}]};
  const fall=fallProfile(b,impact,support.floor,support);
  const event=collapse(parent,[{b,fall}],new T.MeshBasicMaterial());
  function frame(age){
    event.update(age);
    return parent.children[0].geometry.attributes.position.array.slice();
  }
  return {event,frame,fall};
}

test('a substantial missing footing overcomes the strike axis but a chipped edge does not',()=>{
  const loss={grade:64,depth:3,loss:.45,bias:.6,nx:1,nz:0,failed:true};
  const ground=()=>61;
  const hit=fallProfile(lot,impact,ground,loss);
  assert.equal(hit.base,64);
  assert.equal(hit.nx,1);
  assert.equal(hit.gravity,9.81);
  const chip=fallProfile(lot,impact,ground,{...loss,loss:.001,bias:1,failed:false});
  assert.equal(chip.nx,-1);
  assert.ok(hit.span>fallProfile(lot,impact,()=>64).span);
});

test('the cut wall moves first, falls below the original grade and follows the frozen crater',()=>{
  let depth=6;
  const ground=x=>64-depth*Math.max(0,Math.min(1,(x-30)/6));
  const floor=foundationFloor(lot,ground);
  const support={grade:64,depth:1.5,bias:.6,nx:1,nz:0,loss:.45,failed:true,floor};
  const {event,frame,fall}=house(support);
  const rest=frame(0),early=frame(.15);
  let exposed=false;
  for(let i=0;i<rest.length;i+=3){
    if(rest[i]===24)assert.deepEqual(early.slice(i,i+3),rest.slice(i,i+3));
    if(rest[i]===36&&early[i+1]<rest[i+1]-.01)exposed=true;
  }
  assert.ok(exposed);
  const landing=sectionImpact(lot,fall,36,40,1);
  assert.ok(landing>Math.sqrt(2*(8+6)/9.81)&&landing<event.duration);
  const falling=frame(1.2);
  let buried=false;
  for(let i=0;i<falling.length;i+=3){
    const [x,y,z]=falling.subarray(i,i+3);
    assert.ok(y>=floor(x,z)-.081);
    if(y<62)buried=true;
  }
  assert.ok(buried);
  depth=12;
  event.update(-1);
  assert.deepEqual(frame(1.2),falling);
  event.release();
});

test('when every footing gives way, all four roof corners fold into the cavity',()=>{
  const {event,frame}=house({grade:64,depth:6,bias:0,nx:0,nz:0,loss:1,failed:true,floor:()=>58});
  const rest=frame(0),falling=frame(.65),corners=new Set();
  for(let i=0;i<rest.length;i+=3){
    const x=rest[i]-lot.x,z=rest[i+2]-lot.z;
    if(rest[i+1]!==lot.eaves||Math.abs(x)!==lot.w||Math.abs(z)!==lot.d)continue;
    corners.add(x+','+z);
    assert.ok(Math.hypot(falling[i]-lot.x,falling[i+2]-lot.z)<Math.hypot(x,z)-.5);
    assert.ok(falling[i+1]<lot.eaves);
  }
  assert.equal(corners.size,4);
  event.release();
});

test('a swept wing meets the moving wall, clears after it falls and meets it again on rewind',()=>{
  const {event}=house({grade:64,depth:3,loss:.48,bias:.65,nx:1,nz:0,failed:true,floor:()=>61});
  const a=new T.Vector3(21,70,40),b=new T.Vector3(44,70,40);
  event.update(0);
  const t=event.hit(a,b,.15);
  assert.ok(t>0&&t<.15);
  event.update(.65);
  assert.ok(event.hit(a,b,.15)<1);
  event.update(event.duration);
  assert.equal(event.hit(a,b,.15),Infinity);
  event.update(0);
  assert.equal(event.hit(a,b,.15),t);
  event.release();
  assert.equal(event.hit(a,b,.15),Infinity);
});
