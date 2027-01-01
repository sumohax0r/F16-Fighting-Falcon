// Local +Z faces the street. Keep the long ridge and pitch in sync with
// the roof used by the collision and damage queries.
import {finishes,roofBank,roofDeck,shopSign} from './frontage-materials.js';
// Slate and charcoal tile, oxidised metal, then fired tile in the older
// chalet districts. Flat roofs carry gravel or standing-seam zinc.
const pitchCover=[
  [0x344656,0x54606a,0x485551,0x353941,0x686a70,0x506477],
  [0x465e59,0x567469,0x647872,0x38494b,0x7b8e89,0x8e9799],
  [0x844c3a,0x915742,0x60413c,0x6a5148,0x764336,0x505251]
];
const render=[
  [0xd4d4ca,0xd2c7ae,0xeae4d3,0xb8b9ad,0xbbaa91,0xc1cad0],
  [0xafb9b4,0xadb6bd,0xdedbd0,0x909c99,0xb1b09f,0xd1cdc6],
  [0xe6d6c0,0xdfc195,0xb79677,0xcca685,0xe4d0ad,0xf0e4d0]
];
const sheet=[0x748082,0x626b70,0x918e84,0x474e57,0x9fa39f,0x6a736f];
const timber=[0x603e31,0x774936,0x543c33,0x8b5839];
const enamel=[0x95382a,0x365957,0x365273,0x753639];
const iron=0x30363d,stone=0x928b80,zinc=0xa9b3b4;
const sides=[-1,1];

