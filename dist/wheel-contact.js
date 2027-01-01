import {gearY} from './airfields.js';

// Project the main axle onto the runway. Pitch and strut travel shift the
// contact patch along the ground during rotation and on a hard landing.
export function mainAxle(f,axis,out){
  const forward=f.forward||axis,independent=f.up&&f.leftStrut!=null&&f.rightStrut!=null;
  const drop=1.599-(independent?(f.leftStrut+f.rightStrut)*.5:f.strut||0);
  const patch=f.contactPatch;
  const height=independent?f.pos.y-drop*f.up.y-.506*forward.y-.321:f.pos.y-gearY-(f.heave||0);
  return out.set(
    f.pos.x-.506*forward.x-drop*(f.up?.x||0),
    patch&&patch.type===f.surface?patch.y-.506*Math.tan(patch.pitch):height+(f.gearFailure==='tire'?.056:0),
    f.pos.z-.506*forward.z-drop*(f.up?.z||0));
}

// Signed offset from the midpoint to the right contact patch. A strut
// shortens as that side of the aircraft rolls down onto the tyre.
export function axleRise(f){
  if(f.contactPatch&&f.contactPatch.type===f.surface)return -1.177*Math.tan(f.contactPatch.bank);
  const delta=((f.rightStrut||0)-(f.leftStrut||0))*.5;
  return 1.177*(f.right?.y||0)+delta*(f.up?.y??1)+(f.gearFailure==='tire'?.056*f.gearSide:0);
}

// Transfer the trail to the loaded wheel as the other lifts. Positive
// weights darken the starboard track relative to the port track.
export function wheelBias(f){
  if(f.leftLoaded===false)return 1;
  if(f.rightLoaded===false)return -1;
  return Math.max(-.88,Math.min(.88,((f.rightStrut||0)-(f.leftStrut||0))*4.2));
}
