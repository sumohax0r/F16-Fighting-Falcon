// Local metre bounds in the same YXZ frame used by sortie-models and
// wingmen. Separate wings, masts and rotors leave clearance underneath.
import {Vector3,Quaternion,Euler} from './three.module.js';
import {registerSolids,boxHit,beginSweep,sweepJet} from './solids.js';
const shapes={
  jet:[[-1,-1,-8,1,1.3,6.5],[-5,-.3,-.6,5,.3,2],[-3,-.3,4,3,.3,6.6],[-.2,0,4,.2,3.6,7]],
  drone:[[-1.5,-1,-7.7,1.5,1.5,6.4],[-7.7,-.2,0,7.7,.9,5.5],[-3,0,4,3,3,6]],
  fighter:[[-1.6,-1,-9.7,1.6,1.5,8.6],[-4,-.4,-2,4,.45,5.5],[-6.5,-.2,2,6.5,.3,5.2],[-3.9,-.5,5,3.9,.3,8.3]],
  bomber:[[-2.1,-2.1,-21,2.1,2.1,21],[-.5,1,12,.5,9.3,21],[-9.5,1.6,15,9.5,3.2,20.5]],
  heli:[[-1.4,-1.7,-3.6,1.4,1.9,3],[-.5,.1,3,.5,2.4,11],[-.5,1,9,1,4.7,12]],
  ferry:[[-7,-2,-28,7,4,28],[-7,4,-18,7,7.4,26],[-6,7,-14,6,10.7,13],[-5,10,-14,5,13,-4],[-2.2,13,-8.7,2.2,21,-7.4],[-4,10,7,4,14,11]],
  boat:[[-2,-1,-6,2,1.7,6],[-1.5,1,-2.5,1.5,3.6,2],[-.5,3,.5,.5,6,.9]],
  pier:[[-6.4,2,0,6.4,3.6,60]],
  truck:[[-1.4,0,-4,1.4,4,4],[-1.1,3.8,-1,1.1,5.3,3.5],[-1.1,5,3.2,-.8,6.8,3.5]],
  launcher:[[-1.4,0,-4,1.4,3.1,4],[-1.1,2,-.8,1.1,5.4,1.8],[-2.3,0,-.7,2.3,1.4,3.6]],
  station:[[-9,9,-9,9,13,9],[9,9.5,-2,27,11.6,2],[23,0,-4,31,19.6,4],[24,19,-3,30,25.6,3]],
  buoy:[[-2.2,-.8,-2.2,2.2,1.14,2.2],[-.8,1.14,-.8,.8,2.16,.8],[-.61,2.16,-1.06,.61,3.05,1.06],[-.55,3.05,-.55,.55,5,.55]],
  beacon:[[-2.4,0,-2.4,2.4,.42,2.4],[-1.3,0,-1.2,1.3,2.2,1.2],[-.7,2,-.7,.7,15,.7]]
};
for(const s of [-1,1]){
  shapes.fighter.push([1.8*s-.58,.3,3,1.8*s+.58,3.7,7.8]);
  for(const z of [12,40])shapes.pier.push([5*s-.18,3.5,z-.2,5*s+.18,10.4,z+.2]);
  for(let z=1;z<60;z+=7)shapes.pier.push([5*s-1.4,0,z-.65,5*s+1.4,4.4,z+.65]);
  for(const [x,y,z] of [[6.85,-1.66,-4.5],[14.3,-2.04,.9]])
    shapes.bomber.push([s*x-1.1,y-1.1,z,s*x+1.1,y+1.1,z+5.6]);
  for(let i=0;i<6;i++){
    const x=(2+4*i)*s;
    shapes.bomber.push([x-2,-.7,-7.3+2.8*i,x+2,1.8,5+1.4*i]);
  }
  for(const d of [-1,1])shapes.station.push([s*8-.6,0,d*8-.6,s*8+.6,9,d*8+.6]);
}
for(let i=-7;i<=7;i++){
  const w=Math.sqrt(64-i*i);
  shapes.heli.push([i-1,2.18,-w,i+1,2.55,w]);
  shapes.station.push([2*i-2,12.45,-2*w,2*i+2,14.15,2*w]);
}
const air=new Set(['jet','fighter','bomber','heli','drone']);
const p=new Vector3(),q=new Vector3(),angles=new Euler(),inverse=new Quaternion();
const history=new Map(),pool=[],start={pos:new Vector3(),rot:new Quaternion()};
let active=null;
function each(m,visit){
  for(const a of m?.storyFlight?.actors??m?.opposition?.actors??[]){
    if(a.hidden||!a.pos||!Object.hasOwn(shapes,a.kind))continue;
    const kind=a.kind==='fighter'&&/^kite\b/i.test(a.label)?'jet':
      a.kind==='beacon'&&/buoy/i.test(a.label)?'buoy':a.kind;
    visit(a,kind,a.pos,inverse.setFromEuler(angles.set(a.pitch||0,-(a.hdg||0),-(a.bank||0),'YXZ')).invert());
  }
  if(m?.playerId!=null)for(const a of m.networkFrame?.actors||[]){
    if(!a.alive||a.id===m.playerId)continue;
    visit(a.id,'jet',remote.fromArray(a.pos),inverse.fromArray(a.rot).normalize().invert(),a.life);
  }
}
const remote=new Vector3();
function localHit(kind,a,b,r,from,to,oldRot,newRot){
  // Reject distant actors before rotating probe coordinates.
  const size=(kind==='pier'?62:kind==='station'||kind==='ferry'?33:kind==='bomber'?29:16)+r;
  if(Math.abs(a.x-from.x)>size&&Math.abs(b.x-to.x)>size&&(a.x-from.x)*(b.x-to.x)>0||
     Math.abs(a.z-from.z)>size&&Math.abs(b.z-to.z)>size&&(a.z-from.z)*(b.z-to.z)>0)return Infinity;
  p.subVectors(a,from).applyQuaternion(oldRot);
  q.subVectors(b,to).applyQuaternion(newRot);
  let t=Infinity;
  for(const box of shapes[kind])t=Math.min(t,boxHit(p,q,r,...box));
  return t;
}
export function cameraActors(m){active=m}
registerSolids('mission object',(a,b,r,jet)=>{
  if(jet||!active)return Infinity;
  let hit=Infinity;
  each(active,(_,kind,pos,rot)=>{
    hit=Math.min(hit,localHit(kind,a,b,r,pos,pos,rot,rot));
  });
  // The drone already has its own glancing-strike and kill logic.
  if(active.sandbox&&active.foes){
    for(const enemy of active.foes){
      inverse.copy(enemy.rot||active.rotation).invert();
      hit=Math.min(hit,localHit('drone',a,b,r,enemy.pos,enemy.pos,inverse,inverse));
    }
    return hit;
  }
  const drone=active.sandbox?active.foe?.pos:
    (active.id===3||active.id===5)&&!active.blast&&!active.hit?active.target:null;
  if(drone&&active.rotation){
    inverse.copy(active.rotation).invert();
    hit=Math.min(hit,localHit('drone',a,b,r,drone,drone,inverse,inverse));
  }
  return hit;
});

