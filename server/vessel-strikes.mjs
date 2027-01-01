import {vesselContact} from '../dist/vessel-contact.js';

const vector=([x,y,z])=>({x,y,z});

// Match time dates each wreck. Only the live ferry pose includes the
// weather epoch, just as in the coast renderer. Each room owns its fleet.
export class VesselStrikes{
  wrecks=[];
  constructor(emit,startTime=0){
    this.emit=emit;
    this.startTime=startTime;
  }
  // Probe without sinking anything. A closer obstacle can still stop the shot.
  trace(start,end,time,dt=0){
    if(Math.min(start[1],end[1])>32)return null;
    const hit=vesselContact(vector(start),vector(end),time+this.startTime,dt,this.wrecks);
    return hit?start.map((x,i)=>x+(end[i]-x)*hit.t):null;
  }
  // Only accepted crash positions and server-computed blasts enter here.
  strike(pos,radius,time){
    if(!Array.isArray(pos)||pos.length!==3||!pos.every(Number.isFinite)||
       !Number.isFinite(radius)||radius<0||!Number.isFinite(time))return 0;
    const p=vector(pos);
    let count=0;
    // A traced point on a rotated side can round just outside the hull.
    vesselContact(p,p,time+this.startTime,0,this.wrecks,Math.max(radius,1e-7),id=>{
      this.wrecks[id]=time;
      this.emit({kind:'vessel',id,time});
      count++;
    });
    return count;
  }
}
