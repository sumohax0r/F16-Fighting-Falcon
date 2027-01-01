// Private spaces on the quiet side of the street. Keep the yard in its
// owner's index range so no fence, awning or screen survives the house.
import {cities,cityPlan} from './skyline-plan.js';
const cream=0xe4ddc9,zinc=0x727478,wood=0x966947;
const shade=[0xb04938,0xf1e3bd,0x316877,0xdca74e];
const fence=[0xd9d1b9,0x685048,0xc7b68e];
const paving=[0xa29d8f,0x817977,0xd28b60];
const paths=[0xb4ab98,0x9e9485,0xd8b18a];
const flowers=[0xe2b456,0xb95339,0x965977,0xf0dfca];
const foliage=[0x648046,0x477550,0x7c9148];
const decks=[[0xa29d8f,0x96928a,0xa79b89],[0x817977,0x967257,0x746966],[0xd28b60,0xbe6b48,0xe3ae79]];
const sides=[-1,1];

// At a bend the long vegetable rows can run into an adjacent garden.
// Project its fence and walk into the farm's frame before planting.
function bedClear(style,lot,side,near,far){
  const {lots,trees}=cityPlan(cities[style]);
  const {x,z,dx,dz}=lot;
  function blocked(u,v,w,d){
    const across=side*((u-x)*dx+(v-z)*dz),along=(v-z)*dx-(u-x)*dz;
    return across+w>3.62&&across-w<lot.w*.5-.35&&along+d>near&&along-d<far;
  }
  for(const other of lots){
    if(other===lot||Math.abs(other.x-x)>80||Math.abs(other.z-z)>80)continue;
    const a=Math.abs(dx*(other.dx??1)+dz*(other.dz??0));
    const b=Math.abs(dx*(other.dz??0)-dz*(other.dx??1));
    const w=other.w*.5+2,d=other.d*.5+3.5;
    if(blocked(other.x,other.z,a*w+b*d,a*d+b*w))return false;
  }
  // Reject distant trunks before projecting them onto each rotated bed.
  const reach=far+lot.w*.5+1;
  for(const tree of trees)if(Math.abs(tree[0]-x)<reach&&Math.abs(tree[2]-z)<reach&&
    blocked(tree[0],tree[2],.58,.58))return false;
  return true;
}
export function courtyard(layer,b,lot,style){
  if(!lot.entry||lot.h>18)return;
  const {x,z,w,d,bottom,dx,dz}=b;
  const id=Math.imul(Math.floor(x*10),3191)^Math.imul(Math.floor(z*10),67577);
  const k=(Math.imul(id,1664525)+1013904223)>>>0;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const face=(paint,...p)=>layer.face(paint,p);
  const slab=(paint,x0,z0,x1,z1,h)=>face(paint,P(x0,h,z0),P(x1,h,z0),P(x1,h,z1),P(x0,h,z1));
  const pan=(paint,x0,y0,x1,y1,v,code=0)=>
    layer.face(paint,[P(x0,y0,v),P(x1,y0,v),P(x1,y1,v),P(x0,y1,v)],code);
  // Share each corner with its return. Omit only the face buried in
  // the house. These thin fittings do not enclose a collision volume.
  const ledge=(u,y,depth,width,height,paint,top=paint)=>
    layer.solid(P,u,y,-d-depth*.5,width,height,depth,paint,0,top,0,0,4);
  const a=-d-.04,v=a-2.37;
  const h=2.54+((k>>5)&3)*.08;
  const door=(k&1?1:-1)*w*.38;
  const f=fence[style],sill=style===1?wood:cream,stone=paving[style];
  // Keep the headland clear on the side where a truck turns in. These
  // short beds only draw in the near batch, with earth rows underneath.
  const bedSide=-(lot.shedSide??1),bedStart=d+4,bedEnd=Math.min(d+20,lot.turn?lot.turn+4:d+12);
  if(lot.district==='rural'&&bedClear(style,lot,bedSide,bedStart,bedEnd)){
    const side=bedSide,near=bedStart,far=bedEnd;
    const greens=[0x586234,0x849543,0x52642f,0x7d893b];
    const u=side*(w-.35),l=side*3.62;
    layer.solid(P,(u+l)*.5,.09,(near+far)*.5,Math.abs(u-l),.25,far-near,wood,0,wood,0,0,16);
    slab(0x776143,l,near,u,far,.29);
    const beds=Math.max(2,Math.floor((w-4)/1.24));
    for(let i=0;i<beds;i++){
      const a=l+(u-l)*(i+.5)/beds;
      const colour=greens[(i+lot.design)%4],t=.5+.1*((k>>i)&3);
      // A glazed cold frame replaces a vegetable row on sheltered plots.
      // The ridge runs along the bed, with timber ribs at the pane joins.
      if(i===0&&(k&16)){
        const end=near+(far-near)*.55;
        for(const s of sides){
          const edge=a+s*.52;
          layer.face(0x688482,[P(edge,.34,near),P(edge,.34,end),P(a,.94,end),P(a,.94,near)],-4);
          for(let j=1;j<4;j++){
            const z=near+(end-near)*j/4;
            face(cream,P(edge,.37,z),P(edge,.37,z+.08),P(a,.97,z+.08),P(a,.97,z));
          }
        }
        for(const z of [near,end])face(wood,P(a-.52,.34,z),P(a+.52,.34,z),P(a,.94,z));
        slab(cream,a-.055,near,a+.055,end,.97);
        for(const s of sides)face(colour,P(a+s*.48,.29,end),P(a+s*.48,.29,far-.19),
          P(a,t,far-.56),P(a,t,end));
        continue;
      }
      for(const s of sides){
        const edge=a+s*.48;
        face(colour,P(edge,.29,near+.19),P(edge,.29,far-.19),P(a,t,far-.56),P(a,t,near+.56));
      }
    }
  }
  // Clear the projecting foundation on all three house types. The
  // meeting stile shows through between the two individually glazed doors.
  const jamb=a-.13,edge=v+.63;
  ledge(door,.04,-d-edge,3.6,.17,0x716d60,decks[style][(k>>>9)%3]);
  ledge(door,.21,-d-jamb,2.42,2.34,sill);
  for(const s of sides){
    pan(0x45646f,door+s*.045,.31,door+s*1.08,2.41,jamb-.04,-4);
  }
  if(k&512)pan(sill,door-1.09,1.87,door+1.09,1.95,jamb-.07);
  pan(0xc7a766,door-.18,1.05,door-.11,1.42,jamb-.07);
  slab(cream,door-1.28,jamb,door+1.28,jamb-.23,.27);
  if(k%5!==0){
    // Standing-seam lean-tos by the port, open timber pergolas on some
    // valley houses and scalloped canvas with a stitched edge in Solana.
    const apron=style===2?shade[(k>>3)&3]:style===1?wood:k&64?0x54706d:zinc;
    const pergola=style===1&&(k&8),n=style===2?(k&16?7:5):pergola?6:1;
    for(let i=0;i<n;i++){
      const u=door-1.97+i*3.94/n,t=u+3.94/n;
      const left=u+(pergola?.11:0),right=t-(pergola?.11:0);
      const c=style===2&&i%2?cream:pergola&&i%2?0xb6875b:apron;
      layer.face(c,[P(left,h,edge),P(right,h,edge),P(right,h+.38,-d),P(left,h+.38,-d)],style===0?-7:0);
      if(style===2)face(c,P(u,h,edge),P(t,h,edge),
        P(t,h-(i%2?.13:.22),edge),P(u,h-(i%2?.22:.13),edge));
    }
    if(style!==2)pan(apron,door-1.97,h-.18,door+1.97,h,edge);
    if(style===0)pan(cream,door-1.97,h-.16,door+1.97,h-.095,edge-.035);
    for(const s of sides){
      const u=door+s*1.68;
      pan(sill,u-.064,.21,u+.064,h-.02,edge+.045);
      face(wood,P(u,.21,edge),P(u,.21,edge+.13),P(u,h,edge+.13),P(u,h,edge));
      if(style===1)face(wood,P(u,h-.8,edge+.045),P(u,h-.58,edge+.045),
        P(u-s*.43,h-.18,edge),P(u-s*.65,h-.18,edge));
      if(style===0)face(zinc,P(door+s*1.97,h,edge),P(door+s*1.97,h,-d),P(door+s*1.97,h+.38,-d));
    }
  }
  if(k%3===1){
    // A slatted intake and a brass service strip on a folded steel case.
    // Use the existing filtered louvre finish instead of individual fins.
    const u=door<0?w-1.38:-w+1.38;
    ledge(u,.14,.62,.98,1.14,0x727d7c,0xaab1ac);
    pan(0x353f42,u-.4,.26,u+.23,1.15,a-.61,-1);
    pan(0xc19753,u+.29,.91,u+.42,1.15,a-.61);
  }
  // Low boxes occupy the blank wall beside the stoop. Only the front,
  // end returns and leaves are exposed between the wall and the soil.
  if(k%3===0){
    const u=-door*1.37,r=Math.min(1.76,w*.22);
    const paint=style===2?0xb46546:wood;
    ledge(u,.055,.76,r*2,.505,paint,0x384b2c);
    for(const s of sides){
      const c=u+r*s*.5,t=.74+.04*((k>>>(s<0?12:14))&3);
      face(foliage[style],P(c-r*.45,.56,a-.65),P(c+r*.45,.56,a-.65),P(c+r*.35,t,a-.36),P(c-r*.35,t,a-.36));
      const flower=flowers[((k>>>7)+(s>0?k&1:0))&3];
      face(flower,P(c-r*.33,t,a-.36),P(c+r*.32,t,a-.36),
        P(c+r*.25,t+.05,a-.14),P(c-r*.28,t+.05,a-.14));
    }
  }
  // Run a stone walk out the side of the patio, between the planters
  // and canopy posts. The same three mitred strips work in open yards
  // and fenced ones. End at the near edge of the drive, clear of cars.
  const side=door<0?1:-1,gate=a-1.22;
  const path=paths[style],radius=.43,sidewalk=w+1.45;
  const start=door+side*1.8,drive=side*(lot.h>14?3.8:2.3);
  const front=d+(style===0?2.94:2.5);
  const turn=(v,s,r)=>P(side*(sidewalk+r),.143,v+s*r);
  const inner=turn(gate,-1,-radius),outer=turn(gate,-1,radius);
  const near=turn(front,1,-radius),far=turn(front,1,radius);
  face(path,P(start,.143,gate+radius),inner,outer,P(start,.143,gate-radius));
  face(path,inner,near,far,outer);
  face(path,near,P(drive,.143,front-radius),P(drive,.143,front+radius),far);
  // Keep the opening in the short return so the whole walk stays inside
  // the garden. The back fence no longer opens into the next lot.
  if(k%7<5){
    const height=.72+.16*((k>>16)&3);
    const color=k%3?f:0x455331,boards=k%3?-1:0;
    const u=side*(w+.8);
    pan(color,-w-.8,.04,w+.8,height,v,boards);
    slab(k%3?sill:0x697843,-w-.8,v+.07,w+.8,v-.07,height);
    function run(x,l,r){
      layer.face(color,[P(x,.05,l),P(x,.05,r),P(x,height,r),P(x,height,l)],boards);
      slab(sill,x-.07,l,x+.07,r,height);
    }
    run(-u,v,a+2);
    run(u,v,gate-.65);
    run(u,gate+.65,a+2);
    if(boards&&(k&256))for(const s of sides){
      const post=gate+s*.73,x=u+side*.09;
      face(sill,P(x,.04,post-.105),P(x,.04,post+.105),P(x,height+.16,post+.105),P(x,height+.16,post-.105));
      slab(stone,u-.14,post-.14,u+.14,post+.14,height+.16);
    }
  }
}
