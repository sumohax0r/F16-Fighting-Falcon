// The coarse field rolls with the particle. The second sample supplies both
// fine density (RG) and the slope of the billows (BA) for directional light.
export const puffFragment=`
uniform sampler2D grain;
varying vec4 groupInfo;
varying float opacity;
varying vec2 vUv,local,lightSlope;
void main(){
  float r2=dot(vUv,vUv);
  if(r2>1.)discard;
  float kind=groupInfo.x,age=groupInfo.y,seed=groupInfo.z,heat=groupInfo.w;
  vec2 offset=vec2(.39,-.73)*seed;
  vec2 drift=lightSlope*age;
  vec2 detail=texture2D(grain,local*.24+offset*.38+drift*.18).rg;
  vec2 p=local*.67+drift*.29;
  vec2 slope=lightSlope;
  if(kind>1.5){
    // Keep the streams upright as the larger eddies turn beneath them.
    bool fire=kind>2.5;
    p=vUv*(fire?vec2(1.48,.39):vec2(1.08,.84));
    p.y-=age*(fire?.61:.28);
    slope=vec2(.45,-.89);
  }
  vec4 cloud=texture2D(grain,p+offset+.29*detail);
  float relief=dot(cloud.ba-.5,slope);
  float n=.36*detail.x+.40*cloud.r+.24*cloud.g;
  // Fade even the densest regions to zero at the boundary of the sheet.
  float depth=(1.-r2)*(.24+1.12*n);
  float a=opacity*smoothstep(.14,.84,depth);
  if(a<.006)discard;
  float lit=clamp(.55+dot(vUv,vec2(-.22,.43))+.78*relief
                  +.38*(cloud.g+detail.x-1.)-.16*depth,0.,1.);
  vec3 col;
  if(kind<.5){
    // Cool skylight on the upper lobes, reflected fire beneath the soot.
    col=mix(vec3(.012,.014,.017),vec3(.22,.24,.27),lit*lit);
    col+=vec3(.041,.047,.054)*age;
    col+=vec3(.84,.158,.019)*heat*(1.-lit)*(.34+depth)*(.75-.48*vUv.y);
    a*=.51+.49*smoothstep(.24,.72,n);
  }else if(kind<1.5){
    // For contact particles heat blends soil into gray tire smoke.
    vec3 dust=mix(vec3(.083,.049,.025),vec3(.56,.405,.235),lit);
    vec3 rubber=mix(vec3(.054,.062,.073),vec3(.39,.42,.46),lit);
    col=mix(dust,rubber,heat);
    a*=.39+.61*smoothstep(.27,.71,n);
  }else if(kind<2.5){
    float froth=smoothstep(.32,.74,cloud.g+.20*relief);
    col=mix(vec3(.108,.235,.31),vec3(1.46,1.60,1.74),
            .14+.48*lit+.26*froth+.12*age);
    a*=.27+.73*froth;
  }else{
    // Fine streaks cool into separate orange tongues above a shared hot base.
    float temp=1.10*heat-.52*r2-.15*vUv.y+.13*relief
               +.80*(cloud.g-.5)+.51*(cloud.r-.5);
    vec3 ember=mix(vec3(.043,.013,.007),vec3(1.96,.105,.005),smoothstep(.14,.47,temp));
    vec3 flame=mix(ember,vec3(5.75,1.49,.061),smoothstep(.43,.79,temp));
    col=mix(flame,vec3(10.2,6.55,2.14),smoothstep(.78,1.03,temp));
    a*=smoothstep(.085,.47,temp);
  }
  if(a<.006)discard;
  gl_FragColor=vec4(col,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
