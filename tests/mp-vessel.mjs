import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from '../dist/three.module.js';
import {berths,coastalContact,ferryPose,rotorAngle,routes,strikeVessels,windSites} from '../dist/vessels.js';
import {VesselStrikes} from '../server/vessel-strikes.mjs';

const dt=1/120;
function jet(x,y,z,dx=0,dz=-1){
  return {pos:new Vector3(x,y,z),time:3,speed:240,forward:new Vector3(dx,0,dz),
    right:new Vector3(-dz,0,dx),play(){}};
}

test('ferry wing contacts use the match and weather clocks, with only the room recording wrecks',()=>{
  const time=93,startTime=650,clock=time+startTime;
  const records=[],room=new VesselStrikes(record=>records.push(record),startTime);
  const m=Object.freeze({online:true});
  for(const [id,route] of routes.entries()){
    const {x,z,dx,dz}=ferryPose(route,clock);
    const pass=()=>jet(x-14*dz,11,z+14*dx,dx,dz);
    const f=pass(),offset=clock-f.time;
    assert.equal(coastalContact(f,m,dt,offset),true);
    assert.match(f.failure,/ferry/);
    assert.equal(m.wrecks,undefined);
    assert.equal(room.strike(f.pos.toArray(),10,time-30),0);
    assert.equal(room.strike(f.pos.toArray(),10,time),1);
    assert.deepEqual(records[id],{kind:'vessel',id,time});
    assert.equal(room.strike(f.pos.toArray(),10,time),0);
    const joined={online:true,wrecks:{[id]:records[id].time}};
    assert.equal(coastalContact(pass(),joined,dt,offset),false);
  }
  const [x,z]=windSites[0],angle=rotorAngle(clock,0);
  const blade=jet(x+2*Math.cos(angle)-51*Math.sin(angle),135+51*Math.cos(angle)+2*Math.sin(angle),z-14);
  assert.ok(coastalContact(blade,m,dt,clock-blade.time));
  assert.match(blade.failure,/blade/);
  assert.equal(records.length,routes.length);
});

test('moored craft have distinct IDs, including time-zero wrecks, and a new room starts intact',()=>{
  const records=[],room=new VesselStrikes(record=>records.push(record));
  const m=Object.freeze({online:true});
  for(const [i,[x,z,length]] of berths.entries()){
    const pos=[x+length/2,2,z],f=jet(...pos);
    assert.ok(coastalContact(f,m,dt));
    assert.equal(strikeVessels(m,f.pos.clone().setY(100),f.pos,0,0,dt),'');
    assert.equal(room.strike(pos,0,0),1);
    assert.deepEqual(records[i],{kind:'vessel',id:routes.length+i,time:0});
    assert.equal(room.strike(pos,10,4),0);
    assert.equal(room.trace(pos,pos,4),null);
    assert.equal(new VesselStrikes(()=>{}).strike(pos,0,4),1);
  }
});

test('swept rounds stop at the first intact hull, with proximity damage only on detonation',()=>{
  const records=[],room=new VesselStrikes(record=>records.push(record));
  const a=[905,2,1070],b=[905,2,1290],time=25;
  const point=room.trace(a,b,time);
  assert.ok(Math.abs(point[2]-(berths[1][1]-berths[1][3]/2))<1e-8);
  assert.equal(records.length,0);
  assert.equal(room.trace([905,35,1070],[905,35,1290],time),null);
  assert.equal(room.strike([905,0,1160],30,time),0);
  assert.equal(room.strike(point,1,time),1);
  assert.equal(records[0].id,routes.length+1);
  assert.ok(room.trace(a,b,time)[2]>1190);
  assert.equal(room.strike([905,0,1160],43,time),1);
  assert.equal(room.trace(a,b,time),null);
  const burst=new VesselStrikes(record=>records.push(record));
  assert.equal(burst.strike([905,0,1160],43,time),2);
  assert.equal(burst.strike([905,0,1160],43,time),0);
});

test('a fast projectile can graze the moving stern or mast while missing the tapered bow',()=>{
  const time=71,step=.075,room=new VesselStrikes(()=>{});
  const {x,z,dx,dz,speed}=ferryPose(routes[1],time);
  const at=(along,y,side=0)=>[x+along*dx-side*dz,y,z+along*dz+side*dx];
  const stern=at(-63-.5*speed*step,4);
  assert.equal(room.trace(stern,stern,time),null);
  assert.ok(room.trace(stern,stern,time,step));
  assert.equal(room.trace(at(66,33,8),at(66,0,8),time),null);
  const mast=room.trace(at(33,40),at(33,0),time);
  assert.ok(mast[1]>30);
  assert.equal(room.strike(mast,2,time),1);
  assert.equal(room.trace(at(33,40),at(33,0),time),null);
});

test('direct side contacts survive rounding from ship coordinates back to world coordinates',()=>{
  for(const route of routes)for(let time=0;time<100;time+=7){
    const {x,z,dx,dz}=ferryPose(route,time),room=new VesselStrikes(()=>{});
    const hit=room.trace([x+50*dz,10,z-50*dx],[x-50*dz,10,z+50*dx],time);
    assert.ok(hit);
    assert.equal(room.strike(hit,0,time),1);
  }
});
