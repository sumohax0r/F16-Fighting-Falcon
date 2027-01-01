import {Vector3,Quaternion} from './three.module.js';
import {onDeck,carrier} from './airfields.js';
import {riverWater} from './terrain.js';
import {createDebrisFlight} from './crash-debris.js';

// In structural loss order. Outward and vertical impulses (m/s), spin
// (rad/s), drag per metre and pivot height with the broad face down.
const parts=[
  [-2.5,-3.2,2.5,.00041,.365],[2.5,-3.2,2.5,.00041,.365],
  [11,3,7.6,.0021,.205],[-9,3.8,5.9,.0017,.325],
  [0,9,5.2,.0016,.15],
  [6,2.6,4.5,.0012,.392],[-6,2.6,4.5,.0012,.402]
];
const face=new Vector3(),tilt=new Quaternion(),rest=new Quaternion();

export function releasePart(obj,piece,f,random){
  const [out,lift,spin,drag,height]=parts[piece];
  const impact=f.crashed&&f.surface!=='air';
  const speed=impact?Math.min(36,f.speed*(.10+.09*random())):
    f.crashed?Math.min(133,f.speed*.48):f.speed;
  const kick=(f.crashed?1.65:1)*(.83+.34*random());
  const v=f.forward.clone().multiplyScalar(speed)
    .addScaledVector(f.right,kick*(out||random()*6-3)).addScaledVector(f.up,lift*kick);
  if(impact)v.y=4+random()*9;
  const axis=new Vector3(random()-.5,random()-.5,(Math.sign(out)||1)*(.4+random())).normalize();
  // Use the launch air density and speed to fit drag for the short arc.
  const dragK=f.crashed?(impact?.32:1.05)*(.76+.48*random()):drag*speed*(f.density??1);
  const ground=f.ground;
  const baseAt=(x,z)=>onDeck(x,z)?carrier.y:Math.max(0,ground(x,z));
  function waterAt(x,z){
    if(onDeck(x,z))return false;
    const h=ground(x,z);
    return h<=0||riverWater(x,z,h);
  }
  const pavement=f.surface==='carrier'||f.surface==='runway'||f.surface==='pavement';
  const body={origin:obj.position,velocity:v,size:height/.28,dragK};
  const sample=createDebrisFlight(body,baseAt,f.surface==='water',pavement,waterAt);
  return {obj,v,t:0,sample,axis,spin:spin*kick,pose:obj.quaternion.clone(),
    fin:piece===4,contact:{normal:new Vector3()}};
}

export function movePart(d,f,dt){
  if(!(dt>0))return;
  d.t+=dt;
  const {obj,contact}=d;
  obj.visible=d.sample(obj.position,d.t,contact);
  if(!obj.visible)return;
  const q=obj.quaternion.copy(d.pose);
  obj.rotateOnAxis(d.axis,d.spin*contact.spinTime);
  if(contact.settle>0){
    // The fin rests on its side. Preserve each section's final heading.
    face.set(d.fin?1:0,d.fin?0:1,0).applyQuaternion(q);
    tilt.setFromUnitVectors(face,contact.normal);
    q.slerp(rest.multiplyQuaternions(tilt,q),contact.settle);
  }
}
