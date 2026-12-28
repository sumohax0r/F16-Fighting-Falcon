// Private spaces on the quiet side of the street. Keep the yard in its
// owner's index range so no fence, awning or screen survives the house.
const cream=0xe4ddc9,zinc=0x727478,wood=0x966947;
const shade=[0xb04938,0xf1e3bd,0x316877,0xdca74e];
const fence=[0xd9d1b9,0x685048,0xc7b68e];
export function courtyard(layer,b,lot,style){
  if(!lot.entry||lot.h>18)return;
  const {x,z,w,d,bottom,dx,dz}=b;
  const id=Math.imul(Math.floor(x*10),3191)^Math.imul(Math.floor(z*10),67577);
  const k=(Math.imul(id,1664525)+1013904223)>>>0;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const face=(paint,...p)=>layer.face(paint,p);
  const slab=(paint,x0,z0,x1,z1,h)=>face(paint,P(x0,h,z0),P(x1,h,z0),P(x1,h,z1),P(x0,h,z1));
  const pan=(paint,x0,y0,x1,y1,v)=>face(paint,P(x0,y0,v),P(x1,y0,v),P(x1,y1,v),P(x0,y1,v));
  const a=-d-.04,v=a-2.37;
  const h=2.54+((k>>5)&3)*.08;
  const door=(k&1?1:-1)*w*.38;
  const f=fence[style],sill=style===1?wood:cream;
  // Keep the headland clear on the side where a truck turns in. These
  // short beds only draw in the near batch, with earth rows underneath.
  if(lot.district==='rural'){
    const side=-(lot.shedSide??1),near=d+4;
    const far=Math.min(d+20,lot.turn?lot.turn+4:d+12);
    const greens=[0x586234,0x849543,0x52642f,0x7d893b];
    const u=side*(w-.35),l=side*3.62;
    for(const t of [u,l])face(wood,P(t,.09,near),P(t,.09,far),P(t,.34,far),P(t,.34,near));
    for(const t of [near,far])pan(wood,l,.09,u,.34,t);
    slab(0x776143,l,near,u,far,.29);
    const beds=Math.max(2,Math.floor((w-4)/1.24));
    for(let i=0;i<beds;i++){
      const a=l+(u-l)*(i+.5)/beds;
      const colour=greens[(i+lot.design)%4],t=.5+.1*((k>>i)&3);
      for(const s of [-1,1]){
        const edge=a+s*.48;
        face(colour,P(edge,.29,near+.19),P(edge,.29,far-.19),P(a,t,far-.56),P(a,t,near+.56));
      }
    }
  }
  // A step, two inset patio doors and the deep return of the sill.
  slab(0x74685e,door-1.8,a,door+1.8,v+.63,.21);
  pan(sill,door-1.21,.17,door+1.21,2.55,a);
  pan(0x2c3d43,door-1.08,.23,door+1.08,2.41,a-.045);
  pan(zinc,door-.04,.23,door+.04,2.41,a-.06);
  pan(0x716d60,door-1.8,.08,door+1.8,.21,v+.63);
  if(k%5!==0){
    // Timber valley balconies, Mediterranean canvas or a harbour lean-to.
    const apron=style===2?shade[(k>>3)&3]:style===1?wood:zinc;
    const n=style===2?5:1;
    for(let i=0;i<n;i++){
      const u=door-1.97+i*3.94/n,t=u+3.94/n;
      face(i%2?cream:apron,P(u,h+.38,a),P(t,h+.38,a),P(t,h,v+.5),P(u,h,v+.5));
      pan(i%2?cream:apron,u,h-.15,t,h,v+.5);
    }
    for(const s of [-1,1]){
      const u=door+s*1.68;
      pan(sill,u-.064,.2,u+.064,h,v+.65);
      face(wood,P(u,.2,v+.61),P(u,.2,v+.74),P(u,h,v+.74),P(u,h,v+.61));
    }
  }
  if(k%3===1){
    // A louvered condenser and its metal cover sit against the rear wall.
    const u=door<0?w-1.38:-w+1.38;
    pan(0x5e6567,u-.49,.14,u+.49,1.28,a-.58);
    slab(0xa1a6a0,u-.49,a,u+.49,a-.58,1.28);
    for(const end of [u-.49,u+.49])face(0x393e3c,P(end,.14,a),P(end,.14,a-.58),P(end,1.28,a-.58),P(end,1.28,a));
    for(let i=0;i<4;i++)pan(0x272e30,u-.41,.53+i*.13,u+.41,.586+i*.13,a-.6);
  }
  // Fence ends stop short of the neighbouring boundary, even at the
  // tightest bend. A narrow opening leads to the communal green.
  if(k%7<5){
    const height=.72+.16*((k>>16)&3),gate=door<0?w-1.4:-w+1.4;
    const color=k%3?f:0x455331;
    for(const [l,r] of [[-w-.8,gate-.65],[gate+.65,w+.8]]){
      pan(color,l,.04,r,height,v);
      slab(k%3?sill:0x697843,l,v+.07,r,v-.07,height);
    }
    for(const s of [-1,1]){
      const u=s*(w+.8);
      face(color,P(u,.05,v),P(u,.05,a+2),P(u,height,a+2),P(u,height,v));
      slab(sill,u-.07,v,u+.07,a+2,height);
    }
  }
}
