// Local +v faces the street. Leave the glass address on the main shell
// so the window damage and reflections follow rotated lots too.
import {finishes,roofBank,roofDeck,shopSign} from './frontage-materials.js';
// Terracotta from different kilns. Lime, ochre and soft mineral blues
// keep the pale waterfront distinct from the warmer inland houses.
const limewash=[
  [0xfaf5eb,0xffedcc,0xf4ebdd,0xfffdf6,0xe6dfca,0xfaf0d9],
  [0xf4d2bd,0xe6be94,0xd3a480,0xeecc9e,0xf6dfb3,0xf7eada],
  [0xe1ebe0,0xc2d5d3,0xe4e3df,0xf0ecdc,0xc9d9df,0xf5f4e9]
];
const clay=[
  [0xb85b3a,0xcd7046,0xad5134,0xcd8259,0x98513d],
  [0xe19b70,0xc6895d,0xd89165,0xc09675,0xb97656],
  [0x8c493b,0xaa5340,0x92483a,0x9f5e4c,0x854a3c]
];
const pavers=[0xe6d5bf,0xbfa88e,0xd4b596,0xeee0ca,0xd1cbc0,0xb3b1a3];
const canvas=[0x167d82,0x21618a,0xd55f44,0xe59e39,0x34836d];
const decks=['pool','garden','terrace','garden','terrace'];
const white=0xfffaec,stone=0xdac8b3,teak=0x845133;
// Four cuts per bay, from shallow segmental arches to pointed ones.
// Shoulder position as a fraction of the span, then the two heights in metres.
const arches=[[.24,2.31,2.76],[.15,2.10,2.68],[.30,2.31,2.64]];

