// One seasonal field for individual trees, distant strips, the ground and
// river reflections. Inputs already exist in the planting and terrain passes.
// Estuary tributaries sit near sea level. The elevated glacial river has a
// separate datum and retains its own willow and larch distribution.
function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

export function groveSeason(y,up,zone,patch,stand,grove,leaf,weight){
  const temperate=1-Math.max(zone.tropical,zone.desert,zone.frozen);
  if(y>=690||up<=.47||temperate===0)return 0;
  const low=1-smooth(17,122,y);
  const broadleaf=weight*(leaf-.44);
  const pool=.49*patch+.33*stand+.18*grove+.066*low+.105*broadleaf;
  if(pool<=.49)return 0;
  // Maples and riparian alder flush first. High spruce shoulders and
  // stands mapped as dense conifers retain cool, dark needles.
  const strength=.65+.21*low+.25*broadleaf-.06*zone.forest;
  return smooth(.49,.712,pool)*strength*temperate*smooth(.47,.89,up)*(1-smooth(206,690,y));
}

export const forestPaletteGLSL=`
float groveSeason(float y,float up,vec4 zone,float patches,float stand,float grove,float leaf,float weight){
  float temperate=1.-max(zone.r,max(zone.g,zone.b));
  if(y>=690.||up<=.47||temperate==0.)return 0.;
  float low=1.-smoothstep(17.,122.,y);
  float broadleaf=weight*(leaf-.44);
  float pool=.49*patches+.33*stand+.18*grove+.066*low+.105*broadleaf;
  float strength=.65+.21*low+.25*broadleaf-.06*zone.a;
  return smoothstep(.49,.712,pool)*strength*temperate*smoothstep(.47,.89,up)*(1.-smoothstep(206.,690.,y));
}
`;
