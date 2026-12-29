import {gearY} from './airfields.js';

// Project the main axle onto the runway. Pitch and strut travel shift the
// contact patch along the ground during rotation and on a hard landing.
export function mainAxle(f,axis,out){
  const forward=f.forward||axis,drop=1.599-(f.strut||0);
  return out.set(
    f.pos.x-.506*forward.x-drop*(f.up?.x||0),
    f.pos.y-gearY-(f.heave||0)+(f.gearFailure==='tire'?.056:0),
    f.pos.z-.506*forward.z-drop*(f.up?.z||0));
}
