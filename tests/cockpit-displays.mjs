import test from 'node:test';
import assert from 'node:assert/strict';
import {drawMFD} from '../dist/cockpit.js';
import {NM} from '../dist/flight.js';

const jet={pos:{x:0,z:0},heading:0,time:0,mach:.5,ias:340};
function display(){
  const labels=new Map(),strokes=[];
  let path=[];
  return new Proxy({
    labels,strokes,
    beginPath(){path=[]},
    moveTo(x,y){path.push([x,y])},
    lineTo(x,y){path.push([x,y])},
    stroke(p){strokes.push(p||path)},
    fillText(text,x,y){labels.set(text,[x,y])},
    createLinearGradient(){return {addColorStop(t){assert.ok(t>=0&&t<=1)}}}
  },{get:(o,k)=>o[k]??(()=>{})});
}

test('heading-up symbols stay aligned and aft steerpoints clear the lower readout',()=>{
  for(const [i,direction] of ['N','E','S','W'].entries()){
    const heading=i*Math.PI/2,c=display();
    // A distant destination aft and 45 degrees to starboard.
    const x=Math.cos(heading)-Math.sin(heading),z=Math.sin(heading)+Math.cos(heading);
    drawMFD(c,{...jet,heading},{target:{x:x*80*NM,z:z*80*NM}},1,520,8,480);
    const [u,v]=c.labels.get(direction);
    assert.ok(Math.abs(u)<1e-6&&Math.abs(v+43)<1e-6);
    const diamond=c.strokes.find(p=>p.length===4);
    assert.ok(diamond.every(([x,y])=>y<62&&Math.hypot(x,y-18)<68));
    const [[cx],[,cy]]=diamond;
    assert.ok(cx>0&&Math.abs(cx-(cy-18))<1e-6);
  }
});

test('both screens reuse the same etched paths while the sweep and heading move',t=>{
  class Path{moveTo(){}lineTo(){}}
  const original=globalThis.Path2D;
  globalThis.Path2D=Path;
  t.after(()=>{if(original)globalThis.Path2D=original;else delete globalThis.Path2D});
  const paths=new Set(),c=display();
  for(let i=0;i<32;i++){
    const f={...jet,time:i/10,heading:i/4};
    c.strokes.length=0;
    drawMFD(c,f,{},-1,8,8,480);
    drawMFD(c,f,{},1,520,8,480);
    for(const p of c.strokes)if(p instanceof Path)paths.add(p);
    assert.ok(c.strokes.length<=25);
    assert.ok(c.labels.has('FCR')&&c.labels.has('HSD'));
  }
  assert.equal(paths.size,4);
});