export function solanaFrontage(layer,b,lot,city){
  const {x,z,w,d,bottom,dx,dz,glassId}=b;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const h=lot.h,code=glassId*4+lot.design+1;
  const key=(Math.imul(Math.round(x-city.x),73856093)^Math.imul(Math.round(z-city.z),19349663))>>>0;
  const {wall,cover}=finishes(b,city);
  const paint=limewash[wall][key%6],tile=clay[cover][(key>>>5)%5],accent=canvas[(key>>>10)%5];
  const terrace=pavers[(key>>>20)%6];
  const villa=h<13&&w<12, pitched=villa&&lot.design!==3;
  const sign=key&1?1:-1;
  // Keep projecting trim on the lot's damage record. Model exposed
  // ledges separately so an open arcade stays open between the posts.
  const strike=(u,y,v,width,height,depth)=>{
    const [cx,cy,cz]=P(u,y,v);
    (b.crown??=[]).push({x:cx,z:cz,w:width/2,d:depth/2,dx,dz,bottom:cy,eaves:cy+height,rise:0});
  };
  const block=(u,y,v,width,height,depth,color,top=color,wall=0)=>{
    layer.solid(P,u,y,v,width,height,depth,color,wall,top);
    if(y>=h)strike(u,y,v,width,height,depth);
  };
  const panel=(color,u1,u2,y1,y2,v1,v2=v1)=>
    layer.face(color,[P(u1,y1,v1),P(u2,y1,v1),P(u2,y2,v2),P(u1,y2,v2)]);
  const sidePanel=(color,u,y1,y2,v1,v2,surface=0)=>
    layer.face(color,[P(u,y1,v1),P(u,y1,v2),P(u,y2,v2),P(u,y2,v1)],surface);
  const light=(u,r,y1,y2,v)=>
    layer.face(0x577c80,[P(u-r,y1,v),P(u+r,y1,v),P(u+r,y2,v),P(u-r,y2,v)],-4);
  const shellHeight=villa?h:h-.43;
  block(0,-.18,0,2*w,shellHeight+.18,2*d,paint,terrace,code);
  if(!villa)block(0,0,0,2*w+.25,.37,2*d+.25,stone);
  if(pitched){
    // The two tile fields meet on the physical gable ridge. Negative
    // surface code gives the tiles fine, distance-filtered courses.
    const pitch=b.rise=Math.min(d*.49,3.5);
    roofBank(layer,P,b,key,-1,h+pitch,pitch/(d+.45));
    for(const s of [-1,1]){
      const u=w+.42,v=s*(d+.45);
      layer.face(paint,[P(s*w,h,-d),P(s*w,h,d),P(s*w,h+pitch,0)]);
      // Glazed ceramic surrounds on the gable vents, clear of the eaves.
      const vent=(radius,out,color,surface)=>{
        const a=s*(w+out),y=h+pitch*.42;
        layer.face(color,[P(a,y,-radius),P(a,y-radius,0),P(a,y,radius),P(a,y+radius,0)],surface);
      };
      vent(.82,.035,key&64?tile:accent,0);
      vent(.57,.065,0x594034,-1);
      layer.face(tile,[P(-u,h,v),P(u,h,v),P(u,h+pitch,0),P(-u,h+pitch,0)],-8);
      panel(0x87432d,-u,u,h-.2,h,v);
      panel(white,-w,w,h-.44,h-.2,s*(d+.03));
      // Timber soffit under the tile overhang and a turned metal drip edge.
      panel(0x996c4c,-u,u,h-.2,h-.2,s*d,v);
      panel(0x644437,-u,u,h-.19,h-.10,v+s*.025);
      for(const t of [-1,1]){
        const a=t*u;
        layer.face(tile,[P(a,h-.2,v),P(a,h,v),P(a,h+pitch,0),P(a,h+pitch-.2,0)]);
      }
    }
    block(0,h+pitch-.08,0,w*2+.87,.19,.32,tile);
    if(key%3!==1){
      block(w*.53,h,-d*.47,.77,pitch+.24,.82,paint);
      block(w*.53,h+pitch+.24,-d*.47,.92,.23,.99,tile);
      const a=w*.53,v=-d*.47;
      panel(0x402e29,a-.29,a+.29,h+pitch+.49,h+pitch+.49,v-.31,v+.31);
      for(const s of [-1,1])panel(0x996b50,a-.39,a+.39,h+pitch-.06,h+pitch+.04,v+s*.42);
    }
  }else{
    // Roof garden with a low perimeter wall and a stair pavilion.
    const lip=villa ? .24 : .36;
    for(const s of [-1,1]){
      block(0,h,s*(d-lip/2),2*w,.84,lip,paint,white);
      block(s*(w-lip/2),h,0,lip,.84,2*d-2*lip,paint,white);
    }
    const u=-sign*w*.49,v=-d*.51,span=villa ? .62 : .78;
    block(u,h,v,w*span,2.85,d*.55,paint,stone);
    const cap=(key>>>9)%4;
    block(u,h+2.85,v,w*span+.53,.26,d*.55+.49,white,cap===0?tile:cap===1?terrace:white);
    panel(teak,u-.55,u+.55,h,h+2.36,v+d*.275+.03);
    const entry=v+d*.275;
    light(u,.39,h+.99,h+2.2,entry+.055);
    panel(0xd4ae65,u+.32,u+.4,h+.76,h+.95,entry+.075);
    panel(stone,u-.64,u+.64,h+.035,h+.035,entry,entry+.42);
    for(const s of [-1,1])
      sidePanel(0x565352,u+s*(w*span*.5+.025),h+1.72,h+2.51,v-d*.17,v+d*.17,-1);
    if((key>>>13)%5<(villa?1:2)){
      // The same low deck can hold a plunge pool, a walkable timber
      // platform or a planted bed. Preserve the surveyed deck and poles.
      const a=sign*w*.39,r=w*.41;
      const use=decks[(key>>>22)%decks.length];
      roofDeck(layer,P,a,h,0,2*r+.57,1.34*d+.57,use,key);
      strike(a,h,0,2*r+.57,.24,1.34*d+.57);
      const radius=Math.min(w*.18,1.08),n=key&32?6:8;
      for(const t of [-1,1]){
        const c=-sign*w*(t>0?.64:.25),p=d*.36;
        block(c,h,p,.097,2.04,.097,teak);
        const edge=i=>P(c+radius*Math.cos(i*2*Math.PI/n),h+1.94,p+radius*Math.sin(i*2*Math.PI/n));
        for(let i=0;i<n;i++)layer.face(i%2?white:accent,[edge(i),edge(i+1),P(c,h+2.4,p)]);
        // The lounger has a folded backrest and two low timber feet.
        panel(white,c-.37,c+.37,h+.17,h+.17,p-1.62,p-.42);
        panel(white,c-.37,c+.37,h+.17,h+.61,p-.42,p-.09);
        for(const z of [p-1.52,p-.49])panel(teak,c-.33,c+.33,h,h+.17,z);
      }
    }else{
      const c=sign*w*.44;
      if(key%3===0){
        block(c,h,-d*.37,w*.46,1.24,d*.31,0x9b9992,stone,-1);
        panel(0x504f4e,c-.15*w,c+.15*w,h+1.27,h+1.27,-d*.47,-d*.27);
      }else{
        // Open rafters, canvas shades and photovoltaic canopies all use
        // the existing frame. Carry the supports at the canopy's LOD.
        const cover=(key>>>19)%4,model=layer.fittings??layer;
        const post=(x,y,z,width,height,depth)=>{
          model.solid(P,x,y,z,width,height,depth,teak,0,teak,0,0,cover>1?16:0);
          strike(x,y,z,width,height,depth);
        };
        for(const s of [-1,1])for(const t of [-1,1])
          post(c+s*w*.29,h,d*(.22+t*.33),.16,2.48,.16);
        for(const t of [-1,1])post(c,h+2.48,d*(.22+t*.33),w*.69,.19,.18);
        const count=cover>1?5:7,step=w*.69/count;
        for(let j=0;j<count;j++){
          const a=c-w*.345+step*j,b=a+step*(cover>1?1:.73);
          const color=cover===3?0x294355:cover===2&&j%2?accent:cover===1?teak:white;
          const y=h+(cover>1?2.67:2.72);
          model.face(color,[P(a,y,-d*.2),P(b,y,-d*.2),P(b,y,d*.64),P(a,y,d*.64)],cover===3?-5:0);
        }
      }
    }
  }
  if(villa){
    // Deep tiled loggia. Three bays of scalloped plaster over a recessed door.
    const r=w*(.55+.1*lot.design),front=d+1.75;
    panel(teak,-.96,.96,0,2.76,d+.15);
    panel(accent,-.69,.69,.09,2.51,d+.18);
    for(const s of [-1,1]){
      light(s*.32,.246,1.18,2.33,d+.205);
      panel(0xd6a85c,s*.11-.04,s*.11+.04,.83,1.09,d+.22);
      panel(teak,s*.32-.24,s*.32+.24,.37,.92,d+.2);
    }
    panel(white,-1.07,1.07,2.75,2.84,d+.21);
    block(0,.03,d+.94,2*r+.64,.18,1.81,stone);
    layer.face(pitched?tile:white,[P(-r-.42,3.15,front+.32),P(r+.42,3.15,front+.32),
      P(r+.42,3.61,d),P(-r-.42,3.61,d)],pitched?-8:0);
    panel(teak,-r-.42,r+.42,3.03,3.15,front+.32);
    panel(0xa16c45,-r-.42,r+.42,3.03,3.03,front+.16,front+.32);
    panel(teak,-.037,.037,.21,2.51,d+.21);
    panel(stone,-1.07,1.07,2.84,2.84,d,d+.21);
    panel(stone,-1.01,1.01,.235,.235,d+.15,d+.48);
    panel(stone,-1.01,1.01,.21,.235,d+.48);
    for(const s of [-1,1]){
      const a=s*(r+.42);
      layer.face(teak,[P(a,3.61,d),P(a,3.15,front+.32),P(a,3.03,front+.32),P(a,3.49,d)]);
      sidePanel(teak,s*.96,.21,2.76,d,d+.15);
      // Side bays alternate between timber shutters and jewel-toned
      // hopper lights. Leave the central opening clear of the piers.
      const x=s*r*.67,half=Math.min(.94,r*.21);
      panel(white,x-half-.12,x+half+.12,.85,2.46,d+.075);
      if(key&8)light(x,half,.97,2.35,d+.105);
      else layer.face(accent,[P(x-half,.97,d+.105),P(x+half,.97,d+.105),
        P(x+half,2.35,d+.105),P(x-half,2.35,d+.105)],-1);
      panel(teak,x-.052,x+.052,.95,2.37,d+.14);
      panel(tile,x-half-.18,x+half+.18,.81,.93,d+.16);
      panel(tile,x-half-.18,x+half+.18,.93,.93,d,d+.16);
    }
    strike(0,3.03,front+.14,2*r+.84,.19,.36);
    strike(0,.03,d+.94,2*r+.64,.18,1.81);
    const [run,foot,shoulder]=arches[(key>>>12)%arches.length];
    const arch=[foot,shoulder,2.92,shoulder,foot];
    const trim=key&32?tile:stone;
    for(let i=0;i<=3;i++){
      const a=r*(2*i/3-1);
      block(a,.21,front,.36,2.91,.4,white);
      strike(a,.21,front,.36,2.91,.4);
      panel(stone,a-.25,a+.25,.21,.55,front+.22);
      if(key&2)panel(accent,a-.18,a+.18,.55,.69,front+.22);
      layer.face(trim,[P(a-.18,foot-.07,front+.22),P(a+.18,foot-.07,front+.22),
        P(a+.29,foot+.11,front+.22),P(a-.29,foot+.11,front+.22)]);
      panel(white,a-.29,a+.29,foot+.11,foot+.11,front-.2,front+.22);
      if(i===3)break;
      const mid=a+r/3,span=2*r/3;
      const cuts=[a,a+span*run,mid,a+span*(1-run),a+span];
      layer.face(trim,[P(mid-.135,2.88,front+.19),P(mid+.135,2.88,front+.19),
        P(mid+.21,3.19,front+.19),P(mid-.21,3.19,front+.19)]);
      for(let j=0;j<4;j++){
        const left=cuts[j],right=cuts[j+1],low=arch[j],high=arch[j+1];
        const A=P(left,low,front+.16),B=P(right,high,front+.16);
        layer.face(white,[A,B,P(right,3.19,front+.16),P(left,3.19,front+.16)]);
        layer.face(trim,[A,B,P(right,high,front-.18),P(left,low,front-.18)]);
      }
    }
  }else{
    // Shops behind a striped canvas shade. The outer piers frame rows
    // of open balconies, with the back elevation facing the gardens.
    const r=w*(.69+.07*lot.design);
    if(h>4)shopSign(layer,P,sign*(r+.39),3.08,d,2,accent,key);
    layer.face(0x375357,[P(-r,.39,d+.04),P(r,.39,d+.04),P(r,3.48,d+.04),P(-r,3.48,d+.04)],-4);
    // Keep the door leaves human-sized even on long galleries. Each
    // storefront has a low stone plinth and a shaded fanlight above it.
    const opening=Math.min(1.34,r*.22);
    for(let i=0;i<9;i++){
      const a=r*(2*i/9-1),b=a+2*r/9,c=i%2?white:accent;
      panel(c,a,b,3.56,2.98,d,d+2.24);
      // Scalloped canvas between the stays. The lowest point still
      // meets the same swept edge as the straight canvas on other shops.
      const hem=key&64?2.71:2.84;
      panel(c,a,b,2.98,hem,d+2.24);
      if(hem>2.71)layer.face(c,[P(a,hem,d+2.24),P(b,hem,d+2.24),P((a+b)/2,2.71,d+2.24)]);
      if(i===1||i===7)panel(teak,a,a+.18,.39,3.43,d+.09);
    }
    panel(teak,-r,r,2.37,2.49,d+.09);
    panel(stone,-r,r,.38,.55,d+.1);
    panel(teak,-opening,opening,.04,2.4,d+.145);
    panel(white,-opening,opening,2.49,2.68,d+.145);
    panel(accent,-r,r,2.91,2.98,d+2.27);
    strike(0,2.71,d+2.2,2*r,.27,.08);
    for(const side of [-1,1]){
      block(side*r,0,d+.64,.56,h-.43,1.56,white);
      strike(side*r,0,d+.71,.56,h-.43,1.42);
      // Paired bronze pulls and folding diagonal shade stays.
      light(side*opening*.5,opening*.5-.075,.36,2.31,d+.18);
      panel(0xb28a50,side*.14-.05,side*.14+.05,.91,1.5,d+.21);
      panel(0xb28a50,side*opening*.5-opening*.41,side*opening*.5+opening*.41,.12,.27,d+.18);
      const x=side*r*.43;
      panel(teak,x-.064,x+.064,.39,3.43,d+.09);
      const a=side*(r-.37);
      layer.face(0x615549,[P(a,2.34,d),P(a,2.46,d),P(a,2.98,d+2.24),P(a,2.86,d+2.24)]);
    }
    for(let y=3.8;y<h-.1;y+=3.8){
      for(const s of [1,-1]){
        if(s<0&&lot.design%2===0)continue;
        const edge=s*(d+1.54);
        panel(stone,-r,r,y,y,s*d,edge);
        panel(white,-r,r,y-.29,y+.22,edge);
        panel(lot.design===1?accent:0x729b99,-r,r,y+.22,y+.95,edge);
        panel(white,-r,r,y+.95,y+1.06,edge);
        strike(0,y-.29,s*(d+.77),2*r,.29,1.54);
        strike(0,y+.22,edge,2*r,.84,.08);
        panel(0xb19c87,-r,r,y-.29,y-.29,s*d,edge);
        panel(white,-r,r,y+1.06,y+1.06,edge,edge-s*.15);
        // Some louvres fold out over the balcony on a triangular stay.
        // Keep them below the slab and inside the existing glass returns.
        const floor=Math.round(y/3.8);
        for(const t of [-1,1]){
          sidePanel(stone,t*r,y-.29,y,s*d,edge);
          sidePanel(0x729b99,t*r,y,y+.95,s*d,edge,-4);
          sidePanel(white,t*r,y+.95,y+1.06,s*d,edge);
          const a=t*r*.5;
          panel(white,a-.065,a+.065,y+.22,y+.95,edge+s*.03);
          const end=t*(r-.38),inside=end-t*(floor%2?1.34:2.04);
          if(((key>>>16)+floor+(t===sign?1:0))%3){
            const hinge=s*(d+.1),tip=s*(d+(floor%2?1.22:.94));
            layer.face(key&8?teak:accent,[P(end,y+1.43,tip),P(inside,y+1.43,tip),
              P(inside,y+3.02,hinge),P(end,y+3.02,hinge)],-1);
            layer.face(stone,[P(end,y+1.43,tip),P(end,y+1.43,hinge),P(end,y+3.02,hinge)]);
            panel(white,end,inside,y+1.31,y+1.43,tip);
            continue;
          }
          layer.face(teak,[P(end,y,s*(d+.18)),P(inside,y,s*(d+.18)),
            P(inside,y+2.87,s*(d+.18)),P(end,y+2.87,s*(d+.18))],-1);
          panel(white,inside-.065,inside+.065,y,y+2.87,s*(d+.21));
          panel(stone,end,inside,y+2.87,y+3.02,s*(d+.21));
          panel(stone,end,inside,y+3.02,y+3.02,s*d,s*(d+.21));
        }
      }
    }
    block(0,h-.43,0,2*w+1,.43,2*d+3.32,white,terrace);
  }
}
