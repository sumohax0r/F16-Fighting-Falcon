import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {craterOffset,craterReach,craterRevision,resetTerrain,seekCraters,stampCrater} from '../dist/craters.js';

const point={x:-400,y:90,z:0},blast=32,step=6.25;
const offset=(x,z)=>craterOffset(point.x+x,point.z+z);
afterEach(resetTerrain);

function crash(x,y,z){
  resetTerrain();
  assert.ok(stampCrater(()=>90,point,blast,4,'aircraft',{x,y,z}));
  // Measure the cut independently of the broken rim and raised debris.
  const extent=(dx,dz)=>{
    let end=0;
    for(let r=step;r<=100;r+=step)if(offset(r*dx,r*dz)<0)end=r;
    return end;
  };
  const east=extent(1,0),west=extent(-1,0);
  return {east,west,length:east+west,width:extent(0,1)+extent(0,-1),depth:-offset(0,0)};
}

test('a glancing crash scrapes a longer, shallower cut than a vertical plunge',()=>{
  const skid=crash(200,-15,0),plunge=crash(0,-200,0);
  assert.ok(skid.depth>0&&skid.depth<plunge.depth);
  assert.ok(skid.length>skid.width&&skid.length>plunge.length);
  assert.ok(plunge.width>0&&Math.abs(plunge.length-plunge.width)<=2*step);
});

test('reversing the flight path reverses the long end of the scrape',()=>{
  const right=crash(200,-15,0),left=crash(-200,-15,0);
  assert.ok(right.east>right.west);
  assert.ok(left.west>left.east);
});

test('a diagonal crash replays the quantized cut across four pages within its declared reach',()=>{
  crash(140,-15,140);
  const reach=craterReach(blast,'aircraft'),samples=[];
  assert.ok(reach>0&&reach<100);
  for(let x=-100;x<=100;x+=step)for(let z=-100;z<=100;z+=step){
    const h=offset(x,z);
    assert.ok(Number.isInteger(h*8));
    if(Math.hypot(x,z)>reach)assert.equal(h,0);
    samples.push([x,z,h]);
  }
  for(const x of [-step,step])for(const z of [-step,step])assert.ok(offset(x,z)<0);
  seekCraters(3);
  for(const [x,z] of samples)assert.equal(offset(x,z),0);
  seekCraters(4);
  for(const [x,z,h] of samples)assert.equal(offset(x,z),h);
});

test('roof height attenuates bomb and missile cuts without rebaking untouched ground',()=>{
  for(const [store,radius] of [['bomb',43],['missile',16]]){
    const strike=height=>stampCrater(()=>90,{...point,y:point.y+height},radius,2,store);
    resetTerrain();
    const clean=craterRevision;
    assert.equal(strike(.8*radius),false);
    assert.equal(craterRevision,clean);
    assert.ok(strike(.3*radius));
    const roof=-offset(0,0),changed=craterRevision;
    assert.ok(roof>0);
    seekCraters(3);
    assert.equal(craterRevision,changed);
    seekCraters(1);
    assert.equal(offset(0,0),0);
    assert.ok(craterRevision>changed);
    resetTerrain();
    assert.ok(strike(0));
    assert.ok(-offset(0,0)>2*roof);
  }
});
