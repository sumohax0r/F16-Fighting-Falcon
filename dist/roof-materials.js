// Shared by the urban and coastal building shaders with the terrain maps.
export const roofMaterials=`
  // Reconstruct the frame from the actual eave and pitch. The two slopes
  // of a roof often have opposite UV handedness. Degenerate UVs are flat.
  vec3 panelNormal(vec3 n,vec3 wx,vec3 wy,vec2 dx,vec2 dy,vec2 tilt){
    vec3 t=wx*dy.y-wy*dx.y;
    t*=inversesqrt(max(1.e-20,dot(t,t)));
    float hand=sign(dx.x*dy.y-dx.y*dy.x);
    return normalize(n+t*(hand*tilt.x)+cross(n,t)*tilt.y*abs(hand));
  }

  // The earth atlas carries height and ridges in RG, and the two filtered
  // derivatives of the same height field in BA. Glazed steel stays slick
  // beside porous clay, even where both have picked up the same rain film.
  vec2 grainNormal(vec4 grain){return grain.ba-vec2(128./255.);}
  float finishRoughness(float baseRough,vec4 grain,float wet){
    return clamp(baseRough+.28*(grain.g-.5)+.21*(grain.r-.5)-.31*wet,.12,.96);
  }
  vec3 roofPatina(vec3 paint,float metal,vec4 grain,float edge,float amount){
    float deposit=smoothstep(.52,.87,grain.g+.21*edge+.08*(.5-grain.r));
    vec3 aged=mix(vec3(.065,.073,.042),vec3(.192,.089,.042),metal);
    return mix(paint,aged,.36*amount*deposit);
  }

  // A rounded rib with a flat tangent at the crown and in the trough.
  // Keep the light and normal on the same curve, including at the wrap.
  // Subtract the mean height (8/15) so distant sheets keep their colour.
  vec2 roofRoll(float phase){
    float x=2.*fract(phase)-1.;
    float arc=1.-x*x;
    return vec2(arc*arc-8./15.,x*arc);
  }

  // Return colour contrast, tangent-plane normal offsets and roughness in
  // one pass. Fade narrow seams before their parent course disappears.
  vec4 roofProfile(vec2 metres,vec2 footprint,float cover){
    if(cover> -7.5){
      bool zinc=cover< -6.5;
      float repeats=zinc?1.78:5.2;
      float pixel=footprint.x*repeats;
      float fade=1.-smoothstep(.21,.71,pixel);
      float x=metres.x*repeats;
      if(zinc){
        // The narrow folded edge casts a contact shadow on a shallow pan.
        // The bow of the sheet still catches light once the fold is lost.
        float d=fract(x)-.5;
        float pan=1.-2.*abs(d);
        float bead=max(1.-11.*abs(d),0.);
        float shade=max(1.-7.*abs(d-.073),0.);
        float fine=1.-smoothstep(.046,.26,pixel);
        float fold=terrainNormals?d*(16.*bead*fine+.46*pan*fade):0.;
        float relief=.105*(pan-.5)*fade+fine*(.61*bead-.37*shade);
        return vec4(relief,fold,0.,.38+fine*(.22*shade-.13*bead));
      }
      vec2 roll=roofRoll(x)*fade;
      return vec4(.39*roll.x,terrainNormals?.83*roll.y:0.,0.,.43-.17*roll.x);
    }
    bool slate=cover< -8.5;
    vec2 repeats=slate?vec2(2.94,4.13):vec2(3.71,3.08);
    vec2 pixel=footprint*repeats;
    float rough=slate?.57:.74;
    if(min(pixel.x,pixel.y)>=.71)return vec4(0.,0.,0.,rough);
    vec2 fade=1.-smoothstep(vec2(.21),vec2(.71),pixel);
    vec2 tile=metres*repeats;
    if(slate)tile.x+=.5*mod(floor(tile.y),2.);
    vec2 f=fract(tile);
    vec2 id=floor(tile);
    float bond=fract(dot(id,vec2(.618,.317))+.137*id.x*id.y);
    float variation=(bond-.5)*min(fade.x,fade.y);
    // The exposed lip stands proud of the shaded course below it.
    vec2 fine=clamp(1.22-4.5*pixel,0.,1.);
    float lip=max(1.-6.*f.y,0.)*fine.y;
    float lap=.16*lip-.35*max(4.*f.y-3.,0.)*fade.y;
    float relief=lap+.23*variation;
    vec2 tilt=vec2(0.,.038*fade.y+.055*variation-.37*lip);
    if(slate){
      float joint=fract(f.x+.5)-.5;
      float bevel=max(1.-10.*abs(joint),0.)*fine.x*fade.y;
      relief-=.27*bevel;
      tilt.x=-11.*joint*bevel;
    }else{
      vec2 roll=roofRoll(f.x+.15)*fade.x;
      relief+=.53*roll.x;
      tilt.x=1.04*roll.y;
    }
    return vec4(relief,terrainNormals?tilt:vec2(0.),rough+.25*variation-.21*relief);
  }
`;
