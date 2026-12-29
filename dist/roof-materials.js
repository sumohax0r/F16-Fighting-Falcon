// Profile in physical roof coordinates. Interlocking pantiles have a
// continuous roll. Slate courses break bond on alternate rows. Fade each
// axis separately so a low pass still resolves the folds along a ridge.
export const roofMaterials=`
  float roofRelief(vec2 metres,vec2 footprint,float cover){
    if(cover> -7.5){
      bool zinc=cover< -6.5;
      float repeats=zinc?1.78:5.2;
      float fade=1.-smoothstep(.23,.79,footprint.x*repeats);
      float x=fract(metres.x*repeats);
      if(zinc){
        float bead=1.-smoothstep(.018,.084,abs(x-.5));
        float shade=1.-smoothstep(.012,.135,abs(x-.568));
        return fade*(.49*bead-.32*shade);
      }
      return fade*(.35*smoothstep(.14,.42,x)-.35*smoothstep(.57,.84,x)-.17);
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
    return lap*fade.y+groove*fade.x*(slate?fade.y:1.)+
      .21*(bond-.5)*min(fade.x,fade.y);
  }
`;
