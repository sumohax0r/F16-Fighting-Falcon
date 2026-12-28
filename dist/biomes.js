// Survey metres, +X east, +Z south. The climate extends out into each
// bay so offshore reefs and reflected hills change with the island.
export const biomeRegions={
  tropical:{x:-18000,z:22000,rx:14000,rz:14000},
  desert:  {x: 31000,z:15000,rx:21000,rz:16000},
  frozen:  {x: 28000,z:-38000,rx:25000,rz:17000},
  forest:  {x:-12000,z:-30000,rx:20000,rz:17000},
  alpine:  {x: 39000,z:-11000,rx:15000,rz:10000}
};

function weight(x,z,r){
  const u=(x-r.x)/r.rx,v=(z-r.z)/r.rz;
  const a=Math.max(0,Math.min(1,(1.21-u*u-v*v)/.72));
  return a*a*(3-2*a);
}

export function biomeWeights(x,z,out={}){
  // Bend the transition through the headlands. Only the eastern high
  // country uses a simple ellipse, evaluated directly by the shader.
  const u=x+1320*Math.sin(z*.00034)+510*Math.sin((x+z)*.00081);
  const v=z+1470*Math.sin(x*.00027)+460*Math.cos((z-x)*.00117);
  out.tropical=weight(u,v,biomeRegions.tropical);
  out.desert=weight(u,v,biomeRegions.desert);
  out.frozen=weight(u,v,biomeRegions.frozen);
  out.forest=weight(u,v,biomeRegions.forest);
  out.alpine=weight(x,z,biomeRegions.alpine);
  return out;
}

// One bilinear sample per fragment. The centres of these 400 m cells
// align with world coordinates, not the corners of the 25 m survey.
export const biomeSize=256;
export function biomePixels(){
  const data=new Uint8Array(biomeSize*biomeSize*4),b={};
  let i=0;
  for(let j=0;j<biomeSize;j++)for(let k=0;k<biomeSize;k++){
    biomeWeights((k+.5)*400-40200,(j+.5)*400-61200,b);
    data[i++]=Math.round(255*b.tropical);
    data[i++]=Math.round(255*b.desert);
    data[i++]=Math.round(255*b.frozen);
    data[i++]=Math.round(255*b.forest);
  }
  return data;
}

// The northwest has a higher treeline, including 40 m of crown clearance.
const temperateLift=920,tropicalLift=580;
export const forestCeiling=1140+temperateLift;
export const treelineLift=region=>temperateLift*region.forest+tropicalLift*region.tropical;
const peak=biomeRegions.alpine;
export const biomeGLSL=`
uniform sampler2D biomes;
vec4 biomeAt(vec2 xz){
  return textureLod(biomes,(xz+vec2(40200.,61200.))/102400.,0.);
}
float treelineLift(vec4 zone){return ${temperateLift}.*zone.a+${tropicalLift}.*zone.r;}
float highCountry(vec2 xz){
  vec2 d=(xz-vec2(${peak.x}.,${peak.z}.))/vec2(${peak.rx}.,${peak.rz}.);
  return 1.-smoothstep(.49,1.21,dot(d,d));
}
`;
