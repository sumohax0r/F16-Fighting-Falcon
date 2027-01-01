// The ridge runs across the driveway. The two sloping planes use the
// same eaves and rise as the collision volume, including on rotated sites.
const cladding=[
  [0x924333,0x7f9690,0xad9a77,0x994f41],
  [0x815638,0x693e2c,0x7a432d,0x956145],
  [0xf1ddbd,0xe4bd96,0xf1ece0,0xebd4b0]
];
const roofs=[
  [0x555d61,0x596c68,0x754d39,0x888b84],
  [0x444a51,0x545962,0x4b5957,0x54453c],
  [0xc67c54,0x9e4933,0xc09a76,0xb4623e]
];
export function machineShed(model,trim,b,lot,style){
  const {x,z,dx,dz,w,d,rise,bottom}=b,h=b.eaves-bottom;
  const {design,farmId}=lot,wall=cladding[style][design],roof=roofs[style][design];
  const steel=0x4e5557,glass=0x314855,timber=style===1;
  // The low two bits already select the shed plan. Take the trim and
  // door stock from the next pair so identical plans can differ.
  const finish=(farmId>>>2)&3;
  const cap=(timber?[0xb7aca0,0xc6b691,0xe0d4be,0xb89571]:
    [0xefe4d0,0xd4ccaf,0xc6d1c8,0xb3bdc0])[finish];
  const leaf=(timber?[0x5c382c,0x693c2b,0x714a35,0x573c29]:
    [0x718280,0x66584c,0x526674,0x656e63])[finish];
  const P=(u,y,v)=>[x+u*dx-v*dz,bottom+y,z+u*dz+v*dx];
  const panel=(c,a,t,y,Y,v,kind=0)=>trim.face(c,[P(a,y,v),P(t,y,v),P(t,Y,v),P(a,Y,v)],kind);
  const side=(c,u,a,t,y,Y,kind=0)=>trim.face(c,[P(u,y,a),P(u,y,t),P(u,Y,t),P(u,Y,a)],kind);
  const run=d+.24,y=v=>h+rise*(1-v/d),eave=y(run);
  model.solid(P,0,-.12,0,2*w,h+.12,2*d,wall,timber?-1:-6);
  for(const s of [-1,1]){
    model.face(wall,[P(s*w,h,-d),P(s*w,h,d),P(s*w,h+rise,0)],timber?-1:-6);
    const slope=(u,v,lift=0)=>P(u,y(v)+lift,v*s);
    model.face(roof,[slope(-w-.19,run),slope(w+.19,run),slope(w+.19,0),slope(-w-.19,0)],
      style===2&&design===1?-8:-7);
    const sheet=(c,l,r,a,t,lift,kind=0)=>trim.face(c,[
      slope(l,t,lift),slope(r,t,lift),slope(r,a,lift),slope(l,a,lift)],kind);
    sheet(cap,-w-.23,w+.23,0,.12,.044);
    // The outer edge folds back below each roof. Only its exposed faces
    // and the return from the catch channel to the downpipe are needed.
    for(const k of [-1,1]){
      const edge=k*(w+.19);
      trim.face(cap,[slope(edge,0),slope(edge,run),slope(edge,run,-.17),slope(edge,0,-.17)]);
      trim.face(steel,[slope(edge,0,-.17),slope(edge,run,-.17),slope(k*w,d,-.17),slope(k*w,0,-.17)]);
      panel(cap,k*(w-.18),k*(w+.028),0,h,s*(d+.03));
      side(cap,k*(w+.028),s*(d-.17),s*(d+.03),0,h);
    }
    panel(steel,-w-.19,w+.19,eave-.18,eave,run*s);
    trim.face(0x2d3638,[slope(-w-.19,run),slope(w+.19,run),
      slope(w+.19,run+.13,.01),slope(-w-.19,run+.13,.01)]);
    panel(0x899393,-w-.19,w+.19,eave-.15,eave+.01,s*(run+.13));
    const pipe=s*(w-.36),out=s*(d+.11),top=eave-.27;
    panel(steel,pipe-.065,pipe+.065,0,top,out);
    side(steel,pipe+s*.065,out,out-.11*s,0,top);
    trim.face(steel,[P(pipe-.065,top,out),P(pipe+.065,top,out),
      P(pipe+.065,eave-.12,s*(run+.08)),P(pipe-.065,eave-.12,s*(run+.08))]);
    for(const level of [.47,top-.33])panel(cap,pipe-.1,pipe+.1,level,level+.08,out+.02*s);
    // Glazed bays, uninterrupted tiled/metal pitches, a photovoltaic
    // array, or a continuous strip of high-level daylight panels.
    if(design===2&&s>0){
      sheet(steel,-w*.82,w*.82,d*.17,d*.81,.042);
      const span=w*.4;
      // Two rows on common rails. Vary the glass between replacement
      // modules, without changing the seeded parcel or adding materials.
      for(let i=-2;i<2;i++)for(let row=0;row<2;row++){
        const a=d*(.19+row*.3),newer=(farmId>>>4&7)===2*(i+2)+row;
        sheet(newer?0x283f55:0x1f3446,i*span+.043,(i+1)*span-.043,
          a+.036,a+.3*d-.036,.082,-5);
      }
      for(const t of [.18,.49,.8])sheet(0x9aa4a6,-w*.84,w*.84,d*t-.024,d*t+.024,.068);
    }else if(design===1){
      // One replacement run and a darker lap against the original roof.
      const u=w*((farmId>>>4&3)-1.5)*.35,sheetWidth=style===2?.72:1.04;
      if((farmId&64?1:-1)===s){
        sheet(style===2?0xb35d43:0x647376,u,u+sheetWidth,.1,run-.02,.023,style===2?-8:-7);
        sheet(0x423e39,u-.055,u,.1,run-.02,.026);
      }
    }else{
      const strip=design===3,l=(strip?.78:.57)*w,low=d*(strip?.26:.21),high=d*(strip?.49:.69);
      for(const k of [-1,1]){
        const a=k*(strip?.035:.085)*w,t=k*l;
        sheet(steel,a,t,low,high,.045);
        for(let i=0;i<3;i++){
          const step=(t-a)/3;
          sheet(i===1?0x799096:0x829aa1,a+i*step+k*.045,a+(i+1)*step-k*.045,low+.07,high-.07,.084,-4);
        }
        trim.face(cap,[slope(a,high,.045),slope(t,high,.045),slope(t,high+.08),slope(a,high+.08)]);
      }
    }
    if(timber){
      // Spaced snow guards sit downslope of the glazing.
      for(let i=-2;i<=2;i++){
        const u=i*w*.37;
        trim.face(steel,[slope(u-.57,d*.86),slope(u+.57,d*.86),
          slope(u+.57,d*.86,.16),slope(u-.57,d*.86,.16)]);
      }
    }
    const a=s*(w+.025);
    side(steel,a,-d+.17,d-.17,.06,.44);
    side(cap,a,-d*.78,d*.78,h-1.21,h-.41);
    for(let i=-2;i<=2;i++){
      side(glass,a+s*.03,(i-.44)*d*.298,(i+.44)*d*.298,h-1.14,h-.51,-4);
    }
    trim.face(steel,[P(a,h-1.18,-d*.79),P(a,h-1.18,d*.79),
      P(a+s*.18,h-1.25,d*.79),P(a+s*.18,h-1.25,-d*.79)]);
    // The louvre scales with pitch, including shallow coastal gables.
    side(cap,a,-d*.28,d*.28,h+.04,h+rise*.59);
    side(0x303c3e,a+s*.045,-d*.25,d*.25,h+.09,h+rise*.53);
    for(let j=0;j<3;j++){
      const top=h+.09+(rise*.53-.09)*(j+1)/3;
      trim.face(steel,[P(a+s*.045,top,-d*.25),P(a+s*.045,top,d*.25),
        P(a+s*.115,top-.042,d*.25),P(a+s*.115,top-.042,-d*.25)]);
    }
    side(cap,a,-d+.17,d-.17,h-.19,h-.03);
    if(timber)for(let v=-d+.49;v<d-.28;v+=.64)
      side(0x4a362a,a,v,v+.055,.44,h-1.21);
    if(timber)for(const t of [-1,1]){
      const join=(v,level)=>P(a+s*.045,level,t*d*v);
      trim.face(cap,[join(.81,h),join(.9,h),join(.4,h+rise*.53),join(.31,h+rise*.53)]);
    }
  }
  // A separate workroom entrance faces the fields. Mirror the service
  // bay independently of the door finish, using the original farm index.
  const rear=farmId%3===1?-1:1;
  const back=(c,l,r,lo,hi,out,kind)=>panel(c,rear*l,rear*r,lo,hi,-d-out,kind);
  back(steel,-w,w,0,.34,.02);
  back(cap,w-2.34,w-.97,0,2.43,.05);
  back(leaf,w-2.23,w-1.08,.07,2.32,.09);
  back(glass,w-2.12,w-1.19,1.23,2.19,.12,-4);
  back(cap,w-1.42,w-1.17,.96,1.04,.14);
  back(cap,-w+.85,w-2.93,h-1.87,h-.69,.045);
  const cells=Math.round(w/1.4),span=(2*w-3.98)/cells;
  for(let i=0;i<cells;i++){
    const start=-w+.95+span*i;
    back(glass,start,start+span-.08,h-1.77,h-.78,.081,-4);
  }
  back(steel,-w+.85,w-2.93,h-1.41,h-1.32,.11);
  back(steel,w-2.72,w-2.65,.22,h-.1,.085);
  back(cap,w-2.91,w-2.46,1.08,1.71,.12);
  back(steel,w-2.84,w-2.53,1.42,1.61,.15,-1);
  const hood=(x,y,z)=>P(rear*(w-x),y,-d-z);
  trim.face(steel,[hood(2.43,2.56,0),hood(.88,2.56,0),hood(.88,2.44,.36),hood(2.43,2.44,.36)]);
  back(cap,w-2.43,w-.88,2.36,2.44,.36);
  // Braced timber doors at mountain farms, shutter slats on the coast.
  const v=d+.035,m=Math.min(w-.94,3.6),lintel=h-.49;
  panel(steel,-m-.17,m+.17,.07,lintel+.12,v);
  for(const s of [-1,1]){
    const a=s*.047,t=s*m;
    panel(leaf,a,t,.15,lintel,v+.034,timber?-2:-1);
    panel(cap,t,t+s*.15,.09,lintel,v+.074);
    panel(steel,a,t,.1,.27,v+.08);
    if(timber){
      for(const k of [0,1]){
        const start=k?a:t,end=k?t:a;
        const z=v+.079+k*.02;
        trim.face(cap,[P(start,.2,z),P(start,.38,z),P(end,lintel-.14,z),P(end,lintel-.32,z)]);
        const level=k?.45:lintel-.47;
        panel(steel,t-s*.91,t+s*.09,level,level+.13,v+.12);
        panel(steel,t-s*.05,t+s*.09,level-.09,level+.22,v+.15);
      }
    }else{
      panel(steel,a,t,lintel-1.03,lintel-.35,v+.065);
      for(let i=0;i<3;i++){
        const step=m/3;
        panel(glass,s*(i*step+.11),s*((i+1)*step-.08),lintel-.96,lintel-.42,v+.088,-4);
      }
      for(const y of [.47,.86])panel(0xe4b859,t+s*.035,t+s*.14,y,y+.19,v+.11);
    }
    panel(steel,s*.092,s*.33,.94,1.54,v+.125);
    panel(cap,s*.15,s*.22,1.03,1.43,v+.16);
  }
  trim.solid(P,0,lintel+.09,v+.09,2*m+.8,.14,.31,steel,0,steel,0,0,1);
  trim.solid(P,0,lintel+.23,v+.11,.97,.12,.21,0xffefcd);
}
