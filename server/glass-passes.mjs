import {cities,cityLots,inCity} from '../dist/skyline-plan.js';
import {indexGlass,glassPatch,freePatch,patches} from '../dist/glass-pass.js';

// Use the same dense survey IDs and half-extents as createSkyline.
// The spatial index is shared, but each room keeps only damaged walls.
let visit;
function survey(){
  const buildings=[];
  for(const [district,city] of cities.entries()){
    for(const [lot,b] of cityLots(city).entries()){
      buildings.push({district,lot,glassId:buildings.length,x:b.x,z:b.z,dx:b.dx,dz:b.dz,
        w:b.w/2,d:b.d/2,bottom:city.y,eaves:city.y+b.h-(b.rise??0)});
    }
  }
  return indexGlass(buildings);
}
const cm=n=>Math.round(n*100)/100;

export class GlassPasses{
  walls=new Map();
  constructor(emit,destroyed){
    this.emit=emit;
    this.destroyed=destroyed;
  }
  pass(actor,time){
    const {speed,pos:[x,y,z]}=actor;
    if(actor.alive===false||actor.grounded||!(speed>105)||y>=670||!inCity(x,z,50))return 0;
    visit??=survey();
    const hits=[];
    visit(x,y,z,speed,(b,wall,offset,height,radius)=>{
      if(this.destroyed?.[b.district].has(b.lot))return 0;
      // Round before testing overlaps so the recorded position is the
      // one used to decide every subsequent break on this wall.
      offset=cm(offset);height=cm(height);radius=cm(radius);
      const patch=glassPatch(b,wall,offset,height,radius);
      const key=b.glassId*4+patch.face;
      let data=this.walls.get(key);
      if(!data)this.walls.set(key,data=new Float32Array(4*patches));
      const slot=freePatch(patch,data);
      if(slot<0)return 0;
      data.set([patch.along,height,radius],slot*4);
      hits.push(Object.freeze([b.glassId,wall,offset,height,radius,slot]));
      return 1;
    });
    if(hits.length)this.emit(Object.freeze({kind:'glass',time,
      pos:Object.freeze([cm(x),cm(y),cm(z)]),hits:Object.freeze(hits)}));
    return hits.length;
  }
}
