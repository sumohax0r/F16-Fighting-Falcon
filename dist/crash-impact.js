// Classify once against the undisturbed surface. A crater stamped by this
// crash must not turn a surface strike into an airburst on the next draw.
import {Vector3} from './three.module.js';
import {carrier,gearY} from './airfields.js';
import {ground,baseGround,riverWater} from './terrain.js';

const {min,max,abs,hypot}=Math;
const up=new Vector3(0,1,0);

export function crashImpact(f){
  const speed=max(0,f.speed||0),bank=f.bank||0,slip=f.slip||0;
  const {x,y,z}=f.pos;
  const surface=f.ground===ground?baseGround:f.ground||(()=>y-gearY);
  const deck=f.surface==='carrier',floorY=deck?carrier.y:max(0,surface(x,z));
  const clearance=y-floorY;
  const structure=/structure|building|collision|bridge|power lines/i.test(f.failure)&&!/flight deck/i.test(f.failure);
  const elevated=structure&&clearance>6;
  const water=!elevated&&(f.surface==='water'||/Water impact/i.test(f.failure)||
    f.surface==='rock'&&!structure&&riverWater(x,z,floorY));
  const air=!water&&(elevated||f.surface==='air'||/breakup/i.test(f.failure));
  const pavement=deck||f.surface==='runway'||f.surface==='pavement'||f.surface==='road';
  const course=new Vector3(f.forward?.x||0,0,f.forward?.z||0);
  const horiz=speed*min(1,hypot(course.x,course.z));
  if(course.lengthSq()<.001)course.set(0,0,-1);
  course.normalize().applyAxisAngle(up,-slip);

  // A jet flying level into rising terrain can strike at high normal speed.
  const climb=f.vs??f.climb??speed*(f.forward?.y||0);
  let impact=abs(climb);
  if(!air&&!water&&!deck&&!f.grounded){
    const normal=new Vector3(surface(x-2,z)-surface(x+2,z),4,surface(x,z-2)-surface(x,z+2)).normalize();
    impact=max(0,-horiz*course.dot(normal)-climb*normal.y);
  }
  const destroyed=/destroyed by|missile hit|shot down/i.test(f.failure);
  const scrape=!water&&!air&&!destroyed&&speed<115&&(!structure||speed<=46)&&impact<16&&abs(bank)<1.08;
  const blast=!water&&!scrape&&(air||destroyed||speed>=145||impact>=23||structure&&speed>46||
    f.surface==='rock'&&speed>92||abs(bank)>1.23);
  const shock=air||destroyed?1:min(1,max((speed-49)/204,(impact-4)/44,structure?min(.57,speed/100):0,abs(bank)*.45));
  return {air,water,structure,elevated,deck,blast,pavement,scrape,speed,impact,shock,
    elevation:air?y:floorY,clearance,course,horiz,climb,bank,slip};
}
