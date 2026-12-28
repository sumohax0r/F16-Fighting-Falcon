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
  const wall=cladding[style][lot.design],roof=roofs[style][lot.design];
  const steel=0x4e5557,cap=style===1?0xb7aca0:0xefe4d0,glass=0x314855;
  const P=(u,y,v)=>[x+u*dx-v*dz,bottom+y,z+u*dz+v*dx];
  const panel=(c,a,t,y,Y,v)=>trim.face(c,[P(a,y,v),P(t,y,v),P(t,Y,v),P(a,Y,v)]);
  const side=(c,u,a,t,y,Y)=>trim.face(c,[P(u,y,a),P(u,y,t),P(u,Y,t),P(u,Y,a)]);
  model.solid(P,0,-.12,0,2*w,h+.12,2*d,wall);
  for(const s of [-1,1]){
    model.face(wall,[P(s*w,h,-d),P(s*w,h,d),P(s*w,h+rise,0)]);
    const y=v=>h+rise*(1-v/d);
    const run=d+.24;
    const sheet=(c,l,r,a,t,offset)=>model.face(c,[
      P(l,y(a)+offset,a*s),P(r,y(a)+offset,a*s),
      P(r,y(t)+offset,t*s),P(l,y(t)+offset,t*s)]);
    sheet(roof,-w-.19,w+.19,0,run,0);
    sheet(cap,-w-.23,w+.23,0,.12,.044);
    panel(steel,-w-.24,w+.24,y(run)-.18,y(run),run*s);
    for(let u=-w+.37;u<w;u+=.87)sheet(steel,u,u+.042,.12,run,.019);
    if(lot.design!==1){
      // Raised skylights with individual standing seams.
      for(const a of [-.55,.06]){
        sheet(steel,w*a,w*(a+.47),d*.21,d*.69,.05);
        sheet(0x829aa1,w*a+.09,w*(a+.47)-.09,d*.21+.09,d*.69-.09,.084);
        sheet(cap,w*(a+.23),w*(a+.23)+.055,d*.21,d*.69,.095);
      }
    }
    const a=s*(w+.025);
    side(steel,a,-d,d,.06,.44);
    side(cap,a,-d*.78,d*.78,h-1.21,h-.41);
    for(let i=-2;i<=2;i++){
      side(glass,a+s*.02,(i-.44)*d*.298,(i+.44)*d*.298,h-1.14,h-.51);
    }
    for(const t of [-1,1])
      trim.solid(P,s*(w-.07),0,t*(d-.04),.18,h,.19,cap);
  }
  // Braced timber doors at mountain farms, shutter slats on the coast.
  const v=d+.035,m=Math.min(w-.94,3.6),lintel=h-.49;
  panel(steel,-m-.17,m+.17,.07,lintel+.12,v);
  for(const s of [-1,1]){
    const a=s*.047,t=s*m,color=style===1?0x5c382c:lot.design===3?0x66584c:0x718280;
    panel(color,a,t,.15,lintel,v+.034);
    if(style===1){
      for(const k of [0,1]){
        const start=k?a:t,end=k?t:a;
        trim.face(cap,[P(start,.2,v+.09),P(start,.38,v+.09),P(end,lintel-.14,v+.09),P(end,lintel-.32,v+.09)]);
      }
    }else{
      for(let y=.31;y<lintel;y+=.36)panel(steel,a,t,y,y+.039,v+.062);
      panel(glass,a,s*(m-.12),lintel-.8,lintel-.37,v+.075);
    }
    panel(cap,s*.15,s*.22,1.1,1.51,v+.11);
  }
  trim.solid(P,0,lintel+.09,v+.09,2*m+.8,.14,.31,steel);
  trim.solid(P,0,lintel+.23,v+.11,.97,.12,.21,0xffefcd);
}
