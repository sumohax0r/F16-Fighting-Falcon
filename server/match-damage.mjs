// Permanent world changes are ordered by the room, independently of the
// short-lived combat feed. The only inputs are accepted flight poses and
// contacts computed by the server's own projectile simulation.
import {carrier,onDeck} from '../dist/airfields.js';
import {CityStrikes} from './city-strikes.mjs';
import {GlassPasses} from './glass-passes.mjs';
import {VesselStrikes} from './vessel-strikes.mjs';

const quantize=v=>v.map(n=>Math.round(n*100)/100);
const clamp=x=>Math.min(1,Math.max(0,x));

export class MatchDamage{
  constructor(){
    this.records=[];
    this.city=new CityStrikes();
    const emit=record=>this.records.push(record);
    this.glass=new GlassPasses(emit,this.city.destroyed);
    this.ships=new VesselStrikes(emit);
  }

  // Ground contact is resolved again against the shared fine heightfield
  // on each client. Do not project a wall, ship or deck hit onto the land.
  blast(kind,pos,time,surface,radius=kind==='bomb'?43:16,velocity,before){
    const point=quantize(pos);
    const start=before??this.city.history.length;
    if(before==null&&surface!=='ship'&&surface!=='deck')this.city.area(point,time,radius);
    const record={kind,pos:point,time,surface,radius};
    if(velocity)record.velocity=quantize(velocity);
    this.city.excavate(record);
    if(this.city.history.length>start)record.lots=this.city.history.slice(start);
    this.records.push(record);
    if(point[1]<radius+40)this.ships.strike(point,radius,time);
  }

  // A miss at the end of seeker life in empty sky has no persistent mark.
  // A solid struck en route does. Use the first point on that segment.
  obstacle(a,b,time,dt,kind){
    const ship=Math.min(a[1],b[1])<=40?this.ships.trace(a,b,time,dt):null;
    const before=this.city.history.length;
    const radius=kind==='bomb'?43:16;
    const wall=this.city.strike(a,ship||b,time,radius);
    const point=wall||ship;
    if(!point)return null;
    this.blast(kind,point,time,wall?'wall':'ship',radius,null,before);
    return {point,properties:this.city.history.length-before};
  }

  crash(actor,forward,ground,time){
    const {pos,speed}=actor,[x,y,z]=pos;
    const deck=onDeck(x,z)&&y>=carrier.y-4;
    const clearance=y-Math.max(0,ground(x,z));
    const vertical=Math.abs(forward[1]*speed);
    if(speed<=46&&vertical<23)return;
    // Bound the energy by one aircraft. A network packet cannot prescribe
    // a blast radius, damage list, direction independent of pose or score.
    const shock=clamp(Math.max((speed-49)/204,(vertical-4)/44));
    const energy=.64*(speed/250)**2+.16*(vertical/140)**2+(actor.fuel===0?0:.24*shock);
    const radius=Math.round(400*Math.cbrt(clamp(energy)))/10;
    const before=this.city.history.length;
    const nose=pos.map((v,i)=>v+10*forward[i]);
    const wall=this.city.strike(pos,nose,time,radius);
    const ship=!deck&&y<42&&this.ships.strike(pos,12,time);
    // A wing may clip a mast, tower or suspension cable without the
    // centre line hitting a wall. Only reach geometry near the actual
    // impact, never project an elevated burst onto the ground below.
    if(!wall&&!ship){
      if(clearance>400&&!deck||deck&&y>carrier.y+90)return;
      if(speed<115&&vertical<16&&clearance<5)return;
    }
    const surface=wall?'wall':ship?'ship':deck?'deck':clearance>90?'air':clearance>12?'structure':'ground';
    this.blast('aircraft',wall||pos,time,surface,radius,forward.map(n=>n*speed),before===this.city.history.length?undefined:before);
  }
}
