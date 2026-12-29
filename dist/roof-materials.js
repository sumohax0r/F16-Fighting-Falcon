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

  // Return colour contrast, tangent-plane normal offsets and roughness in
  // one pass. Fade narrow seams before their parent course disappears.
  vec4 roofProfile(vec2 metres,vec2 footprint,float cover){
    if(cover> -7.5){
      bool zinc=cover< -6.5;
      float repeats=zinc?1.78:5.2;
      float fade=1.-smoothstep(.23,.79,footprint.x*repeats);
      float x=fract(metres.x*repeats);
      if(zinc){
        float bead=1.-smoothstep(.018,.084,abs(x-.5));
        float shade=1.-smoothstep(.012,.135,abs(x-.568));
        float fine=1.-smoothstep(.025,.16,footprint.x*repeats);
        float fold=terrainNormals?clamp(10.*(x-.5),-.5,.5)*bead*fine:0.;
        return vec4(fade*(.49*bead-.32*shade),fold,0.,.38+fine*(.22*shade-.13*bead));
      }
      float roll=smoothstep(.14,.42,x)-smoothstep(.57,.84,x);
      float bend=terrainNormals?-.28*sin(6.283185*x)*fade:0.;
      return vec4(fade*(.35*roll-.17),bend,0.,.43+fade*(.07-.14*roll));
    }
    bool slate=cover< -8.5;
    vec2 repeats=slate?vec2(2.94,4.13):vec2(3.71,3.08);
    vec2 fade=1.-smoothstep(vec2(.26),vec2(.78),footprint*repeats);
    vec2 tile=metres*repeats;
    if(slate)tile.x+=.5*mod(floor(tile.y),2.);
    vec2 f=fract(tile);
    float bond=fract(dot(floor(tile),vec2(.618,.317)));
    float lap=.11*(1.-smoothstep(.0,.18,f.y))-.36*smoothstep(.72,.99,f.y);
    float groove=slate?-.28*smoothstep(.86,.99,f.x):
      .32*(1.-smoothstep(.03,.4,abs(f.x-.35)))-.23*smoothstep(.51,.91,f.x);
    float tileFade=min(fade.x,fade.y);
    float relief=lap*fade.y+groove*fade.x*(slate?fade.y:1.)+.21*(bond-.5)*tileFade;
    vec2 tilt=vec2(0.);
    if(terrainNormals){
      // Slate has a bevel on both sides of the joint. A pantile has one
      // continuous curved roll. The upper edge overlaps the next course.
      vec2 fine=1.-smoothstep(vec2(.048),vec2(.23),footprint*repeats);
      vec2 edge=fract(f+.5)-.5;
      vec2 bevel=clamp(-5.*edge,vec2(-.32),vec2(.32))*
        (1.-smoothstep(vec2(.025),vec2(.14),abs(edge)))*fine;
      tilt.x=slate?bevel.x*fade.y:.36*sin(6.283185*(f.x-.35))*fade.x;
      tilt.y=bevel.y+.029*fade.y;
    }
    float rough=(slate?.57:.74)+.23*(bond-.5)*tileFade-.18*relief;
    return vec4(relief,tilt,rough);
  }
`;