export function summitFrontage(layer,b,lot,city){
  const {x,z,w,d,bottom,glassId,dx,dz}=b;
  const {h,design}=lot;
  const P=(u,y,v)=>[x+dx*u-dz*v,bottom+y,z+dz*u+dx*v];
  const box=(u,y,v,width,height,depth,color,wall=0,top=color)=>
    layer.solid(P,u,y,v,width,height,depth,color,wall,top);
  const face=(color,...points)=>layer.face(color,points);
  // Match the existing rooftop volumes used by projectile and blast queries.
  // The dormer ridge runs across the main ridge, so swap the local axes.
  const crown=b.crown=[];
  function capVolume(u,y,v,width,height,depth,rise=0){
    const [cx,base,cz]=P(u,y,v);
    crown.push({x:cx,z:cz,dx:rise?-dz:dx,dz:rise?dx:dz,
      w:(rise?depth:width)/2,d:(rise?width:depth)/2,bottom:base,eaves:base+height,rise});
  }
  const code=glassId*4+design+1,k=(glassId*137+design*47)%59;
  const home=h<13,pitched=home&&k%5!==0;
  const {key,wall,cover}=finishes(b,city);
  const roof=(pitched?pitchCover[cover]:sheet)[(key>>>9)%6];
  const wood=timber[design],paint=render[wall][(key>>>18)%6];
  const hand=k%2?1:-1;
  const lodge=home&&h>7&&design!==0;
  const split=lodge?3.8:h;
  box(0,-.18,0,2*w,split+.18,2*d,paint,code,roof);
  if(lodge)box(0,split,0,2*w,h-split,2*d,wood,code,roof);
  box(0,0,0,2*w+.26,.65,2*d+.26,stone);

  // Covered entry and a street-facing loggia. Narrow fascia boards keep
  // the stacked balconies readable from above without modelling rail pickets.
  const bay=home?w*(design===1?1.68:1.08):w*(design===2?1.54:.82);
  const u=design===1||design===2?0:hand*w*.37;
  const door=home?.81:2.3;
  box(u,0,d,door*2,2.83,.42,iron);
  // Recessed lights, meeting stile and transom under the canopy.
  function panel(color,a,b,low,high,v,type=0){
    layer.face(color,[P(a,low,v),P(b,low,v),P(b,high,v),P(a,high,v)],type);
  }
  panel(0x425664,u-door+.1,u+door-.1,.34,2.68,d+.24,-4);
  panel(zinc,u-.055,u+.055,.32,2.69,d+.27);
  panel(iron,u-door,u+door,2.07,2.2,d+.28);
  const accent=enamel[(key>>>16)%4];
  if(!home)shopSign(layer,P,hand*(w-.47),3.04,d,1,accent,key);
  const stain=(key&1)?0xdda85c:0xe4d3b0;
  for(const s of sides){
    panel(stain,u+s*.16-.04,u+s*.16+.04,.92,1.44,d+.3);
    if(!home){
      panel(iron,u+s*1.02-.058,u+s*1.02+.058,.34,2.67,d+.28);
      panel(wood,u+s*1.65-.56,u+s*1.65+.56,.34,.76,d+.27,-2);
    }
  }
  box(u,2.83,d+.79,bay,.29,2.12,wood,0,roof);
  for(const s of sides){
    const post=u+s*(bay/2-.34);
    box(post,0,d+1.48,.31,2.83,.31,wood);
    const A=(offset,y)=>P(post-s*offset,y,d+1.48);
    face(home?stain:accent,A(0,1.96),A(.87,2.83),A(.58,2.83),A(0,2.25));
    panel(iron,post-.155,post+.155,0,.44,d+1.65);
  }
  if(!pitched){
    // A shallow peaked pediment above the doors on the flat-roofed
    // blocks. The painted bargeboards pick up the projecting shop sign.
    const span=Math.min(bay*.44,3.6),v=d+1.82;
    face(home?wood:accent,P(u-span,3.12,v),P(u+span,3.12,v),P(u,3.58,v));
    for(const s of sides){
      const end=u+s*span;
      face(stain,P(end,3.12,v+.03),P(u,3.58,v+.03),
        P(u,3.46,v+.03),P(end-s*span*.26,3.12,v+.03));
    }
  }
  const rail=home||design===2?wood:stone;
  for(let y=3.8;y<h-.5;y+=3.8){
    const outer=d+1.53;
    face(iron,P(u-bay/2,y,d),P(u+bay/2,y,d),P(u+bay/2,y,outer),P(u-bay/2,y,outer));
    panel(rail,u-bay/2,u+bay/2,y-.18,y+.74,outer,rail===wood?-2:-1);
    if(y===3.8&&(key&8)){
      // Some joiners use a continuous sawtooth frieze instead of the
      // individual lozenges. Cut complete peaks even on the narrow bays.
      const n=Math.max(2,Math.round(bay/2.14));
      const peaks=rail===wood&&(key&32),count=peaks?n-n%2:n;
      for(let i=0;i<count;i++){
        const x=u+bay*((i+.5)/count-.5);
        if(peaks){
          const r=bay/(2*count),t=i%2?-.28:.28;
          face(stain,P(x-r,y+.2-t,outer+.035),P(x+r,y+.2+t,outer+.035),
            P(x+r,y+.35+t,outer+.035),P(x-r,y+.35-t,outer+.035));
        }else face(stain,P(x-.41,y+.27,outer+.035),P(x,y+.58,outer+.035),
          P(x+.41,y+.27,outer+.035),P(x,y-.04,outer+.035));
      }
    }
    face(zinc,P(u-bay/2,y+.74,outer-.12),P(u+bay/2,y+.74,outer-.12),
      P(u+bay/2,y+.74,outer+.06),P(u-bay/2,y+.74,outer+.06));
    for(const s of sides){
      const end=u+s*bay/2;
      face(rail,P(end,y-.18,d),P(end,y-.18,outer),P(end,y+.74,outer),P(end,y+.74,d));
    }
  }

  if(pitched){
    const rise=b.rise=Math.min(d*.56,4.6);
    const W=w+.69,D=d+.86,peak=h+rise,slope=rise/d;
    const rim=peak-D*slope,coverCode=design===2?-7:cover===2?-8:-9;
    roofBank(layer,P,b,key,hand,peak,slope);
    for(const s of sides){
      // The attic lights rake up to a shared king post. Stay inside the
      // end of the roof and draw only the exposed faces of the joinery.
      const gable=(v,f,out=.04)=>P(s*(w+out),h+rise*f,v);
      layer.face(wood,[gable(-d,0,0),gable(d,0,0),gable(0,1,0)],-1);
      const span=Math.min(d*.51,3.1);
      for(const t of sides){
        const a=t*.14,b=t*span;
        layer.face(lodge?0x527080:0x302d2c,[gable(a,.13),gable(b,.13),
          gable(b,.38),gable(a,.76)],lodge?-4:-1);
      }
      face(stain,gable(-.13,0,.105),gable(.13,0,.105),
        gable(.13,.95,.105),gable(-.13,.95,.105));
      face(stain,gable(-span-.22,.08,.08),gable(span+.22,.08,.08),
        gable(span+.22,.13,.08),gable(-span-.22,.13,.08));
      const drip=D-.14,heel=rim+.14*slope;
      layer.face(roof,[P(-W,heel,s*drip),P(W,heel,s*drip),P(W,peak,0),P(-W,peak,0)],coverCode);
      // Folded zinc gutter behind the drip edge.
      face(zinc,P(-W,heel,s*drip),P(W,heel,s*drip),P(W,rim,s*D),P(-W,rim,s*D));
      face(wood,P(-W,rim,s*D),P(W,rim,s*D),P(W,rim-.3,s*D),P(-W,rim-.3,s*D));
      for(const end of sides)face(wood,P(W*end,rim,s*D),P(W*end,peak,0),
        P(W*end,peak-.26,0),P(W*end,rim-.26,s*D));
      // Snow fences sit below the dormers on both slopes.
      const y=rim+slope*.51;
      face(zinc,P(-w,y,s*(D-.51)),P(w,y,s*(D-.51)),P(w,y+.22,s*(D-.51)),P(-w,y+.22,s*(D-.51)));
    }
    box(0,peak-.1,0,W*2,.18,.32,iron);
    const flue=-hand*w*.58;
    box(flue,h,-d*.36,1.04,rise+.41,1.12,k%3?stone:0x975340);
    box(flue,peak+.4,-d*.36,1.29,.24,1.35,iron);
    capVolume(flue,h,-d*.36,1.04,rise+.64,1.12);
    const flashing=(a,v)=>P(flue+a,peak+v*slope+.05,v);
    const back=-d*.36-.82,lip=-d*.36+.82;
    face(zinc,flashing(-.78,back),flashing(.78,back),flashing(.78,lip),flashing(-.78,lip));
    for(const s of sides){
      const a=flue+s*.28;
      box(a,peak+.64,-d*.36,.42,.39,.52,0x9b6044,0,0x171c22);
      capVolume(a,peak+.64,-d*.36,.42,.39,.52);
    }

    // The dormer cheek and ridge meet the main slope at different depths.
    // On the lodges a wider transverse gable projects over the balcony.
    const count=lodge||w<7?1:k%2+2;
    const half=lodge?Math.min(w*.42,3.6):1.28;
    const front=lodge?d+1.17:d*.77;
    const low=peak-front*slope,edge=h+rise*.53,tip=h+rise*.88;
    for(let j=0;j<count;j++){
      const a=lodge?u:(j-(count-1)/2)*w*.62;
      // The open louvred shutters fill the reveals on either side of
      // the window. Use the existing dormer wall behind the glass.
      panel(accent,a-half,a+half,low,edge,front,-1);
      face(wood,P(a-half,edge,front),P(a+half,edge,front),P(a,tip,front));
      const pane=half*.62,v=front+.04;
      capVolume(a,low,(front+d*.12)/2,2*half,edge-low,front-d*.12,tip-edge);
      panel(0x476071,a-pane,a+pane,low+.14,edge-.1,v,-4);
      panel(stain,a-half,a+half,edge-.13,edge+.01,v+.03);
      if(lodge){
        panel(0x342d28,a-.49,a+.49,edge+.12,edge+(tip-edge)*.68,v,-1);
        for(const s of sides){
          face(stain,P(a+s*half,edge,v),P(a+s*half*.86,edge,v),
            P(a,tip-.18,v),P(a,tip,v));
        }
      }
      face(zinc,P(a-pane-.1,low+.14,front),P(a+pane+.1,low+.14,front),
        P(a+pane+.1,low+.08,v+.16),P(a-pane-.1,low+.08,v+.16));
      face(wood,P(a-.065,low+.1,v+.03),P(a+.065,low+.1,v+.03),
        P(a+.065,edge,v+.03),P(a-.065,edge,v+.03));
      if(lodge)face(wood,P(a-half,low,front),P(a+half,low,front),
        P(a+half,rim,D),P(a-half,rim,D));
      for(const s of sides){
        const q=a+s*half;
        face(wood,P(q,edge,front+.22),P(a,tip,front+.22),
          P(a,tip-.14,front+.22),P(q,edge-.14,front+.22));
        face(wood,P(q,low,front),P(q,edge,front),P(q,edge,d*.47));
        layer.face(roof,[P(q,edge,front+.22),P(q,edge,d*.47),P(a,tip,d*.12),P(a,tip,front+.22)],coverCode);
      }
    }
    return;
  }

  // Stone stair towers and set-back penthouses break up the larger blocks.
  const cap=home?wood:paint;
  box(0,h-.46,0,2*w+.83,.51,2*d+.83,cap,0,roof);
  const spine=-hand*w*.76;
  box(spine,0,d-.46,w*.32,h+1.16,2.08,home?stone:0xc8c4b7,0,iron);
  capVolume(spine,h,d-.46,w*.32,1.16,2.08);
  if(!home){
    box(spine,.42,d+.61,.92,h-.84,.18,0x374953,code);
    // Split the stairwell glass at its half-landings.
    for(let y=1.9;y<h-.5;y+=3.8)
      panel(zinc,spine-.54,spine+.54,y-.09,y+.09,d+.73);
    for(const s of sides){
      const end=s*w;
      box(end,0,-d*.38,1.17,h+.22,d*.65,design%2?wood:stone,0,zinc);
    }
  }
  const center=hand*w*.17,span=w*(design===0?.8:1.27);
  const metal=(key>>>17)%3===0;
  box(center,h,-d*.17,span,1.21,d*.83,metal?0x556969:wood,metal?-6:code,roof);
  box(center,h+1.2,-d*.17,span+.56,.2,d*.83+.56,zinc,0,metal?0x62807c:sheet[(k+2)%6]);
  capVolume(center,h,-d*.17,span,1.4,d*.83);
  // The stair enclosure is on the opposite hand. Retain a clear path
  // around the penthouse and keep the shallow beds below the coping.
  const terrace=(key>>>12)%7;
  if(terrace<3)
    roofDeck(layer,P,hand*w*.19,h,d*.61,w*1.1,d*.44,
      terrace===0?'garden':terrace===1?'solar':'terrace',key);
  // Paired louvred exhausts with inset fan wells on the service roof.
  const unit=Math.min(1.6,span*.36);
  for(const s of sides){
    const a=center+s*span*.25,v=-d*.17;
    box(a,h+1.4,v,unit,.54,unit,zinc,-1,stone);
    capVolume(a,h+1.4,v,unit,.54,unit);
    const r=unit*.39;
    face(iron,P(a-r,h+1.96,v-r),P(a+r,h+1.96,v-r),P(a+r,h+1.96,v+r),P(a-r,h+1.96,v+r));
    for(const t of [-.54,0,.54]){
      const bar=a+t*r;
      face(zinc,P(bar-.05,h+1.99,v-r),P(bar+.05,h+1.99,v-r),P(bar+.05,h+1.99,v+r),P(bar-.05,h+1.99,v+r));
    }
  }
  for(const s of sides){
    box(0,h,s*(d-.1),2*w,.42,.27,cap,0,zinc);
    box(s*(w-.1),h,0,.27,.42,2*d-.48,cap,0,zinc);
  }
}
