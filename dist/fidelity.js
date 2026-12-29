// The geometry caches have three mesh densities. Lighting, AA, weather,
// filtering and reflection budgets are selected independently on five tiers.
export const profiles=Object.freeze(['Ultra Low','Low','Medium','High','Ultra']);
// Metres along the view ray. Leave a guard band after the atmospheric
// fade for depth quantization, then supply clear pixels before the camera
// clips the landscape. Keep these distances identical on all presets.
export const sceneryRange=Object.freeze({fadeStart:41200,fadeEnd:62000,clear:64000,far:72000});
const meshes=[0,0,1,2,2];
export const legacyTier=q=>[1,2,3][q]??2;
export const graphicsTier=settings=>Number.isInteger(settings.fidelity)&&profiles[settings.fidelity]?
  settings.fidelity:legacyTier(settings.quality);
export function setTier(settings,tier){
  const value=Number.isInteger(tier)&&profiles[tier]?tier:2;
  settings.fidelity=value;
  settings.quality=meshes[value];
  return value;
}

export const ultra=profiles.length-1;
export const minimumFPS=50;
export const frameBudget=1/minimumFPS;

// At 50 FPS on a 60 Hz display four normal frames can precede a
// double-length frame. Keep its entire excess so 48 FPS still registers.
// Clamp long stalls and absorb small rounding errors in frame timestamps.
export function frameExcess(dt){
  return Math.min(.016,dt-frameBudget-.00001);
}