// Network and story poses advance once per frame, not per physics tick.
// Sweep both endpoints in the moving object's local frame to catch a
// crossing even when it starts and ends beyond the full wingspan.
export function recordActors(f,m){
  history.clear();
  start.pos.copy(f.pos);start.rot.copy(f.rot);start.aoa=f.aoa;start.gear=f.gear;
  each(m,(key,kind,pos,rot,life)=>{
    const old=pool[history.size]??={pos:new Vector3(),rot:new Quaternion()};
    old.pos.copy(pos);old.rot.copy(rot);old.life=life;
    history.set(key,old);
  });
}
export function actorContact(f,m){
  if(!history.size||f.crashed||f.failure)return;
  const candidates=[];
  each(m,(key,kind,pos,rot,life)=>{
    const old=history.get(key);
    if(!old||life!==old.life||old.pos.distanceToSquared(pos)>100**2)return;
    if(localHit(kind,start.pos,f.pos,9,old.pos,pos,old.rot,rot)>1)return;
    const end=pos.clone(),turn=rot.clone();
    candidates.push({name:air.has(kind)?'passing aircraft':kind,surface:air.has(kind)?'air':'rock',
      query:(a,b,r)=>localHit(kind,a,b,r,old.pos,end,old.rot,turn)});
  });
  if(!candidates.length)return;
  beginSweep(start);
  if(sweepJet(f,candidates)){f.crashed=true;f.play('impact')}
}
