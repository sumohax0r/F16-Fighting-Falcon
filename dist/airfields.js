// Shared by the flight model and multiplayer service checks. All dimensions
// are metres. Local positive Z is aft of the ship, towards the approach.
import {fieldSurface,infield} from './field.js';

export const airport={x:2000,y:35,z:0};
// The authored plan is shared with the deck mesh. Only the plan is scaled,
// so deck elevation and the sizes of the tugs and island stay unchanged.
export const carrierPlan={halfWidth:25,halfLength:160,wireHalfWidth:16.5,wires:[100,88,76,64],
  catapults:[{x:-8.22,z:2},{x:8.22,z:-16}],
  // Station Z, distance to port edge, distance to starboard edge.
  rim:[[-160,25,25],[-139,25,25],[-109,31,33],[-88,31,41],[-53,35,41],[44,35,41],
    [69,33,39],[106,33,39],[128,32,33],[145,25,25],[160,25,25]]};
const scale=1.5,metres=n=>n*scale,shift=(x,z)=>({x:x*(scale-1),z:z*(scale-1)});
const wires=carrierPlan.wires.map(metres);
// The southern deepwater channel leaves a six-kilometre clear approach
// on both ends and a direct, low route through the bay to North Coast.
export const carrier={x:-1600,y:20,z:34000,heading:0,scale,
  halfWidth:metres(carrierPlan.halfWidth),halfLength:metres(carrierPlan.halfLength),
  wires,wireHalfWidth:metres(carrierPlan.wireHalfWidth),touchdown:wires[0]+10,
  islandShift:shift(35,-12),lightsShift:shift(-28.8,120),
  rim:carrierPlan.rim.map(station=>station.map(metres))};
export const gearY=1.92;
// Local X and Z of each shuttle, facing the bow (-Z).
export const catapults=carrierPlan.catapults.map(({x,z})=>({x:metres(x),z:metres(z)}));
export const onCarrier=(x,z)=>Math.abs(x-carrier.x)<=carrier.halfWidth&&Math.abs(z-carrier.z)<=carrier.halfLength;

// The rectangular landing lane sits inside a wider, tapered flight deck.
export function onDeck(x,z){
  z-=carrier.z;
  if(Math.abs(z)>carrier.halfLength)return false;
  x-=carrier.x;
  if(Math.abs(x)<=carrier.halfWidth)return true;
  const side=x<0?1:2;
  for(let i=1;i<carrier.rim.length;i++){
    const a=carrier.rim[i-1],b=carrier.rim[i];
    if(z<=b[0])return Math.abs(x)<=a[side]+(b[side]-a[side])*(z-a[0])/(b[0]-a[0]);
  }
  return false;
}

export function serviceField(x,z){
  if(onCarrier(x,z))return 'carrier';
  return infield(x,z)&&fieldSurface(x,z)!=='grass'?'airport':null;
}

// Server snapshots have array positions and no ground-contact flag. Validate
// wheel height and speed independently even if the caller knows it's parked.
export function serviceAt(f){
  if(!f?.pos||f.alive===false||f.crashed||f.grounded===false||f.settling||f.tow||
    !(f.gear>=.96&&f.speed>=0&&f.speed<=1))return null;
  const p=f.pos,field=serviceField(p.x??p[0],p.z??p[2]);
  const height=field==='carrier'?carrier.y:airport.y;
  return field&&Math.abs((p.y??p[1])-height-gearY)<=.25?field:null;
}
