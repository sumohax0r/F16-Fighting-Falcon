// Points of interest share the same metric coordinates as the chart, road
// mask and terrain. Public roads and local streets have different widths.
import * as T from './three.module.js';
import {onStrike} from './worldDamage.js';
import {registerSolids,boxHit} from './solids.js';
import {breakableSpan} from './span-damage.js';
import {track} from './ruins.js';
import {vehicleView} from './vehicle-damage.js';
const {hypot,cos,sin,min,max,abs,floor,PI}=Math;
const stone=0x999891,iron=0x434e56,cream=0xe0dccb,glass=0x254156;
const brick=0x9f533c,copper=0x487b71,snow=0xdbdedc,slate=0x3e4a53;
const sides=[-1,1];
export const landmarks=[
  {name:'Old Quay',x:850,z:-1845,type:'city'},
  {name:'Vesterport',x:2210,z:4120,type:'city'},
  {name:'Lindvik',x:-2020,z:6860,type:'marina'},
  {name:'Alder Valley',x:1875,z:-4140,type:'farm'},
  {name:'Skala Bridge',x:1850,z:-7000,type:'bridge'},
  {name:'Haldor Observatory',x:7100,z:850,type:'observatory'}
];
export const span=[[1100,-7550],[2600,-6450]];
export const highways=[
  [[2525,-5950],[2630,-6090],[2710,-6240],[2700,-6350],[2660,-6406],[2600,-6450]],
  [[1100,-7550],[1040,-7594],[1000,-7630],[975,-7718],[1010,-7824],[1080,-7854],
    [1145,-7792],[1215,-7800],[1265,-7870],[1325,-7940],[1380,-7960],[1440,-7934]],
  [[2400,3975],[2364,4100],[2340,4250],[2310,4380],[2280,4510],[2260,4650],[2240,4840],[2240,5020],[2250,5180],[2275,5360],[2260,5530],[2220,5750],[2190,6040],[2210,6260],[2210,6530],[2280,6660]],
  [[2406,3850],[2285,3760],[2120,3760],[2020,3890],[1975,4080],[1970,4235],[2010,4365],[2070,4500],[2180,4570],[2260,4650]],
  [[1500,-3740],[1675,-3850],[1890,-3950],[2055,-4180],[2040,-4400],[1925,-4600],[1750,-4760],[1600,-4949]]
];
export const avenues=[
  [[2439,3700],[2350,3540],[2435,3480],[2515,3550]],
  [[2350,3540],[2285,3760],[2250,3890],[2220,4060],[2190,4230],[2165,4380],[2180,4570]],
  [[2120,3760],[2130,3890],[2110,4060],[2075,4235],[2100,4370],[2070,4500]],
  [[2020,3890],[2130,3890],[2250,3890],[2406,3850],[2510,3820]],
  [[1975,4080],[2110,4060],[2220,4060],[2364,4100],[2470,4090],[2510,3820],[2597,3650],[2515,3550]],
  [[1970,4235],[2075,4235],[2190,4230],[2340,4250],[2440,4250],[2470,4090]],
  [[2010,4365],[2100,4370],[2165,4380],[2310,4380],[2400,4390],[2440,4250]],
  [[2070,4500],[2120,4675],[2120,4840],[2240,4840],[2380,4880],[2410,4700],[2400,4390]],
  [[2120,4675],[2260,4650],[2410,4700]],
  [[2240,5020],[2110,5090],[2040,4980],[2120,4840]],
  [[2240,5020],[2370,5060],[2380,4880]],
  [[2190,6040],[2050,5960],[2010,5800],[2110,5570],[2260,5530]],
  [[1500,-3740],[1475,-4030],[1565,-4235],[1580,-4480],[1600,-4700],[1600,-4949]],
  [[1475,-4030],[1320,-4195],[1275,-4390],[1200,-4616]],
  [[1890,-3950],[2170,-3870],[2280,-3680],[2285,-3430],[2245,-3170],[2196,-2950]],
  [[2280,-3680],[2090,-3620],[1910,-3570],[1740,-3460]],
  [[2040,-4400],[2210,-4430],[2330,-4280],[2290,-4080],[2170,-3870]]
];
export function reserved(x,z){
  return abs(x-850)<53&&abs(z+1845)<52||abs(x-2280)<62&&abs(z-4145)<65||
    abs(x-2170)<54&&abs(z-3980)<63||abs(x+2050)<55&&abs(z-6850)<89||
    farms.some(([u,v])=>abs(x-u)<63&&abs(z-v)<56);
}
export const farms=[
  [1875,-4140,.13],[2230,-3960,-.42],[2150,5685,-.18],[2300,6160,.04],
  [1450,-9400,-.25],[3550,-6950,.08],[2300,6512,.22],[2750,7550,-.26],
  [2700,3850,-.32],[2400,-5080,.17],[3075,-2002,.15],[3400,550,-.21]
];
const croftName=(x,z)=>x>3000?'East foothills':z>6800?'South headland':z>5000?'South crofts':
  z>0?'Vesterport heights':z< -6000?'North channel':'Alder Valley';
// Keep distant silhouettes together. The eastern holdings are up to 7.5 km
// apart, so their hedgerows, yards and trim need separate distance bounds.
const croftDetail=(x,z)=>x>3000?(z< -4000?'East foothills north':z<0?'East foothills central':'East foothills south'):croftName(x,z);
const frame=(x,y,z,c=1,s=0)=>(a,b,d)=>[x+a*c-d*s,y+b,z+a*s+d*c];
function drum(g,P,x,y,z,r,h,tint,top=r,n=10,lid=true,wall=0,cap=0){
  // Reuse the previous edge, including the exact first edge at the wrap.
  // Each panel still has its own UVs and belongs to its original damage span.
  const first=P(x+r,y,z),last=top>0?P(x+top,y+h,z):null;
  const center=lid||!top?P(x,y+h,z):null;
  let a=first,u=last;
  for(let i=1;i<=n;i++){
    const angle=i*2*PI/n,c=cos(angle),s=sin(angle);
    const b=i===n?first:P(x+r*c,y,z+r*s);
    if(top>0){
      const v=i===n?last:P(x+top*c,y+h,z+top*s);
      g.face(tint,[a,b,v,u],wall);
      if(lid)g.face(tint,[u,v,center],cap,0);
      u=v;
    }else g.face(tint,[a,b,center],wall);
    a=b;
  }
}
function gable(g,P,x,y,z,w,h,d,r,paint,roof,wall=1,base=0){
  g.solid(P,x,y,z,w,h,d,paint,wall,slate,base);
  // Roof profiles use three metres per horizontal unit, two up the pitch.
  // Include the eaves so the tile gauge stays constant on steep gables.
  const u=w*.5+.55,v=d*.5+.6,pitch=hypot(v,r+.17);
  for(const k of sides){
    g.face(roof,[P(x-u,y+h-.17,z+v*k),P(x+u,y+h-.17,z+v*k),
      P(x+u,y+h+r,z),P(x-u,y+h+r,z)],3,2*u/3,0,pitch/2);
    const i=x+k*w*.5;
    g.face(paint,[P(i,y+h,z-d/2),P(i,y+h,z+d/2),P(i,y+h+r,z)]);
  }
}
// Fixed gable profiles keep the visible ridge and damage envelope together.
const barns=[[34,15,7,4.7],[28,16,5.9,4.1],[37,14,6.3,3.5],[24,13,5.4,3.1],[31,17,7.6,5.2]];
function barnFront(yard,near,P,w,d,h,r,i){
  const z=-d/2-.14,doors=w<30?2:3,step=w/doors;
  const workshop=i%3===2||i===4;
  const strip=(x,y,v,width,height,color,type=0)=>{
    const a=x-width/2,b=x+width/2;
    yard.face(color,[P(a,y,v),P(b,y,v),P(b,y+height,v),P(a,y+height,v)],type);
  };
  const eave=d/2+.6,end=w/2+.55;
  for(const side of sides){
    const u=side*(w/2+.03),sill=h-1.9;
    // Folded verge boards and a continuous gutter with returns to the wall.
    const edge=side*end,lip=side*eave;
    strip(0,h-.41,lip,2*end,.24,stone);
    yard.face(iron,[P(-end,h-.18,lip),P(end,h-.18,lip),
      P(end,h-.18,lip-side*.26),P(-end,h-.18,lip-side*.26)]);
    for(const k of sides){
      yard.face(cream,[P(edge,h+r,0),P(edge,h-.17,k*eave),
        P(edge,h-.45,k*eave),P(edge,h+r-.28,0)]);
      const x=k*(w/2-.46),v=side*(d/2+.23);
      strip(x,-1.5,v,.21,h+.8,iron);
      yard.face(iron,[P(x-.105,h-.7,v),P(x+.105,h-.7,v),
        P(x+.105,h-.36,lip),P(x-.105,h-.36,lip)]);
      for(const y of [1,h-1.23])strip(x,y,v+side*.03,.29,.12,stone);
    }
    const panel=(a,b,y,t,col,type=0)=>yard.face(col,
      [P(u,y,a),P(u,y,b),P(u,t,b),P(u,t,a)],type);
    if(workshop){
      panel(-1.6,1.6,h+.23,h+1.37,iron);
      for(let n=0;n<4;n++){
        const v=h+.38+.24*n;
        yard.face(stone,[P(u,v,-1.6),P(u,v,1.6),P(u+side*.14,v-.12,1.6),P(u+side*.14,v-.12,-1.6)]);
      }
    }else{
      panel(-1.35,1.35,sill,h,glass,8);
      const a=u+side*.07;
      yard.face(cream,[P(a,sill,-.08),P(a,sill,.08),P(a,h,.08),P(a,h,-.08)]);
      yard.face(cream,[P(a,sill+.84,-1.35),P(a,sill+.84,1.35),P(a,sill+1,1.35),P(a,sill+1,-1.35)]);
    }
    for(let j=0;j<=doors;j++){
      const a=j*step-w/2;
      yard.face(cream,[P(a-.12,-2,side*z),P(a+.12,-2,side*z),
        P(a+.12,h,side*z),P(a-.12,h,side*z)]);
    }
  }
  for(let j=0;j<doors;j++){
    const u=(j+.5)*step-w/2,top=min(h-.64,4.65),v=z-.08;
    const rail=(a,b,lo,hi,tint,depth=z+.08)=>near.face(tint,[P(u+a,lo,depth),
      P(u+b,lo,depth),P(u+b,hi,depth),P(u+a,hi,depth)],tint===glass?8:0);
    // The cladding changes at the kick wall. Keep the centre of each
    // bay clear for the full travel of the door, its track and handles.
    const edge=step/2-.14;
    rail(-edge,edge,-1.9,.53,stone,-z-.08);
    for(const k of sides){
      rail(k*3.3,k*edge,-1.9,.53,stone);
      for(let a=3.62;a<edge-.09;a+=.56)rail(k*a,k*(a+.068),.53,h-.41,workshop?stone:0x61382a);
      rail(k*3.32,k*3.53,.53,h-.36,workshop?iron:cream,z+.055);
      const x=u+k*3.32;
      near.face(iron,[P(x,.52,z+.06),P(x,.52,v),P(x,top,v),P(x,top,z+.06)]);
    }
    if(h-top>1.48){
      rail(-2.76,2.76,h-1.13,h-.42,cream);
      rail(-2.65,2.65,h-1.05,h-.5,glass,z+.045);
      for(let a=-2;a<=2;a++)rail(a-.041,a+.041,h-1.05,h-.5,iron,z+.02);
    }
    // North-light windows in the rear bays, with deep sills and steel mullions.
    const span=step*.62;
    strip(u,h-2.24,-z,span+.32,1.56,cream);
    strip(u,h-2.11,-v,span,1.29,glass,8);
    for(const k of [-1,0,1])strip(u+k*span/4,h-2.12,-v+.04,.12,1.32,iron);
    yard.face(stone,[P(u-span/2-.2,h-2.12,-v),P(u+span/2+.2,h-2.12,-v),
      P(u+span/2+.2,h-2.22,-v+.27),P(u-span/2-.2,h-2.22,-v+.27)]);
    const light=top+.27,lens=z-(workshop?.22:.13);
    near.face(iron,[P(u-.45,light-.065,lens+.04),P(u+.45,light-.065,lens+.04),
      P(u+.45,light+.21,lens+.04),P(u-.45,light+.21,lens+.04)]);
    near.face(stone,[P(u-.46,light+.21,z),P(u+.46,light+.21,z),
      P(u+.46,light+.19,lens-.11),P(u-.46,light+.19,lens-.11)]);
    yard.face(0xf7ce93,[P(u-.32,light,lens),P(u+.32,light,lens),
      P(u+.32,light+.14,lens),P(u-.32,light+.14,lens)],9);
    if(workshop){
      // Recessed steel shutters with a clerestory and an outward sloping drip cap.
      yard.face(iron,[P(u-3.25,-2,z),P(u+3.25,-2,z),P(u+3.25,top,z),P(u-3.25,top,z)]);
      yard.face(i%2?0x88867c:0x838d8f,[P(u-3,-.8,v),P(u+3,-.8,v),P(u+3,top-.16,v),P(u-3,top-.16,v)],-4);
      yard.face(slate,[P(u-3.4,top,z),P(u+3.4,top,z),P(u+3.4,top-.23,z-.9),P(u-3.4,top-.23,z-.9)]);
      strip(u,top-.36,z-.9,6.8,.13,stone);
      strip(u,.08,v-.04,6,.16,iron);
      for(const k of sides){
        const x=u+k*3.12;
        yard.face(iron,[P(x,top-.92,z),P(x,top,z),P(x,top-.23,z-.9)]);
        strip(x,-1,v-.06,.16,top+.78,stone);
        strip(u+k*1.42,top-1.42,v-.04,2.32,.76,iron);
        strip(u+k*1.42,top-1.32,v-.08,2.1,.56,glass,8);
        strip(u+k*1.42,top-1.32,v-.11,.1,.56,stone);
        strip(u+k*.53,.82,v-.07,.54,.13,iron);
      }
      continue;
    }
    yard.face(i%2?0x413732:0x642d25,[P(u-3,-2,z),P(u+3,-2,z),P(u+3,top,z),P(u-3,top,z)]);
    for(const a of [-3,0,3])yard.face(cream,[P(u+a-.09,-2,v),P(u+a+.09,-2,v),
      P(u+a+.09,top,v),P(u+a-.09,top,v)]);
    yard.face(cream,[P(u-3.15,top,v),P(u+3.15,top,v),P(u+3.15,top+.22,v),P(u-3.15,top+.22,v)]);
    // Strap hinges cross the timber braces. A sliding bolt bridges the leaves.
    strip(u,1.02,v-.11,.94,.16,iron);
    strip(u+.27,.89,v-.14,.12,.34,stone);
    for(const s of sides)for(const k of sides){
      const a=u+s*1.5,b=a-k*1.44;
      const y=k===1?top-.58:.57;
      strip(u+s*2.51,y,v-.06,1.12,.15,iron);
      strip(u+s*3.04,y-.09,v-.09,.16,.33,slate);
      const depth=v-(k===1?.02:.04);
      yard.face(0xc9b997,[P(b-.13,-.65,depth),P(b+.13,-.65,depth),
        P(a+k*1.44+.13,top,depth),P(a+k*1.44-.13,top,depth)]);
    }
  }
  const ridge=h+r;
  yard.solid(P,0,ridge-.08,0,w+1,.18,.45,slate);
  if(!workshop&&i%4!==1)for(const u of i%2?[0]:[-w*.29,w*.29]){
    yard.solid(P,u,ridge-.51,0,1.89,1.59,1.64,cream);
    yard.solid(P,u,ridge+.45,0,1.94,.55,1.7,iron,0,slate);
    yard.solid(P,u,ridge+1.04,0,2.34,.21,2,slate);
    for(const k of sides)for(const t of [.62,.81,1]){
      const louvre=(x,z,v)=>P(u+x,ridge+t-v*.072,z);
      near.face(stone,[louvre(-.98,k*.85,0),louvre(.98,k*.85,0),
        louvre(1.08,k*.95,1),louvre(-1.08,k*.95,1)]);
      near.face(stone,[louvre(k*.97,-.85,0),louvre(k*.97,.85,0),
        louvre(k*1.07,.95,1),louvre(k*1.07,-.95,1)]);
    }
  }
}
// Shared end bays for the freestanding workshops and the larger barns.
// Doors, windows and braces are laid out from the actual gable width.
function barnEnds(near,P,w,d,h,r,i){
  const workshop=i%3===2||i===4||w<20,trim=workshop?stone:cream;
  for(const k of sides){
    const end=(v,y,offset=.075)=>P(k*(w/2+offset),y,v);
    const plate=(a,b,lo,hi,col,offset,type)=>near.face(col,
      [end(a,lo,offset),end(b,lo,offset),end(b,hi,offset),end(a,hi,offset)],type);
    plate(-d/2,d/2,-1.4,.53,stone);
    plate(-d/2,d/2,h-.18,h-.015,trim);
    for(const s of sides){
      const v=s*d/2;
      plate(v,v-s*.19,.5,h-.18,trim);
      const joint=(a,y)=>end(v*a,h+y*r,.105);
      near.face(trim,[joint(.69,0),joint(.77,0),joint(.35,.56),joint(.27,.56)]);
      // The soffit closes the gap from the rake board to the wall.
      near.face(workshop?iron:0x73503d,[end(0,h+r-.27,.55),end(s*(d/2+.6),h-.44,.55),
        end(s*(d/2+.6),h-.44,0),end(0,h+r-.27,0)]);
      if(w<20){
        near.face(trim,[end(0,h+r,.55),end(s*(d/2+.6),h-.17,.55),
          end(s*(d/2+.6),h-.45,.55),end(0,h+r-.28,.55)]);
      }
    }
    if(w<20){
      plate(-1.12,1.12,h+.23,h+1.08,iron);
      for(let j=0;j<4;j++)plate(-1.14,1.14,h+.31+j*.2,h+.4+j*.2,stone,.115);
    }else if(!workshop){
      // Hinged hayloft shutters with a lighter perimeter and a hoist rail.
      plate(-1.25,1.25,h+.13,h+1.98,trim);
      plate(-1.13,1.13,h+.25,h+1.87,0x784030,.11);
      plate(-.048,.048,h+.25,h+1.87,trim,.14);
      for(const s of sides){
        near.face(0xcbba9e,[end(.06*s,h+.25,.14),end(.19*s,h+.25,.14),
          end(1.1*s,h+1.87,.14),end(.97*s,h+1.87,.14)]);
        for(const y of [.5,1.52])plate(s*1.17,s*.71,h+y,h+y+.1,iron,.17);
      }
      plate(-1.66,1.66,h+2.02,h+2.17,iron,.13);
    }
    const door=(i%2?k:-k)*d*.285;
    plate(door-.79,door+.79,-1.23,2.53,trim,.1);
    plate(door-.67,door+.67,-1.23,2.39,workshop?0x53615e:0x5d3825,.14);
    plate(door-.54,door+.54,1.13,2.24,glass,.18,8);
    plate(door-.04,door+.04,1.13,2.24,trim,.21);
    plate(door-.54,door+.54,1.63,1.71,trim,.21);
    plate(door+.24,door+.56,.9,.99,cream,.19);
    plate(door-.63,door+.63,.02,.27,iron,.18);
    const span=d*.13;
    plate(-door-span,-door+span,1.19,2.97,trim);
    plate(-door-span+.1,-door+span-.1,1.29,2.86,glass,.11,8);
    for(const t of [-.5,0,.5])plate(-door+span*t-.04,-door+span*t+.04,1.29,2.86,trim,.14);
    plate(-door-span,-door+span,2.28,2.36,trim,.14);
    near.face(stone,[end(-door-span,1.24),end(-door+span,1.24),
      end(-door+span,1.16,.28),end(-door-span,1.16,.28)]);
  }
}
// Follow the gable's actual overhang. The dark panel blocks and glazed
// rooflights stay legible from the air after the yard details drop away.
function barnRoof(g,near,P,w,d,h,r,i){
  const roof=(a,b,side,t0,t1,col,kind,lift=.094,layer=g)=>{
    const point=(x,t)=>P(x,h+r+lift-t*(r+.17),side*t*(d/2+.6));
    layer.face(col,[point(a,t0),point(b,t0),point(b,t1),point(a,t1)],kind);
  };
  for(const k of sides){
    // Standing caps, apron flashing and a dark joint where two rows of
    // sheets overlap. Follow the overhang as well as the pitch.
    roof(-w/2-.55,w/2+.55,k,.946,1,iron,0,.024,near);
    roof(-w/2-.55,w/2+.55,k,.85,.866,stone,0,.024,near);
    for(const side of sides){
      const u=side*(w/2+.55);
      roof(u,u-side*.21,k,0,1,stone,0,.04,near);
    }
  }
  // One flashing sheet per opening keeps the border continuous on both slopes.
  const framed=(a,b,side,t0,t1,col,kind)=>{
    roof(a-.14,b+.14,side,t0-.019,t1+.019,stone,0,.045);
    roof(a,b,side,t0,t1,col,kind);
    const panes=Math.round((b-a)/1.9);
    for(let n=1;n<panes;n++){
      const x=a+(b-a)*n/panes;
      roof(x-.055,x+.055,side,t0,t1,iron,0,.13,near);
    }
    const middle=(t0+t1)*.5;
    roof(a,b,side,middle-.007,middle+.007,iron,0,.153,near);
  };
  if(i%3===2||i===4){
    const n=floor(w/6);
    for(let j=0;j<n;j++){
      const u=((j+.5)/n-.5)*w*.88;
      framed(u-2.1,u+2.1,1,.15,.83,0x1d3546,-1);
      if(j%2)framed(u-1.65,u+1.65,-1,.29,.64,0x81959c,8);
    }
  }else if(i%3===1){
    for(const k of sides)framed(-w*.41,w*.41,k,.33,.52,0x698489,8);
  }else{
    const n=floor(w/7);
    for(const k of sides)for(let j=0;j<n;j++){
      const u=((j+.5)/n-.5)*w*.9;
      framed(u-1.65,u+1.65,k,.37,.68,0x789293,8);
    }
  }
}
// A louvred ridge monitor projects above the pitched collision planes.
// Keep shots through its cap attached to the same building and replay span.
function farmMonitor(yard,P,owner,u,ridge,length,trim){
  const [x,y,z]=P(u,ridge,0);
  (owner.crown??=[]).push({x,z,dx:owner.dx,dz:owner.dz,w:length/2,d:.65,
    bottom:y-.2,eaves:y+.72,rise:0});
  yard.solid(P,u,ridge-.26,0,length-.32,.84,1.04,iron);
  yard.solid(P,u,ridge+.58,0,length,.14,1.3,trim);
  for(const k of sides)for(const h of [.22,.44]){
    const blade=(s,v)=>P(u+s*(length/2-.16),ridge+h-v*.1,k*(.52+.12*v));
    yard.face(trim,[blade(-1,0),blade(1,0),blade(1,1),blade(-1,1)]);
  }
}
function glasshouse(g,yard,near,P,x,y,z){
  // Low stone base, the glazed roof in two slopes and narrow aluminium ribs.
  g.solid(P,x,y-3,z,18,3.56,7,stone,0,stone,0,0,16);
  g.solid(P,x,y+.56,z,18,2.14,7,0x648081,8,glass);
  for(const k of sides){
    const a=x+k*9;
    g.face(0x7e9797,[P(a,y+2.7,z-3.5),P(a,y+2.7,z+3.5),P(a,y+4,z)],8);
    const pane=(u,w,h)=>[P(u,y+2.7+h,z+k*3.55),P(u+w,y+2.7+h,z+k*3.55),
      P(u+w,y+4+h,z),P(u,y+4+h,z)];
    g.face(0x799395,pane(x-9,18,0),8);
    // End-wall rails and glazing bars follow the rake above each pane.
    const end=(v,h)=>P(a+k*.045,y+h,z+v);
    for(const h of [.54,1.62,2.68])
      yard.face(cream,[end(-3.5,h-.05),end(3.5,h-.05),end(3.5,h+.05),end(-3.5,h+.05)]);
    for(const v of [-2.5,-1,0,1,2.5]){
      const top=4-abs(v)*1.3/3.5;
      yard.face(cream,[end(v-.05,.54),end(v+.05,.54),end(v+.05,top),end(v-.05,top)]);
    }
    // Circulation fans sit in the rear end wall. At the sliding entrance
    // the hangers and the sloping rain hood meet the existing track.
    for(const s of sides){
      const strip=(lo,hi,t,b,col,offset,type=0)=>{
        const point=(v,h)=>P(a+k*offset,y+h,z+s*v);
        near.face(col,[point(lo,t),point(hi,t),point(hi,b),point(lo,b)],type);
      };
      if(k>0){
        strip(1.18,2.32,1.02,2.2,cream,.076);
        strip(1.23,2.27,1.08,2.14,0x626b64,.111,-3);
      }else{
        strip(.57,.71,2.35,2.66,iron,.24);
        strip(.11,.79,1.54,1.61,cream,.16);
        strip(.11,.79,.23,.68,0x8c9e8e,.13);
      }
      near.face(stone,[P(a,y+4,z),P(a,y+2.7,z+s*3.55),
        P(a+k*.12,y+2.61,z+s*3.55),P(a+k*.12,y+3.91,z)]);
    }
    if(k<0)near.face(iron,[P(a,y+2.76,z-2),P(a,y+2.76,z+2),
      P(a-.32,y+2.64,z+2),P(a-.32,y+2.64,z-2)]);
    // Longitudinal glazing rails, a catch gutter and a downpipe.
    for(const h of [.56,1.62,2.65])yard.face(cream,[P(x-9,y+h-.05,z+k*3.56),
      P(x+9,y+h-.05,z+k*3.56),P(x+9,y+h+.05,z+k*3.56),P(x-9,y+h+.05,z+k*3.56)]);
    yard.solid(P,x,y+2.49,z+k*3.62,18,.16,.26,stone,0,iron);
    yard.solid(P,x+8.89,y-1,z+k*3.61,.16,3.5,.16,stone);
    const slope=(u,v,h=0)=>P(x+u,y+4-v*1.3/3.55+h,z+k*v);
    for(const v of [1.18,2.37])
      yard.face(cream,[slope(-9,v,.035),slope(9,v,.035),slope(9,v+.09,.035),slope(-9,v+.09,.035)]);
    // Top-hung vents prop open above alternate growing beds.
    for(const u of [-6.75,-2.25,2.25,6.75]){
      const l=u+.08,r=u+2.17;
      yard.face(glass,[slope(l,1.19,.06),slope(r,1.19,.06),slope(r,2.37,.06),slope(l,2.37,.06)],8);
      yard.face(0xa4c1bd,[slope(l,1.19,.065),slope(r,1.19,.065),slope(r,2.37,.42),slope(l,2.37,.42)],8);
      yard.face(cream,[slope(l,2.37,.42),slope(r,2.37,.42),slope(r,2.37,.32),slope(l,2.37,.32)]);
      // A hinge rail follows the top of each propped sash.
      near.face(iron,[slope(l,1.12,.085),slope(r,1.12,.085),slope(r,1.24,.1),slope(l,1.24,.1)]);
      const mid=(l+r)/2;
      near.face(cream,[slope(mid-.035,1.19,.09),slope(mid+.035,1.19,.09),
        slope(mid+.035,2.37,.45),slope(mid-.035,2.37,.45)]);
      const lower=(u,h,v)=>P(x+u,y+h,z+k*v);
      near.face(iron,[lower(l,.69,3.58),lower(r,.69,3.58),lower(r,1.12,3.58),lower(l,1.12,3.58)]);
      for(const h of [.82,.97,1.12])near.face(stone,[lower(l,h,3.58),lower(r,h,3.58),
        lower(r,h-.085,3.69),lower(l,h-.085,3.69)]);
      for(const edge of [l,r]){
        const bar=edge===l?.09:-.09;
        yard.face(cream,[slope(edge,1.19,.08),slope(edge+bar,1.19,.08),
          slope(edge+bar,2.37,.44),slope(edge,2.37,.44)]);
        yard.face(iron,[slope(edge,2.15,.04),slope(edge,2.23,.04),
          slope(edge,2.37,.36),slope(edge,2.29,.36)]);
      }
    }
    for(let u=x-9;u<=x+9;u+=2.25){
      yard.face(cream,pane(u-.065,.13,.053));
      yard.face(cream,[P(u-.065,y+.49,z+k*3.54),P(u+.065,y+.49,z+k*3.54),
        P(u+.065,y+2.75,z+k*3.54),P(u-.065,y+2.75,z+k*3.54)]);
    }
  }
  yard.solid(P,x,y+3.96,z,18.12,.16,.23,cream);
}
// The yard and each fence follow the same survey and final approach as
// the track. Keep gate openings along the full bend into the farmyard.
function farmBoundary(P,ground,yard,trees,curve,i,w,d,gate){
  const length=curve.getLength(),approach=[];
  for(let m=0;m<=min(100,length);m+=3)approach.push(curve.getPointAt(1-m/length));
  const corner=(u,v)=>{
    const [x,,z]=P(u,0,v);
    return [x,z,u,v];
  };
  const edge=w/2+1;
  yard.pavement((x,z)=>ground(x,z)-.038,[corner(-edge,-d/2+.2),corner(edge,-d/2+.2),
    corner(edge+1,-21),corner(-edge-1,-21)],4.75);
  for(const k of sides){
    let prev;
    // Fence runs follow the parcel edge. Leave room for tractors to
    // reach the rear field, including where there is no public lane.
    const step=4.75+i%4*.43;
    for(let u=-38,j=0;u<=38;u+=step,j++){
      const v=k*(35+1.6*sin(i*.83+u*.056)),[a,,b]=P(u,0,v),h=ground(a,b);
      if((k>0&&abs(u-gate)<3.5)||approach.some(p=>(p.x-a)**2+(p.z-b)**2<36)){prev=null;continue}
      const post=frame(a,h,b);
      // Timber posts with protected end grain and two nailed rails.
      yard.solid(post,0,-.46,0,.22,1.94,.22,0x80644b,0,0xb2946d);
      if(prev){
        for(const y of [.54,1.06]){
          yard.face(0xa48b69,[prev(0,y,0),post(0,y,0),post(0,y+.21,0),prev(0,y+.21,0)]);
          yard.face(0xb99d77,[prev(0,y+.21,-.06),post(0,y+.21,-.06),
            post(0,y+.21,.06),prev(0,y+.21,.06)]);
        }
        if(j%4===1)yard.face(0x947759,[prev(0,.12,.08),post(0,1.14,.08),
          post(0,1.29,.08),prev(0,.27,.08)]);
      }
      prev=post;
      if((k<0&&u<-12&&(j+i)%4!==1)||(k>0&&(j+i)%3===0)){
        const size=(k<0?5.2:8.6)+2.5*sin(u*.32+i);
        const [x,,z]=P(u+1.16*cos(i+j),0,v+k*(2+.8*sin(u+i)));
        if(approach.every(p=>(p.x-x)**2+(p.z-z)**2>41))
          trees.push([x,ground(x,z),z,size,size*.57,(u+38)/76]);
      }
    }
  }
  // Continuous ribbons round the tight bends. Pass lateral
  // metres to the shared dirt shader so the wheel ruts follow each turn.
  let depth=.044;
  return (width,...points)=>{
    // Give joining tracks separate depths at the forks.
    depth+=.017;
    let prev;
    for(const [j,[u,v]] of points.entries()){
      const [a,b]=points[max(0,j-1)],[c,e]=points[min(j+1,points.length-1)];
      const s=width/hypot(c-a,e-b),dx=(e-b)*s,dz=(a-c)*s;
      const pair=sides.map(k=>{
        const [x,z]=corner(u+k*dx,v+k*dz);
        return [x,z,width*k,j*5];
      });
      if(prev)yard.pavement((x,z)=>ground(x,z)-depth,[...prev,pair[1],pair[0]],4.75);
      prev=pair;
    }
  };
}
// A parked tractor shares the farm batch and the normal vehicle damage
// index. Seat all four tyres on the local grade rather than the barn floor.
function tractor(yard,ground,register,x,z,r,paint){
  const c=cos(r),s=sin(r),h=ground(x,z);
  const grade=(u,v)=>ground(x+c*u-s*v,z+s*u+c*v);
  const roll=(grade(1,0)-grade(-1,0))*.5,pitch=(grade(0,2)-grade(0,-2))*.25;
  const local=frame(x,h,z,c,s),P=(u,y,v)=>local(u,y+roll*u+pitch*v,v);
  const finish=track(register(x,z,2.7,4.7,h+3.18,0,c,s),h-.25,'car',[yard]);
  const shadow=(u,v)=>local(u,grade(u,v)-h+.034,v);
  yard.face(0x35332c,[shadow(-1.1,-1.78),shadow(1.1,-1.78),shadow(1.26,1.82),shadow(-1.26,1.82)]);
  yard.solid(P,0,.46,.28,1.61,.83,3.71,iron);
  yard.solid(P,0,1.15,-1.25,1.33,.54,2.19,paint,7);
  yard.face(0x1c2326,[P(-.42,1.16,-2.36),P(.42,1.16,-2.36),P(.42,1.55,-2.36),P(-.42,1.55,-2.36)]);
  yard.solid(P,0,1.33,.73,1.68,1.53,1.83,0x334652,8);
  yard.solid(P,0,2.84,.73,1.96,.2,2.02,paint,7);
  yard.solid(P,.54,1.65,-.51,.13,1.05,.13,iron);
  // Radiator slats, counterweight, rear drawbar and amber cab beacon.
  for(let j=0;j<4;j++){
    const y=1.19+.095*j;
    yard.face(iron,[P(-.41,y,-2.37),P(.41,y,-2.37),P(.41,y+.034,-2.37),P(-.41,y+.034,-2.37)]);
  }
  yard.solid(P,0,.62,-1.92,1.12,.44,.84,slate);
  yard.solid(P,0,.72,1.19,1.78,.25,.3,iron);
  yard.solid(P,0,.51,2.17,.36,.16,.36,iron);
  drum(yard,P,-.69,3.04,1.36,.089,.14,0xffa52d,.074,6);
  for(const side of sides){
    yard.solid(P,side*1.08,1.77,1.19,.59,.093,1.3,paint,7);
    yard.face(cream,[P(side*.46,1.39,-2.36),P(side*.63,1.39,-2.36),
      P(side*.63,1.56,-2.36),P(side*.46,1.56,-2.36)],7);
    // Cab corner posts, door mullion, step and rear combination lamp.
    for(const v of [-.15,1.6])yard.solid(P,side*.81,1.29,v,.11,1.55,.14,iron);
    yard.solid(P,side*.84,1.29,.85,.07,1.55,.07,iron);
    yard.solid(P,side*.98,.55,-.12,.39,.12,.67,slate);
    yard.solid(P,side*1.12,1.76,1.86,.31,.12,.08,0xce4d28);
    for(const rear of [false,true]){
      const radius=rear?.89:.61,v=rear?1.19:-1.38,outer=side*(rear?1.35:1.18);
      const wheel=(u,a,t=1)=>P(u,radius-.05+radius*t*cos(a),v+radius*t*sin(a));
      const inner=side*(rear?.845:.77),mid=(outer+inner)/2;
      const hub=outer+.032*side,step=PI/6;
      // Bent tread blocks wrap across the crown. The rolled lip steps
      // inward to a dished metal wheel and raised axle cap.
      for(let j=0;j<12;j++){
        const a=j*step,b=a+step;
        for(const edge of [inner,outer]){
          const lug=wheel(edge,a+.19,1.028),crest=wheel(mid,a+.37,1.028);
          yard.face(0x383836,[wheel(edge,a),lug,crest,wheel(mid,a+.18)]);
          yard.face(0x212326,[lug,wheel(edge,b),wheel(mid,b+.18),crest]);
          yard.face(0x292a2a,[wheel(edge,a),lug,wheel(edge,b)]);
        }
        yard.face(0x292a2a,[wheel(outer,a),wheel(outer,b),wheel(hub,b,.56),wheel(hub,a,.56)]);
        yard.face(0xdaba68,[wheel(hub,a,.56),wheel(hub,b,.56),wheel(outer,b,.46),wheel(outer,a,.46)]);
        yard.face(0xa8803c,[wheel(outer,a,.46),wheel(outer,b,.46),wheel(hub,b,.2),wheel(hub,a,.2)]);
        yard.face(iron,[wheel(hub,a,.2),wheel(hub,b,.2),wheel(hub,a,0)]);
        yard.face(0x212326,[wheel(inner,a),wheel(inner,b),wheel(inner,a,0)]);
      }
    }
  }
  finish();
}
function cottageTrim(near,P,w,h,r,i){
  const trim=[0x466859,cream,0x82372e,0x385362][i%4];
  const half=w/2,ridge=h+r;
  for(const k of sides){
    const edge=k*(half+.55);
    for(const s of sides){
      // Verge, soffit and contrasting return just below the ridge.
      const rake=(x,v)=>P(x,ridge-.18-v*(r+.17),s*6.1*v);
      near.face(cream,[rake(edge,0),rake(edge,1),P(edge,h-.17,s*6.1),P(edge,ridge,0)]);
      near.face(trim,[rake(edge,0),rake(edge,1),rake(k*half,1),rake(k*half,0)]);
    }
    const pitch=(u,v,lift)=>P(u,ridge+lift-v*(r+.17)/6.1,k*v);
    const sheet=(u,a,b,lift,tint,type=0)=>near.face(tint,
      [pitch(u,a,lift),pitch(u+1.46,a,lift),pitch(u+1.46,b,lift),pitch(u,b,lift)],type);
    near.face(i%3?iron:brick,[pitch(-half-.55,0,.051),pitch(half+.55,0,.051),
      pitch(half+.55,.18,.04),pitch(-half-.55,.18,.04)]);
    if(k>0){
      const stack=w*.29;
      near.face(iron,[pitch(stack-.56,.09,.061),pitch(stack+.56,.09,.061),
        pitch(stack+.56,1.36,.061),pitch(stack-.56,1.36,.061)]);
    }
    // Rooflights on the garden pitch. The chimney flashing ends uphill
    // of the nearest frame even on the shortest roof.
    if(k>0||i%3===1)for(const s of sides){
      const u=s*w*.24;
      sheet(u-.73,1.79,3.63,.035,stone);
      near.face(0x425c66,[pitch(u-.63,1.89,.07),pitch(u+.63,1.89,.07),
        pitch(u+.63,3.53,.07),pitch(u-.63,3.53,.07)],8);
      sheet(u-.73,2.65,2.74,.093,iron);
    }
    // The wall shader places a centred entrance in the middle of an odd
    // number of front bays. Match those centres when fitting the shutters.
    const bays=Math.round(w/3.05)|Number(k<0),step=w/bays;
    const wall=(u,y,v=.045)=>P(u,y,k*(5.5+v));
    for(let j=0;j<bays;j++)for(let t=0;t<h-2;t+=3){
      if(k<0&&!t&&j===(bays-1)/2)continue;
      const u=(j+.5)*step-half,a=step*.255;
      near.face(cream,[wall(u-a-.1,t+.71),wall(u+a+.1,t+.71),
        wall(u+a+.1,t+.64,.23),wall(u-a-.1,t+.64,.23)]);
      near.face(trim,[wall(u-a,t+2.24),wall(u+a,t+2.24),wall(u+a,t+2.36),wall(u-a,t+2.36)]);
      if(i%3!==2)for(const s of sides){
        const l=u+s*(a+.03),b=u+s*(a+.38);
        near.face(trim,[wall(l,t+.74),wall(b,t+.74),wall(b,t+2.22),wall(l,t+2.22)]);
        for(const y of [t+.91,t+1.96])
          near.face(iron,[wall(l,y,.081),wall(b,y,.081),wall(b,y+.08,.081),wall(l,y+.08,.081)]);
      }
    }
    // Knee braces, fascia and a shaded porch light on the existing deck.
    near.face(trim,[P(1.13*k,1.83,-6.72),P(1.13*k,2.04,-6.72),
      P(.65*k,2.43,-6.72),P(.44*k,2.43,-6.72)]);
    near.face(cream,[P(1.22*k,1.83,-6.65),P(1.22*k,2.04,-6.65),
      P(1.22*k,2.43,-6.19),P(1.22*k,2.43,-5.98)]);
  }
  near.face(trim,[P(-1.51,2.38,-7.08),P(1.51,2.38,-7.08),P(1.51,2.59,-7.08),P(-1.51,2.59,-7.08)]);
  near.face(iron,[P(.79,1.65,-5.58),P(1.03,1.65,-5.58),P(1.03,2.04,-5.58),P(.79,2.04,-5.58)]);
  near.face(0xffd39a,[P(.82,1.72,-5.62),P(1,1.72,-5.62),P(1,1.96,-5.62),P(.82,1.96,-5.62)],9);
}
function crofts({ground,zone,register,gardenTrees,stamp,tracks,roadCurve}){
  for(const [i,[x,z,r]] of farms.entries()){
    const c=cos(r),s=sin(r),y=ground(x,z)+.7,P=frame(x,y,z,c,s);
    const [g]=zone(croftName(x,z)),[,yard,near]=zone(croftDetail(x,z));
    for(let u=-32;u<=32;u+=8)for(let v=-28;v<=28;v+=8){
      const [a,,b]=P(u,0,v);stamp(a,b,9.2,109);
    }
    const [w,d,h,rise]=barns[i%barns.length];
    const west=-w*.5-3.8,gate=4*sin(2.3*i);
    const lane=farmBoundary(P,ground,yard,gardenTrees,roadCurve(tracks[i]),i,w,d,gate);
    lane(1.41,[-w*.5,-12],[west,-10],[west,-5],[west,8],[west+3,12],
      [-6,12],[gate,16],[gate,36]);
    const barn=track(register(x,z,w,d,y+h,rise,c,s),y-5,'barn',[g,yard,near]);
    gable(g,P,0,-5,0,w,h+5,d,rise,[brick,0x934031,0xc8c3ac,0x916537,0x78342c][i%5],
      [0x434845,0x586363,0x7a3932,0x57534c][i%4],0);
    barnRoof(g,near,P,w,d,h,rise,i);
    barnFront(yard,near,P,w,d,h,rise,i);
    barnEnds(near,P,w,d,h,rise,i);
    barn();
    for(const row of i%3===2?[]:i%3===1?[0]:[-1,1]){
      const u=i===0?24:w/2+8+i%4,v=row*4.3+3.72*sin(i*2.4);
      const [a,,b]=P(u,0,v),base=ground(a,b),bin=frame(a,base,b,c,s);
      const height=[16,11,14,12.6][i%4]+(row>0&&i!==0?2.1:0);
      const binLot=register(a,b,7.6,7.6,base+height+2.4,0,c,s);
      const silo=track(binLot,base-5,'silo',[g,yard,near]);
      drum(g,bin,0,-5,0,3.72,height+5,i%2?0x9b9d95:0xb9b7b0,3.72,10,false,7);
      drum(g,bin,0,height,0,3.85,2.4,slate,0);
      // Open hoops avoid rendering hidden discs through the grain bin.
      const band=(n,t,r=3.81)=>bin(r*cos(n*PI/5),t,r*sin(n*PI/5));
      // Identify paired bins by the painted collar behind their hoops.
      const accent=[0x647475,0x924838,0x537769,0xb89051][(i+row+1)%4];
      for(let n=0;n<10;n++){
        const stripe=(a,b,col)=>yard.face(col,[band(n,a,3.76),band(n+1,a,3.76),
          band(n+1,b,3.76),band(n,b,3.76)]);
        stripe(height-1.47,height-.65,accent);
        stripe(height-1.74,height-1.58,cream);
      }
      // The indicator rides on the flat between two standing seams.
      const gauge=(a,b,lo,hi,col,offset)=>{
        const p=(u,t)=>bin(u,t,-3.72*sin(PI*.4)-offset);
        near.face(col,[p(a,lo),p(b,lo),p(b,hi),p(a,hi)]);
      };
      const start=2.1,step=(height-4.28)/12,reading=3+(i+row+1)%8;
      gauge(-.3,.3,start-.14,start+12*step+.16,slate,.13);
      gauge(-.25,-.09,start,start+12*step,stone,.16);
      gauge(-.27,-.07,start,start+reading*step,0xe4a752,.19);
      for(let j=0;j<=12;j++)gauge(.005,j%3?.15:.25,start+j*step,start+j*step+.07,cream,.16);
      for(let k=1;k<height-.2;k+=3.47)for(let n=0;n<10;n++)
        yard.face(iron,[band(n,k),band(n+1,k),band(n+1,k+.18),band(n,k+.18)]);
      const ladder=(du,t)=>bin(-3.95,t,du);
      for(const k of sides)yard.face(iron,[ladder(k*.37,0),ladder(k*.44,0),
        ladder(k*.44,height+.4),ladder(k*.37,height+.4)]);
      for(const t of [1,height*.5,height-.3])yard.face(iron,
        [ladder(-.44,t),ladder(.44,t),bin(-3.45,t,.44),bin(-3.45,t,-.44)]);
      for(let t=.6;t<height;t+=.54)yard.face(slate,[ladder(-.37,t),ladder(.37,t),
        ladder(.37,t+.06),ladder(-.37,t+.06)]);
      // Radial standing seams run from the eave ring into a hooded roof vent.
      const seam=(n,R,rise=0)=>bin(R*cos(n*PI/5),height+2.4+rise-2.4*R/3.85,R*sin(n*PI/5));
      for(let n=0;n<10;n++){
        for(const k of sides)near.face(k<0?0x869195:iron,[seam(n,3.85,.08),
          seam(n+k*.04,3.85,-.04),seam(n+k*.04,.52,-.04),seam(n,.52,.08)]);
        near.face(iron,[band(n,height-.22),band(n+1,height-.22),band(n+1,height),band(n,height)]);
        // Return the lip of each tension hoop into the shell.
        const lip=(i,t)=>bin(3.7*cos(i*PI/5),t,3.7*sin(i*PI/5));
        for(let t=1.18;t<height-.02;t+=3.47)
          near.face(0x808884,[band(n,t),band(n+1,t),lip(n+1,t),lip(n,t)]);
        // Folded channels on the vertical joins between the steel sheets.
        for(const k of sides){
          const q=(t,r)=>bin(r*cos(n*PI/5)-k*.08*sin(n*PI/5),t,r*sin(n*PI/5)+k*.08*cos(n*PI/5));
          near.face(k<0?0x707974:0xc4c8c4,[q(-.3,3.68),band(n,-.3),band(n,height),q(height,3.68)]);
        }
      }
      drum(yard,bin,0,height+1.95,0,.59,.78,iron,.59,8,false);
      drum(yard,bin,0,height+2.73,0,.85,.42,0xb4b9b5,0,8);
      // Arc straps and three back rails enclose the upper ladder.
      const cage=(n,t)=>bin(-3.95-.73*sin(n*PI/6),t,.44*cos(n*PI/6));
      for(let t=height+.3;t>2.2;t-=1.55)for(let n=0;n<6;n++)
        near.face(iron,[cage(n,t),cage(n+1,t),cage(n+1,t+.09),cage(n,t+.09)]);
      for(const n of [1,3,5])near.face(slate,[cage(n,2.2),cage(n+.2,2.2),
        cage(n+.2,height+.39),cage(n,height+.39)]);
      // Unloading hatch on the opposite side, set into the folded shell.
      near.solid(bin,3.65,.18,0,.41,2.14,1.47,iron);
      near.solid(bin,3.89,.3,0,.12,1.91,1.26,0xb5aea0);
      for(const t of [.6,1.83])near.solid(bin,3.98,t,-.48,.09,.12,.55,slate);
      near.solid(bin,3.99,.94,.46,.13,.69,.09,iron);
      for(const k of sides){
        near.solid(bin,3.98,1.22+k*.32,.46,.15,.13,.35,slate);
        near.solid(bin,4.06,1.21+k*.32,.46,.06,.08,.09,stone);
        near.solid(bin,3.96,1.215+k*.615,-.68,.13,.26,.14,iron);
      }
      const cap=(u,w,d,lo,hi)=>{
        const [x,,z]=bin(u,0,0);
        return {x,z,dx:c,dz:s,w,d,bottom:base+lo,eaves:base+hi,rise:0};
      };
      binLot.crown=[cap(0,.65,.65,height+2.4,height+3.15),
        cap(-4.21,.47,.44,2.2,height+.4),cap(3.9,.16,.74,.18,2.32)];
      silo();
    }
    // Some porches face the forecourt and others open onto the lane
    // beside the barn. Rotate the damage envelope with the building.
    const cx=-29.5-1.5*cos(i*2.1),cz=-21+1.45*sin(i*3.7),inward=i%3!==1;
    const [qx,,qz]=P(cx,0,cz),dx=inward?-s:-c,dz=inward?c:-s;
    const doorX=inward?cx+6:cx,doorZ=inward?cz:cz+6;
    const [tx,,tz]=P(doorX,0,doorZ);
    const j=ground(tx,tz)+.25,H=frame(qx,j,qz,dx,dz);
    const width=12+i%4,eaves=i%3===1?3.5:6,peak=2.65+i%3*.36;
    const home=register(qx,qz,width,11,j+eaves,peak,dx,dz);
    const cottage=track(home,j-4,'house',[g,yard,near]);
    gable(g,H,0,-4,0,width,eaves+4,11,peak,[cream,0x984b41,0xb19972,0xd1ccb8][i%4],
      i%3===0?brick:slate,1);
    cottageTrim(near,H,width,eaves,peak,i);
    yard.solid(H,width*.29,eaves+peak-1,.65,.78,2.14,.89,0x725444,0,slate);
    yard.solid(H,0,-1.4,-6.15,2.63,1.44,1.38,stone);
    yard.solid(H,0,2.43,-6.23,3.02,.19,1.64,slate);
    for(const k of sides)yard.solid(H,k*1.14,0,-6.65,.13,2.44,.13,cream);
    const stack=width*.29,capY=eaves+peak+1.14;
    near.solid(H,stack,capY,.65,.98,.18,1.1,stone);
    for(const k of sides){
      const flue=stack+k*.21;
      near.solid(H,flue,capY+.18,.65,.31,.48,.36,brick,0,iron);
      near.solid(H,flue,capY+.58,.65,.38,.11,.43,0xa66148,0,0x272927);
      // Fascia, rain channel and offset downpipe at opposite corners.
      const end=k*(width/2-.28);
      near.solid(H,0,eaves-.39,k*6.04,width+1.1,.23,.18,cream);
      near.solid(H,0,eaves-.37,k*6.2,width+1.12,.16,.19,iron,0,slate);
      near.solid(H,end,eaves-.5,k*5.91,.14,.15,.75,iron);
      near.solid(H,end,-.45,k*5.59,.14,eaves,.15,slate);
      const cheek=k*(width/2+.03);
      near.solid(H,cheek,eaves+.32,0,.09,.95,1.17,glass);
      for(let n=0;n<4;n++)near.solid(H,cheek+k*.08,eaves+.38+n*.23,0,.15,.09,1.21,cream);
      for(const t of [.18,.92])near.solid(H,k*1.14,t,-6.08,.11,.12,1.16,cream);
      for(let n=0;n<4;n++)near.solid(H,k*1.14,.3,-5.69-n*.25,.065,.62,.065,cream);
    }
    const [sx,,sz]=H(stack,0,.65),[px,,pz]=H(0,0,-6.23);
    home.crown=[{x:sx,z:sz,dx,dz,w:.49,d:.55,bottom:j+capY-2.14,eaves:j+capY+.69,rise:0},
      {x:px,z:pz,dx,dz,w:1.51,d:.82,bottom:j+2.43,eaves:j+2.62,rise:0}];
    cottage();
    lane(.91,[doorX,doorZ],inward?[doorX+2,doorZ+1]:[doorX+1,doorZ+2],[west,-10]);
    if(i%2){
      const turn=i%4===1,u=turn?-30:-19-i%5,v=turn?20:24+sin(i)*2;
      const [a,,b]=P(u,0,v),level=ground(a,b)+.2,dx=turn?-s:c,dz=turn?c:s;
      const Q=frame(a,level,b,dx,dz),bays=turn?2:3,length=bays*6+1;
      const shell=register(a,b,length,10,level+4.1,2.2,dx,dz);
      const shed=track(shell,level-4,'barn',[g,yard,near]);
      gable(g,Q,0,-4,0,length,8.1,10,2.2,turn?0x807058:0x9c9787,turn?slate:0x704636,0);
      barnEnds(near,Q,length,10,4.1,2.2,i);
      farmMonitor(yard,Q,shell,0,6.3,length*.46,stone);
      for(const side of sides){
        yard.solid(Q,0,3.75,side*5.5,length+1,.19,.24,iron);
        yard.solid(Q,length/2-.14,-1,side*5.39,.19,4.82,.3,stone);
      }
      for(let k=0;k<bays;k++){
        const axis=(k-(bays-1)*.5)*6;
        const strip=(a,b,y,top,v,tint,type=0)=>near.face(tint,[Q(axis+a,y,v),Q(axis+b,y,v),
          Q(axis+b,top,v),Q(axis+a,top,v)],type);
        // High rear windows light the benches. Foam weather seals and
        // yellow guide marks run down either side of the loading door.
        strip(-2.43,2.43,2.02,3.49,5.063,cream);
        strip(-2.31,2.31,2.14,3.37,5.093,glass,8);
        for(const u of [-1.17,0,1.17])strip(u-.05,u+.05,2.14,3.37,5.13,iron);
        strip(-2.31,2.31,2.93,3.03,5.15,iron);
        strip(-2.28,2.28,.04,.19,-5.14,iron);
        for(const side of sides){
          strip(side*2.32,side*2.45,.15,1.31,-5.24,0xd4a044);
          for(const t of [.38,.81])strip(side*2.32,side*2.45,t,t+.19,-5.26,iron);
        }
        // Roller shutter with guide channels, hood and divided vision strip.
        for(const side of sides)yard.solid(Q,axis+side*2.36,-1.1,-5.09,.16,4.52,.22,iron);
        yard.solid(Q,axis,3.32,-5.18,4.98,.37,.47,stone,0,slate);
        yard.face(0x635f52,[Q(axis-2.3,-1.1,-5.08),Q(axis+2.3,-1.1,-5.08),
          Q(axis+2.3,3.35,-5.08),Q(axis-2.3,3.35,-5.08)],-4);
        for(const u of [-1.45,0,1.45])yard.face(glass,[Q(axis+u-.58,2,-5.12),
          Q(axis+u+.58,2,-5.12),Q(axis+u+.58,2.46,-5.12),Q(axis+u-.58,2.46,-5.12)],8);
      }
      shed();
      lane(1.36,[west,8],turn?[west,v-3]:[u,15],turn?[u+5,v-3]:[u,v-5]);
    }
    const grower=i%3===2||i===4;
    if(grower){
      const u=17+i%2*4,v=23+1.75*sin((i-2)*1.8);
      const [a,,b]=P(u,0,v),level=ground(a,b)-y+.34;
      const shell=register(a,b,18,7,y+level+2.7,1.3,c,s);
      const nursery=track(shell,y+level-3,'barn',[g,yard,near]);
      glasshouse(g,yard,near,P,u,level,v);
      const local=frame(a,y+level,b,c,s);
      for(const side of sides)farmMonitor(yard,local,shell,side*4.5,4,3.8,cream);
      const entrance=(v0,k)=>P(u-9.08,level+k,v+v0);
      yard.face(iron,[entrance(-.9,-1),entrance(.9,-1),entrance(.9,2.45),entrance(-.9,2.45)],-4);
      yard.solid(local,-9.11,2.45,0,.22,.14,3.8,cream);
      for(const side of sides){
        const panel=(t,h)=>local(-9.13,h,side*t);
        yard.face(0x547377,[panel(.07,.82),panel(.79,.82),panel(.79,2.28),panel(.07,2.28)],8);
        yard.solid(local,-9.16,.97,side*.13,.1,.39,.06,cream);
      }
      nursery();
      lane(1.12,[gate,v],[u-9,v]);
    }
    if(i%2===0||grower){
      const [a,,b]=P(i%3===2?24:-28,0,4*sin(i*1.6));
      tractor(yard,ground,register,a,b,r+.32*sin(i)+(i%3===2?PI:0),[0x7d9a42,0xb24026,0xb88a32][i%3]);
    }
    // Produce crates at the glasshouses. Hay and silage at the dairies.
    const n=grower?3:3+i%3;
    for(let j=0;j<n*2;j++){
      const [a,,b]=P(10+i%4+j%n*2.18,0,(grower?12:19+i%6)+floor(j/n)*2.14);
      const base=ground(a,b),bale=frame(a,base,b,c,s);
      const top=grower?(j%3===0?1.64:.92):1.63;
      const finish=track(register(a,b,grower?1.69:1.88,grower?1.23:1.88,base+top,0,c,s),
        base-.22,grower?'crate':'bale',[yard]);
      if(grower){
        yard.solid(bale,0,-.22,0,1.69,top+.22,1.23,0xa48258,0,0x6e7143);
        for(const k of sides){
          yard.solid(bale,0,top-.13,k*.61,1.72,.17,.085,0xc29f6f);
          for(const t of sides)yard.solid(bale,k*.79,-.22,t*.59,.14,top+.26,.13,0x886342);
        }
      }else{
        const wrapped=i%2,tint=wrapped?0xd3cfc0:0xdfbe70;
        // Net bands around compressed straw or overlapped silage film.
        const ring=(j,y,r)=>bale(r*cos(j*PI/4),y,r*sin(j*PI/4));
        for(let n=0;n<8;n++){
          for(const [lo,hi,colour] of [[-.19,.36,tint],[.36,.45,wrapped?cream:0x907346],
            [.45,1.19,tint],[1.19,1.28,wrapped?cream:0x907346],[1.28,1.53,tint]])
            yard.face(colour,[ring(n,lo,.94),ring(n+1,lo,.94),ring(n+1,hi,.94),ring(n,hi,.94)]);
          yard.face(wrapped?cream:0xe6c884,[ring(n,1.53,.94),ring(n+1,1.53,.94),
            ring(n+1,top,.81),ring(n,top,.81)]);
          yard.face(tint,[ring(n,top,.81),ring(n+1,top,.81),bale(0,top,0)]);
        }
      }
      finish();
    }
  }
}

// Dense strips of hawthorn run along selected field margins. Grade the
// two flanks independently, leaving open headlands and road crossings.
function hedge(yard,ground,previous,x,z,height,width){
  const top=[x,ground(x,z)+height,z];
  const lo=[x-width,ground(x-width,z)-.28,z],hi=[x+width,ground(x+width,z)-.28,z];
  if(previous&&previous.top[2]===z-5){
    yard.face(0x59673a,[previous.lo,lo,top,previous.top],4);
    yard.face(0x505e33,[previous.hi,hi,top,previous.top],4);
  }
  return {lo,hi,top};
}
// Farm strips are draped by the landscape shader itself. Leave small
// unploughed gaps where parcels meet and keep crops off rock faces.
export function plantCrops(data,width,ground,trees,zone){
  let seed=328131;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const parcels=[[685,-4930,2425,-2975,.96,-.28],[1840,5190,2460,6710,.991,.134]];
  for(const [x,z,r] of farms.slice(4)){
    const w=x>3000&&z<0&&z>-4000?230:320;
    parcels.push([x-w,z-w,x+w,z+w,cos(r),sin(r)]);
  }
  for(const [field,[x0,z0,x1,z1,c,s]] of parcels.entries()){
    const remote=field>1,cx=(x0+x1)*.5,cz=(z0+z1)*.5;
    const yard=zone(croftDetail(cx,cz))[1],edges=new Map(),orchard=new Map();
    const w=remote?117+field%3*23:193,depth=remote?99+field%4*17:157;
    for(let z=z0+2.5;z<z1;z+=5)for(let x=x0+2.5;x<x1;x+=5){
      const n=2*(floor((z+11800)*.2)*width+floor((x+4100)*.2));
      if(data[n]>14||remote&&hypot(x-cx,z-cz)>(x1-x0)*(.44+.04*sin(x*.024+z*.016)))continue;
      const y=ground(x,z);
      if(y<19||y>(remote?270:154)||hypot(y-ground(x+18,z),y-ground(x,z+18))>(remote?4.3:3.65))continue;
      const a=c*x+s*z+13*sin(z*.012),b=c*z-s*x+22*sin(x*.009);
      const i=floor(a/w),d=depth*(.84+.061*((i*i+3*field)%7)),v=b+i*85;
      const j=floor(v/d),u=a-i*w,t=v-j*d;
      const crop=((i*7+j*13+i*j*19)%11+11)%11;
      if(crop===10||u<5||t<5)continue;
      const value=[27,51,39,63,39,27,63,51,27,51][crop];
      data[n]=value;
      if(u<5+5*c&&crop%3!==1&&t>16&&t<d-9){
        const px=x+(7.5-u)/c+.68*(rand()-.5),size=1.64+rand()*.75;
        edges.set(i,hedge(yard,ground,edges.get(i),px,z,size,1.22+rand()*.54));
      }
      if(crop===5&&u>12&&t>11&&t<d-6&&u<w-6&&u%14<6&&t%12<6){
        // Orchard rows follow the parcel axes instead of the map grid.
        const cell=[i,j,floor(u/14),floor(t/12)].join('/');
        if(orchard.has(cell))continue;
        const du=3-u%14,dv=3-t%12,px=x+c*du-s*dv,pz=z+s*du+c*dv;
        const h=4.12+rand()*1.32;
        orchard.set(cell,[px,ground(px,pz),pz,h,h*.93,rand()]);
      }else if(u<10&&t>11&&rand()<.25){
        const h=5.8+rand()*6.1;
        trees.push([x,y,z,h,h*.6,rand()]);
      }else if(value===39&&t>11&&rand()<.0052){
        const P=frame(x,y,z,c,s);
        drum(yard,P,0,-.13,0,.86,1.7,0xd3b877,.86,7);
      }
    }
    // Cropping can stop partway through a row on rocky slopes. Require
    // a full crown's clearance from the woodland and tracks next door.
    for(const tree of orchard.values()){
      const [x,,z]=tree;
      if(sides.every(i=>sides.every(j=>data[2*(floor((z+11800+3*j)*.2)*width+
          floor((x+4100+3*i)*.2))]===27)))trees.push(tree);
    }
  }
}
// The deck gently arches out of the two abutments. Geometry, vehicles and
// collision all use the same local distance and height along this axis.
const length=hypot(1500,1100),c=1500/length,s=1100/length,gate=length*.225;
const bridge=frame(1100,0,-7550,c,s);
const deck=u=>119.22+5*u/length+68*u*(length-u)/(length*length);
// Projecting the oblique seat back from world space can put one lane a
// fraction of a millimetre outside the first bay. Share its station across
// the projectile, aircraft and swept collision tests.
function bridgeStation(x,z){
  const u=c*x+s*z;
  return abs(u)<.0005?0:abs(length-u)<.0005?length:u;
}
let skala,detachBridge,detachSpan;
export function openBridge(u,time){
  const part=skala?.at(u);
  return !part||part.at===Infinity||(time===undefined?!part.down:time<part.at);
}
function cable(u){
  const q=min(u,length-u);
  return deck(u)+(q<gate?3+181*(q/gate)**1.54:16+168*((q-length*.5)/(gate-length*.5))**2);
}
function strikes(x,y,z,r,time){
  const a=x-1100,b=z+7550;
  const u=bridgeStation(a,b),v=abs(c*b-s*a);
  if(u<-r||u>length+r||v>20+r||!openBridge(u,time))return false;
  const h=y-deck(u),q=min(u,length-u);
  if(v<12.6+r&&h>=-5.3-r&&h<=1.26+r)return true;
  if(q<=4.9+r&&abs(v-14.03)<1.47+r&&h>=-10-r&&h<=5.24+r)return true;
  if(abs(q-gate)<5.4+r&&h<190+r){
    if(h< -5.3+r||abs(h-67)<3.2+r||abs(h-174)<4+r||abs(v-14.5)<3.66+r)return true;
  }
  if(h<0&&v<12+r&&(q<14||abs(q-151)<4.5+r||abs(q-286)<4.5+r))return true;
  if(abs(v-13.62)<1.51+r&&h>0&&y<cable(u)+r+1.5){
    return y>cable(u)-2.5-r||abs(u-Math.round(u*96/length)*length/96)<.45+r;
  }
  return false;
}
export function crossingHit(f){
  const {x,y,z}=f.pos;
  if(y>332)return false;
  if(strikes(x,y,z,1.85))return true;
  for(const sign of sides){
    const d=sign>0?7.2:-5.8,k=sign*4.8,a=f.forward,b=f.right;
    if(strikes(x+d*a.x,y+d*a.y,z+d*a.z,.8)||strikes(x+k*b.x,y+k*b.y,z+k*b.z,.62))return true;
  }
  return false;
}
// Clip to the span before sweeping the narrow cable and hanger profiles.
function traceSkala(a,b){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  let near=0,far=1;
  function clip(start,rate,lo,hi){
    if(abs(rate)<1e-9)return start>=lo&&start<=hi;
    const p=(lo-start)/rate,q=(hi-start)/rate;
    near=max(near,min(p,q));far=min(far,max(p,q));
    return near<=far;
  }
  const u=a.x-1100,v=a.z+7550;
  if(!clip(c*u+s*v,c*x+s*z,-1,length+1)||!clip(c*v-s*u,c*z-s*x,-25,25)||
     !clip(a.y,y,0,334))return null;
  const n=max(1,Math.ceil((far-near)*hypot(x,y,z)/.48));
  const test=t=>strikes(a.x+x*t,a.y+y*t,a.z+z*t,.18);
  for(let j=0;j<=n;j++){
    let hi=near+(far-near)*j/n;
    if(!test(hi))continue;
    let lo=max(near,hi-(far-near)/n);
    for(let i=0;i<7;i++){
      const t=(lo+hi)/2;
      if(test(t))hi=t;else lo=t;
    }
    const p=new T.Vector3().lerpVectors(a,b,hi);
    p.kind='bridge';return p;
  }
  return null;
}
// Keep the roadway and cables in each bay's sloped frame, otherwise
// a box enclosing a rising cable would fill the gap beneath it.
function sweepSpan(span){
  const start=new T.Vector3(),end=new T.Vector3();
  function local(out,p){
    const x=p.x-1100,z=p.z+7550;
    out.set(bridgeStation(x,z),p.y,c*z-s*x);
  }
  return (a,b,r,jet,broad,flight)=>{
    local(start,a);local(end,b);
    if(boxHit(start,end,r,-7,-32,-25,length+7,333,25)===Infinity)return Infinity;
    const left=span.at(min(start.x,end.x)-r-13).i,right=span.at(max(start.x,end.x)+r+13).i;
    let first=Infinity;
    for(let i=left;i<=right;i++){
      const piece=span.pieces[i];
      if(piece.down)continue;
      for(const h of piece.shapes){
        if(h.road&&jet&&!broad&&flight?.gear>=.96&&flight.pos.y>h.y1+h.slope*(end.x-h.x0)+.65)continue;
        start.y=a.y-h.slope*(start.x-h.x0);
        end.y=b.y-h.slope*(end.x-h.x0);
        first=min(first,boxHit(start,end,r,h.x0,h.y0-r*h.extra,h.z0,h.x1,h.y1+r*h.extra,h.z1));
      }
    }
    return first;
  };
}
function crossing({zone,poles}){
  const [g,rail,local]=zone('Skala Bridge');
  const rust=0xb24e33,steel=0x646966,P=bridge;
  let shapes;
  function volume(x0,x1,y0,y1,z0,z1,slope=0){
    shapes.push({x0,x1,y0,y1,z0,z1,slope,extra:hypot(1,slope)-1});
  }
  function beam(layer,x,z,w,y,d,h,tint,finish=0,omit=0){
    layer.solid(P,x,y,z,w,h,d,tint,finish,tint,0,finish,omit);
    volume(x-w/2,x+w/2,y,y+h,z-d/2,z+d/2);
  }
  // Use faces for the small steelwork so the sweep still visits only
  // the load-bearing members underneath.
  const oxide=0x7b3224,primer=0xcc6545,alloy=0xafb3ae;
  function rib(layer,F,x,y,u,v,w,color){
    const scale=.5*w/hypot(v-y,u-x),dx=(v-y)*scale,dy=(x-u)*scale;
    layer.face(color,[F(x+dx,y+dy),F(u+dx,v+dy),F(u-dx,v-dy),F(x-dx,y-dy)],7);
  }
  detachBridge?.();
  skala?.reset();
  skala=breakableSpan(0,length,96,deck,0,[1100,-7550,c,s]);
  detachSpan?.();
  detachSpan=registerSolids('bridge',sweepSpan(skala));
  const layers=[g,rail,local];
  function begin(u,pier=false){
    shapes=skala.at(u).shapes??=[];
    const marks=layers.map(layer=>layer.cursor),light=poles.length;
    return ()=>{
      const piece=skala.at(u),first=piece.parts.length;
      layers.forEach((layer,i)=>layer.mark(piece,marks[i]));
      for(let i=first;i<piece.parts.length;i++)Object.assign(piece.parts[i],{span:true,pier});
      for(let i=light;i<poles.length;i++)piece.lamps.push([poles[i],poles[i][1]]);
    };
  }
  for(const end of sides){
    const u=end<0?gate:length-gate,b=deck(u);
    const point=q=>end<0?q:length-q;
    for(const n of [0,151,286]){
      const x=point(n),a=deck(x),finish=begin(x,true);
      for(const k of sides){
        beam(g,x,k*7,9,-13,5.8,a+5,stone,13,16);
        beam(g,x,k*7,11,-10,7.1,18,steel,13);
        beam(g,x,k*7,12,a-16,6.1,7,stone,13,16);
        // Bearing plinth, rubber pad and sliding plate above each pier cap.
        beam(g,x,k*7,4,a-6.55,3,1.25,iron);
        local.solid(P,x,a-6.55,k*7,5,.56,4,0xaaa89d);
        local.solid(P,x,a-5.58,k*7,4.5,.28,3.5,steel);
        if(n){
          // Concrete haunches spread the deck load into each column.
          // A darker plinth at the tide line carries a reflective fender.
          for(const dir of sides){
            const foot=(w,y)=>P(x+dir*4.55,y,k*(7+w));
            rail.face(0x858681,[foot(-2.9,a-19),foot(2.9,a-19),
              foot(5.25,a-11.8),foot(-5.25,a-11.8)],13,2);
            const edge=(w,y)=>P(x+dir*5.53,y,k*(7+w));
            rail.face(iron,[edge(-3.55,1.1),edge(3.55,1.1),edge(3.55,5),edge(-3.55,5)]);
            // Mineral deposits at the waterline and tapered rust runs below
            // the steel cap. Both follow the pier when its bay breaks away.
            rail.face(0x545b51,[edge(-3.55,-.3),edge(3.55,-.3),edge(3.55,1.1),edge(-3.55,1.1)],13);
            const shaft=(w,h)=>P(x+dir*4.53,h,k*(7+w));
            for(const t of sides){
              const w=2.17*t;
              rail.face(0x7d6754,[shaft(w-.37,a-16),shaft(w+.37,a-16),
                shaft(w+.08,a-24-t*2),shaft(w-.11,a-28+t*3)],13);
            }
            for(const d of [-2,0,2]){
              const chevron=(w,y)=>P(x+dir*5.58,y,k*(7+w));
              rib(local,chevron,d-.84,1.37,d+.84,4.73,.63,0xe7ac40);
            }
          }
        }else{
          // Both main cables disappear into bolted saddles. Keep the
          // anchor cheeks and retaining walls entirely outside the road.
          const wall=(q,h,w)=>P(point(q),a+h,k*w);
          beam(g,point(1.7),k*14.03,6.4,a-10,2.94,14.36,stone);
          rail.solid(wall,1.7,4.36,14.03,6.55,.29,3.08,alloy);
          rail.solid(wall,3.6,3.07,13.62,1.81,2.07,2.1,oxide);
          for(const d of [-.64,0,.64])
            local.solid(wall,3.6+d,3.22,13.62,.17,2.02,2.24,alloy);
          const cheek=(q,y)=>wall(q,y,15.54);
          for(const d of [-.95,1.7,4.35])rib(local,cheek,d,-9,d,4.36,.16,steel);
        }
      }
      if(n)beam(g,x,0,9,a*.47,15,3.58,stone,13);
      beam(g,x,0,13,a-11.8,25,5.25,stone,13);
      finish();
    }
    const finish=begin(u,true);
    beam(g,u,0,26,-31,49,39,steel,13);
    beam(g,u,0,22,7,45,4,stone,13);
    for(const k of sides){
      const z=k*14.5;
      beam(g,u,z,11,9,7.3,b+179,rust,7,16);
      beam(g,u,z,13,9,10,b-10,stone,13);
      beam(g,u,z,12,b+186,8,4,cream);
      for(const i of sides){
        beam(rail,u+i*5.6,z,1.33,b,5,185,0x973824);
        for(const j of sides)beam(g,u+i*5.45,z+j*3.42,1.14,b,1.23,186,0x9d3d25);
        beam(g,u+i*6.6,z, .86,13,5.07,b-14,0x737671);
      }
      for(let j=0;j<7;j++)beam(rail,u,z,13.31,b+j*26,8.14,1.16,0x8a3423);
      // Riveted shear panels between horizontal bands and inspection
      // galleries on the outward face of each tower.
      for(let j=0;j<7;j++){
        const y=b+j*26+1.16;
        for(const sign of sides){
          const side=(x,h)=>P(u+x,y+h,z+k*(3.73+sign*.03));
          rib(rail,side,sign*4.6,0,-sign*4.6,24.84,1.14,oxide);
          const seam=(x,h)=>P(u+x,y+h,z+k*(3.83+sign*.03));
          rib(local,seam,sign*4.6,0,-sign*4.6,24.84,.28,primer);
          for(const top of [0,24.84]){
            const corner=(x,h)=>P(u+x*sign,y+top+(top?-h:h),z+k*3.92);
            local.face(primer,[corner(4.9,0),corner(2,0),corner(4.9,6)]);
            for(const d of [1,2.3,3.6]){
              const stud=(x,h)=>P(u+x*sign,y+top+(top?-h:h),z+k*3.96);
              rib(local,stud,4.14,d,4.5,d,.32,steel);
            }
          }
        }
        // Ladder brackets wrap back into the horizontal tower bands.
        const ladder=(x,h)=>P(u+x,y+h,z+k*4.46);
        for(const sign of sides){
          rib(local,ladder,sign*.57,-1.16,sign*.57,24.84,.14,iron);
          local.solid(P,u+sign*.57,y-.64,z+k*4.26,.19,.18,.58,steel);
        }
        for(let r=0;r<35;r++)rib(local,ladder,-.56,r*.74-.72,.56,r*.74-.72,.09,alloy);
      }
      for(const y of [b+70,b+178]){
        local.solid(P,u,y,z+k*4.5,12,.32,2,steel);
        for(const d of [-5.9,0,5.9])local.solid(P,u+d,y+.32,z+k*5.4,.18,1.2,.18,iron);
        local.solid(P,u,y+1.5,z+k*5.4,12,.15,.18,cream);
      }
      beam(rail,u,z,1.3,b+190,1.3,2,0xff3212,9);
      poles.push(P(u,b+192,z));
    }
    // Keep the transfer beam below the box girder even at its downhill
    // edge. No pier cap or decorative flashing may cut through a lane.
    for(const k of sides){
      beam(g,u,k*7,4.2,b-5.96,4.1,.74,iron);
      rail.solid(P,u,b-5.63,k*7,4.5,.17,4.34,alloy);
    }
    for(const [offset,h,tint] of [[-14.96,9,steel],[64,6,rust],[170,8,rust]]){
      beam(g,u,0,10,b+offset,29,h,tint);
      beam(rail,u,0,11,b+h+offset-.22,31,.54,cream);
      for(const j of sides){
        const web=(w,y)=>P(u+j*5.06,b+offset+y,w);
        for(const k of sides){
          g.face(tint,[web(k*11.5,0),web(k*4.3,0),web(k*11.5,-8.67)]);
          rib(rail,web,k*4.3,.16,k*11.5,-8.51,.54,offset<0?iron:primer);
        }
        for(let i=0;i<4;i++){
          const z=-10.8+5.4*i;
          rib(rail,web,z,.25,z+5.4,h-.25,.54,offset<0?iron:oxide);
          rib(rail,web,z,h-.25,z+5.4,.25,.54,offset<0?iron:oxide);
          rib(local,web,z,0,z,h,.26,alloy);
        }
      }
    }
    finish();
  }
  // Follow the exact saddle at both towers, even though the tower station
  // falls between the evenly spaced suspenders. Both pieces stay with the
  // same breakable bay. The collision slope follows each segment.
  const cableRing=[[.85,0],[.59,.63],[0,.89],[-.58,.63],[-.82,0],[-.58,-.63],[0,-.89],[.59,-.63]];
  function suspension(u,v,z){
    const a=cable(u),b=cable(v);
    volume(u,v,a-.82,a+.85,z-.89,z+.89,(b-a)/(v-u));
    for(let i=0;i<cableRing.length;i++){
      const [h,r]=cableRing[i],[j,t]=cableRing[(i+1)%8];
      const tint=i===0||i===7?primer:i===3||i===4?oxide:rust;
      g.face(tint,[P(u,a+h,z+r),P(v,b+h,z+r),P(v,b+j,z+t),P(u,a+j,z+t)]);
    }
  }
  for(let i=0;i<96;i++){
    const u=i/96*length,v=(i+1)/96*length,h=deck(u),j=deck(v);
    const finish=begin((u+v)/2);
    const band=(layer,y,z,w,l,tint,entry=y,exit=y)=>{
      volume(u,v,h+entry-l,h+entry,z-w,z+w,(j-h+exit-entry)/(v-u));
      const a=P(u,h+entry,z-w),b=P(v,j+exit,z-w),d=P(v,j+exit,z+w),e=P(u,h+entry,z+w);
      const A=P(u,h+y-l,z-w),B=P(v,j+y-l,z-w),D=P(v,j+y-l,z+w),E=P(u,h+y-l,z+w);
      // Use the same physical UVs and weathered road material as the
      // approaches. The shoulder line stays at 10.35 m across each joint.
      if(y===0){
        shapes.at(-1).road=true;
        const road=layer.cursor;
        layer.face(tint,[a,e,d,b],6.38,2*w,u,v);
        layer.markRoad(road,true,skala.at((u+v)/2));
      }
      else layer.face(tint,[a,b,d,e]);
      const finish=y>=0?13:0;
      layer.face(tint,[a,b,B,A],finish);layer.face(tint,[e,d,D,E],finish);
      if(l>1)layer.face(iron,[A,B,D,E]);
    };
    band(g,0,0,12.45,5.3,0x535351);
    // Close both fracture faces just inside the bay. The box girder's
    // diaphragms become visible when adjacent sections twist apart.
    for(const side of sides){
      const x=side<0?u+.025:v-.025,y=side<0?h:j;
      const end=(z,d)=>P(x,y-d,z);
      rail.face(steel,[end(-12.45,0),end(12.45,0),end(12.45,5.3),end(-12.45,5.3)]);
      local.solid(P,x-side*.16,y-5.49,0,.36,.25,24.5,steel,0,steel,0,0,16);
      for(const z of [-9,-3,3,9]){
        const cell=(w,d)=>P(x+side*.012,y-d,z+w);
        local.face(iron,[cell(-2.65,.55),cell(2.65,.55),cell(2.65,4.86),cell(-2.65,4.86)]);
      }
    }
    // Run the median down to a flush nose at each abutment. No exposed
    // box ends or floating stripes where the approach splits in two.
    band(g,.78,0,.46,1,0xb4aea3,i===0?0:.78,i===95?0:.78);
    for(const k of sides){
      band(g,1.05,k*12.15,.45,1.42,cream);
      band(rail,-4.62,k*12.65,.36,.59,steel);
      const z=k*13.62,a=cable(u);
      const saddle=u<gate?gate:length-gate;
      if(u<saddle&&saddle<v){
        suspension(u,saddle,z);suspension(saddle,v,z);
      }else suspension(u,v,z);
      const p=(q,y,s)=>P(q,y,z+s);
      // Cable clamps and socket fairings share the suspender's damage
      // record. Decorative steelwork adds no extra sweep volumes.
      if(i){
        volume(u-.29,u+.29,h-2,a,z-.29,z+.29);
        g.face(iron,[p(u-.29,h-2,0),p(u+.29,h-2,0),p(u+.29,a,0),p(u-.29,a,0)]);
        g.face(steel,[p(u,h-2,-.29),p(u,h-2,.29),p(u,a,.29),p(u,a,-.29)]);
        rail.solid(P,u,a-1.04,z,1.2,2.08,1.96,0x863825);
        local.solid(P,u,a-1.87,z,.78,.9,.78,steel);
        local.solid(P,u,h-1.75,z,.76,1.6,.76,0x994730);
        const clamp=(x,y)=>p(u+x,a+y,k*.99);
        for(const dir of sides)rib(local,clamp,dir*.41,-1,dir*.41,1,.17,alloy);
        const sleeve=(x,y)=>p(u+x,h+y,k*.4);
        for(const d of [-1.47,-.46])rib(local,sleeve,-.45,d,.45,d,.21,alloy);
      }
      const deckPoint=(t,d,w)=>P(u+(v-u)*t,h+(j-h)*t+d,k*w);
      // Sway bracing under the slab, fascia stiffeners and a handrail
      // carried by the existing parapet posts.
      local.face(steel,[deckPoint(0,-5.36,12),deckPoint(0,-5.36,11.22),
        deckPoint(1,-5.36,-12),deckPoint(1,-5.36,-11.22)]);
      const span=v-u;
      const fascia=(d,y)=>deckPoint(d/span,y,12.78);
      rib(rail,fascia,0,-.45,span,-.45,.26,alloy);
      rib(rail,fascia,0,-.81,span,-4.21,.43,0x69767d);
      for(const t of [0,.5]){
        const post=(x,y)=>deckPoint(t+x/span,y,12.8);
        rib(local,post,0,-4.62,0,-.37,.43,0x889196);
        const gusset=(x,y)=>deckPoint(t+x/span,y,12.82);
        for(const d of [-4.32,-.68]){
          rib(local,gusset,-.52,d,.52,d,.64,steel);
          const bolt=(x,y)=>deckPoint(t+x/span,y,12.86);
          rib(local,bolt,-.08,d,.08,d,.16,alloy);
        }
      }
      const balustrade=(x,y)=>deckPoint(x/span,y,12.42);
      for(const y of [1.38,1.81])rib(local,balustrade,0,y,span,y,.14,steel);
      for(let r=1;r<5;r++)rib(local,balustrade,r*span/5,1.05,r*span/5,1.83,.12,alloy);
      beam(rail,u,12.94*k,.64,h-3.2,2.36,1.5,steel);
      volume(u,v,h-4.5,h-3.69,k*12.72-.02,k*12.72+.02,(j-h+3.54)/(v-u));
      rail.face(0x788287,[P(u,h-4.5,k*12.72),P(u,h-3.69,k*12.72),P(v,j-.26,k*12.72),P(v,j-.96,k*12.72)]);
      // At the larger bearing joints fit steel lips around the expansion
      // teeth in the road material. Each lip stays on its own slab.
      const paving=(x,w)=>deckPoint(x/span,.027,w);
      if(i%4===0)rib(local,paving,.19,.46,.19,11.7,.075,alloy);
      if(i%4===3)rib(local,paving,span-.19,.46,span-.19,11.7,.075,alloy);
      beam(rail,u,k*12.42,.35,h+.76,.35,1.08,steel);
      beam(rail,u,k*12.42,.42,h+1.78,.36,.14,cream);
      if(i===0||i===95){
        const t=i===0?0:1;
        const lip=(w,y)=>deckPoint(t,y,w);
        g.face(cream,[lip(11.7,0),lip(12.6,0),lip(12.6,1.05),lip(11.7,1.05)]);
        if(t){
          beam(rail,v,k*12.42,.35,j+.76,.35,1.08,steel);
          beam(rail,v,k*12.42,.42,j+1.78,.36,.14,cream);
        }
      }
      if(i%2===0){
        beam(local,u,k*11.09,.52,h,1.4,.18,0x676961);
        const drain=(x,w)=>deckPoint(x/span,.19,w);
        for(const w of [10.62,10.86,11.1,11.34,11.58])rib(local,drain,-.19,w,.19,w,.1,iron);
        beam(rail,u,k*9.3,1.36,h-5.81,5.5,.78,steel);
      }
      if(i%3===1){
        beam(rail,u,k*11.84,.28,h, .28,9.5,steel);
        beam(rail,u,k*10.8,.4,h+9.35,2.56,.26,stone);
        const arm=(w,y)=>deckPoint(0,y,w);
        rib(local,arm,11.84,8.33,10.28,9.35,.145,steel);
        local.solid(P,u,h+9.22,k*9.91,.54,.15,.97,0xffda89,10);
        poles.push(P(u,h+9.32,9.7*k));
      }
    }
    finish();
  }
  detachBridge=onStrike({
    trace:traceSkala,reset:skala.reset,
    strike(p,radius,time,store,report){
      const u=(p.x-1100)*c+(p.z+7550)*s;
      if(store==='bombNova')return skala.wave(u,p.y,(p.z+7550)*c-(p.x-1100)*s,radius,time,report,'bridge');
      if(!strikes(p.x,p.y,p.z,radius,time))return 0;
      const tower=abs(min(u,length-u)-gate)<radius+6;
      return skala.strike(u,radius*(tower?2.9:1.57),time,report,'bridge');
    }
  });
}
export function bridgeTraffic(scene,batch,mat,chassis,damage){
  const mesh=new T.InstancedMesh(chassis(batch),mat,36);
  mesh.name='Skala traffic';mesh.frustumCulled=false;
  const prepare=vehicleView(mesh,4.3,210);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const surface=(p,time)=>openBridge((p.x-1100)*c+(p.z+7550)*s,time)?p.y:null;
  const bounds=new T.Box3().setFromPoints(span.map(([x,z])=>new T.Vector3(x,0,z))).expandByScalar(8);
  bounds.min.y=-Infinity;bounds.max.y=Infinity;
  const cars=Array.from({length:36},(_,i)=>({
    body:damage.body('car',1.82,1.52,4.42,
      (time,matrix,area)=>area.intersectsBox(bounds)&&place(i,time,matrix,true),surface),
    color:new T.Color([cream,0x2e393c,0xb6513a,iron,0xa9b6c3,0x637765,slate][i%7])
  }));
  scene.add(mesh);
  const m=new T.Object3D();
  // A vehicle lost with a bay cannot reappear on the far lip. Reconstruct
  // its crossing times from the route so seeking backwards needs no cache.
  const failed=[];
  function place(i,time,matrix,impact=false){
    const k=i%2?1:-1,inner=i%4<2;
    const speed=inner?22:16;
    const u=((k*speed*time/length+i/36+.067*sin(i*47))%1+1)%1*length;
    // The bridge receives a blast first. Cars on bays lost to this very
    // blast were still on the deck at impact. Earlier gaps block the route
    // even if no frame has drawn the collapse yet.
    if(impact?skala.at(u).at<time:!openBridge(u,time))return false;
    for(const bay of impact?skala.pieces:failed){
      if(impact&&bay.at>=time)continue;
      const distance=k*(u-bay.u)-bay.width*.5;
      if(distance>=0&&time-distance/speed>=bay.at)return false;
    }
    const v=k*(inner?3:7.9);
    m.position.set(1100+u*c-v*s,deck(u)+.07,-7550+u*s+v*c);
    m.rotation.set(k*(5+68*(1-2*u/length))/length,Math.atan2(-c*k,-s*k),0,'YXZ');
    m.scale.set(1,i%7?1:1.47,i%7?1:1.42);
    m.updateMatrix();matrix.copy(m.matrix);
    return true;
  }
  return (camera,time)=>{
    skala.update(time);
    failed.length=0;
    for(const bay of skala.pieces)if(bay.down)failed.push(bay);
    const {x,y,z}=camera.position;
    mesh.visible=hypot(x-1850,y-137,z+7000)<(mat.uniforms.quality.value?3650:2310);
    mesh.count=0;
    for(let i=0;i<36;i++){
      const {body,color}=cars[i];
      body.ready=time<body.hit&&place(i,time,body.matrix);
      if(!body.ready)continue;
      if(mesh.visible){
        mesh.setMatrixAt(mesh.count,body.matrix);
        mesh.setColorAt(mesh.count++,color);
      }
    }
    if(mesh.visible&&mesh.count){
      prepare(camera);
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  };
}
// Work in each wall's own plane. Sheet metal and glazing need one face,
// and a sill only needs its projecting surfaces, never a buried back.
function wallTrim(layer,F){
  function panel(x,y,w,h,color,d=.05,kind=0){
    const a=x-w/2,b=x+w/2;
    layer.face(color,[F(a,y,d),F(b,y,d),F(b,y+h,d),F(a,y+h,d)],kind);
  }
  function sill(x,y,w,h,color,d=.25){
    const a=x-w/2,b=x+w/2,top=y+h;
    panel(x,y,w,h,color,d);
    layer.face(color,[F(a,top,0),F(b,top,0),F(b,top,d),F(a,top,d)]);
    for(const u of [a,b])
      layer.face(color,[F(u,y,0),F(u,y,d),F(u,top,d),F(u,top,0)]);
  }
  function grille(x,y,w,h,n,color){
    panel(x,y,w,h,0x242d31);
    const a=x-w*.47,b=x+w*.47,pitch=h/n;
    for(let j=0;j<n;j++){
      const t=y+j*pitch;
      layer.face(color,[F(a,t,.18),F(b,t,.18),F(b,t+pitch*.76,.06),F(a,t+pitch*.76,.06)]);
    }
  }
  return {panel,sill,grille};
}
function oldQuay({zone,register,ground,stamp,gardenTrees}){
  const layers=zone('West ridge'),[g,detail,near]=layers;
  const y=ground(850,-1845)+2.67,P=frame(850,y,-1845);
  stamp(850,-1845,42,164);
  // A deep retaining wall on the downhill side, a level loading court
  // uphill. The carriage entrance meets the lane between 785 and 960.
  g.solid(P,0,-7,0,64,7,55,0x736f66,13,0xa39e92,0,13);
  const ashlar=0xb99d7d,limestone=0xd6c4a3,rust=0x783e30,bronze=0x493e34;
  const brass=0xc39751,verdigris=0x37645d;
  // Retaining wall, parapet and paving borders stop at the stair opening.
  for(const [a,b] of [[-32,-2.05],[6.05,32]]){
    const m=(a+b)/2,w=b-a;
    detail.solid(P,m,-.32,27.28,w,.97,.62,0x887e6f,13);
    detail.solid(P,m,.65,27.28,w,.17,.82,limestone);
    for(let h=-5.8;h<-.4;h+=1.04)
      near.face(h< -3?0x67655c:0x837c70,[P(a,h,27.53),P(b,h,27.53),P(b,h+.98,27.53),P(a,h+.98,27.53)],13,w/6,0,1,h%2);
    for(let j=0;j<=5;j++){
      const u=a+.52+(w-1.04)*j/5;
      detail.solid(P,u,-7,27.42,.85,7.9,1.09,0x978d7d,13);
      detail.solid(P,u,.9,27.42,.99,.23,1.21,limestone);
      if(j===0||j===5){
        near.solid(P,u,1.13,27.42,.49,.72,.49,0xffda99,9);
        near.solid(P,u,1.85,27.42,.68,.17,.68,iron);
      }
    }
    near.solid(P,m,-.02,26.28,w,.17,.23,stone);
  }
  for(const i of sides){
    detail.solid(P,i*31.58,-.36,0,.62,1,54,0x887e6f,13);
    detail.solid(P,i*31.58,.64,0,.82,.17,54,limestone);
    for(const h of [0,.18])near.solid(P,2+i*(3.74+h),-.014,23.39,.13,.054,8.22,bronze);
    for(let j=0;j<7;j++){
      const u=2+i*(7.2+j*3.2);
      near.solid(P,u,-.01,23,.067,.04,7.86,0x746e61);
    }
  }
  // Radial bands share a local facade plane with dials and gable windows.
  const band=(layer,F,r,R,depth,col,n=24,back=depth,finish=0)=>{
    const p=(j,s,d)=>F(s*cos(j*2*PI/n),s*sin(j*2*PI/n),d);
    for(let j=0;j<n;j++){
      const a=p(j,R,depth),b=p(j+1,R,depth);
      layer.face(col,r?[a,b,p(j+1,r,back),p(j,r,back)]:[a,b,F(0,0,back)],finish);
    }
  };
  const drive=(a,v)=>{
    const p=P(2+a,0,-v);
    p[1]=v===27.5?y+.05:ground(p[0],p[2])+.13;
    return p;
  };
  for(let v=27.5;v<49.5;v+=4){
    const end=min(49.5,v+4),w=end===49.5?5.7:3.8;
    detail.face(0x8c887e,[drive(-3.8,v),drive(3.8,v),drive(w,end),drive(-w,end)],13,2);
    for(const side of sides){
      const a=drive(side*3.8,v),b=drive(side*w,end);
      detail.face(0x797568,[a,b,[b[0],b[1]-1,b[2]],[a[0],a[1]-1,a[2]]],13);
    }
    stamp(852,-1845-v,7,164);
  }
  // On the steep side, three stair flights connect the public entrance
  // to the lower pavement. Match the last landing to the oblique curb.
  const rise=(y-ground(852,-1793.1)-.2)/39;
  for(let i=0;i<3;i++){
    const start=27.5+8*i,top=-13*i*rise;
    stamp(852,-1845+start+4,9,157);
    for(let j=0;j<13;j++)
      detail.solid(P,2,-8,start+.45*(j+.5),7.8,8+top-(j+1)*rise,.45,stone,13,0xb5afa0);
    for(const side of sides){
      const u=2+side*3.73;
      const rail=(j,h)=>P(u,top+h-j*rise,start+.45*j);
      detail.face(iron,[rail(0,.94),rail(13,.94),rail(13,1.1),rail(0,1.1)]);
      for(const j of [0,6,13])near.solid(P,u,top-j*rise-.21,start+.45*j,.11,1.25,.11,iron);
    }
    if(i<2)detail.solid(P,2,-8,start+6.925,7.8,8+top-13*rise,2.15,stone,13,0xaba698);
  }
  const foot=(a,d)=>{
    const p=P(2+a,0,d?51.95+.21*a:49.35);
    p[1]=d?ground(p[0],p[2])+.12:y-39*rise;
    return p;
  };
  detail.face(0xaba698,[foot(-3.9,0),foot(3.9,0),foot(3.9,1),foot(-3.9,1)],13,2);
  // A converted goods hall. Divide the transverse range at the hall
  // walls so its ridges run north-south and no roof penetrates another.
  // Projecting fittings can catch a round outside the masonry. Their hit
  // volumes share the owner's damage, index spans and replay lifetime.
  const fitting=(owner,u,h,v,w,t,d)=>{
    (owner.crown??=[]).push({x:850+u,z:-1845+v,w:w/2,d:d/2,dx:1,dz:0,bottom:y+h,eaves:y+h+t,rise:0});
  };
  const goods=register(844,-1845,36,19,y+18,8.7);
  const hall=track(goods,y,'commercial',layers);
  fitting(goods,-6,25.38,0,25,2.1,3.6);
  fitting(goods,-6,27.42,0,26,.42,4.3);
  gable(g,P,-6,0,0,36,18,19,8.7,brick,copper,0);
  g.solid(P,-6,25.38,0,25,2.1,3.6,glass,11,slate,25.38,0,16);
  g.solid(P,-6,27.42,0,26,.42,4.3,0x396f65);
  for(const i of sides){
    for(let a=-21;a<12;a+=6){
      // Glazed roof lights follow the slope, with exposed metal edges.
      const pane=(u,d,h=0)=>P(a+u,26.8+h-d*.878,i*d);
      detail.face(0x365764,[pane(-1.65,7.9),pane(1.65,7.9),pane(1.65,3),pane(-1.65,3)],8);
      near.face(iron,[pane(-.06,7.9,.045),pane(.06,7.9,.045),pane(.06,3,.045),pane(-.06,3,.045)]);
      if(a>-6&&a<10)continue;
      detail.solid(P,a-2.58,0,i*9.87,.84,17.7,1.36,0x8b4935);
      const arch=(u,v)=>P(a+u,v,i*9.6);
      detail.face(glass,[arch(-1.84,2),arch(1.84,2),arch(1.84,13),arch(-1.84,13)],8);
      for(let j=0;j<6;j++){
        const arc=(k,r)=>arch(cos(k*PI/6)*r,13+sin(k*PI/6)*r);
        detail.face(glass,[arch(0,13),arc(j,1.84),arc(j+1,1.84)]);
        near.face(0xd4ad80,[arc(j,1.84),arc(j+1,1.84),arc(j+1,2.21),arc(j,2.21)]);
      }
      near.solid(P,a,2,i*9.72,.16,12.9,.15,iron);
      for(const h of [2,6,10,13])near.solid(P,a,h,i*9.71,3.85,.19,.16,h===2?cream:iron);
    }
    for(const h of [15.34,17.64])detail.solid(P,-6,h,i*9.58,36.4,.46,.86,cream);
    detail.solid(P,-24.12,3,i*4.33,.29,10.4,5.86,glass,11,slate,3);
  }
  // Lead flashings on the roof monitor, standing seams and rooflight bars.
  for(const i of sides){
    detail.solid(P,-6,17.53,10.12*i,37,.38,.3,verdigris);
    detail.solid(P,-6,25.27,1.85*i,25.4,.22,.31,iron);
    detail.solid(P,-6,27.63,2.13*i,26.21,.27,.17,verdigris);
    for(let j=-12;j<=12;j+=3)
      near.solid(P,j-6,25.43,i*1.85,.19,2.02,.23,verdigris);
    const roof=(a,d,h=.06)=>P(a,26.7+h-d*8.87/10.1,i*d);
    for(let a=-24;a<=12;a+=6){
      near.face(0x82a497,[roof(a-.07,10.1),roof(a+.07,10.1),roof(a+.07,1.9),roof(a-.07,1.9)]);
      if(a===12)break;
      for(const d of [3,4.64,6.28,7.9])
        near.face(iron,[roof(a+1.23,d-.08,.19),roof(a+4.77,d-.08,.19),roof(a+4.77,d+.08,.19),roof(a+1.23,d+.08,.19)]);
      for(const k of sides){
        const u=a+3+k*1.71;
        near.face(0x90a69d,[roof(u-.08,8,.17),roof(u+.08,8,.17),roof(u+.08,2.91,.17),roof(u-.08,2.91,.17)]);
      }
      const pier=a+.42;
      if(pier> -5.6&&pier<9)continue;
      for(const [h,w,t,col] of [[0,1.16,1.58,ashlar],[1.58,1.23,.26,limestone],[12.75,1,.39,ashlar],[15.74,1.14,.48,limestone],[16.22,.93,1.34,rust]])
        near.solid(P,pier,h,i*9.87,w,t,1.51,col);
    }
    // Deep window reveals, stone imposts and contrasting arch keystones.
    for(const a of [-21,-15,-9]){
      const A=(u,v,d)=>P(a+u,v,d*i);
      for(const k of sides){
        near.solid(A,k*1.95,2,9.72,.22,11,.45,ashlar);
        near.solid(A,k*1.96,12.72,9.82,.54,.34,.56,limestone);
        near.solid(A,k*.92,2,9.66,.075,11,.09,0x627478);
        for(let j=0;j<4;j++)
          near.solid(A,k*2.11,2.53+j*2.92,9.63,.21,.56,.22,0xbb7854);
      }
      detail.solid(A,0,1.64,9.78,4.45,.45,.87,limestone);
      for(let j=0;j<9;j++){
        const arc=(n,r,d)=>A(cos(n*PI/9)*r,13+sin(n*PI/9)*r,d);
        const r=j===4?2.53:2.31,col=j===4?cream:j%2?ashlar:limestone;
        near.face(col,[arc(j,1.81,9.94),arc(j+1,1.81,9.94),arc(j+1,r,9.94),arc(j,r,9.94)]);
        near.face(0x896c51,[arc(j,1.81,9.94),arc(j+1,1.81,9.94),arc(j+1,1.81,9.57),arc(j,1.81,9.57)]);
        if(j&&j%2===0)near.face(iron,[A(0,13,9.7),arc(j,1.84,9.7),arc(j+.18,1.84,9.7)]);
      }
    }
    for(const k of sides){
      const E=(u,h,d)=>P(-6+i*d,h,u);
      detail.solid(E,k*8.89,0,18.04,1.04,17.75,.69,rust);
      detail.solid(E,k*4.36,15.26,18.12,8.67,.54,.58,limestone);
      detail.solid(E,k*4.36,17.54,18.13,8.72,.58,.75,ashlar);
      const edge=(u,h)=>E(k*u,26.7-u*.878+h,18.4);
      near.face(limestone,[edge(0,-.69),edge(9.6,-.69),edge(9.6,-.2),edge(0,-.2)]);
    }
    const rose=(u,v,d)=>P(-6+i*(18+d),21.15+v,u);
    band(detail,rose,0,2.04,.12,glass);
    band(detail,rose,1.96,2.4,.036,limestone,24,.12);
    for(let n=0;n<8;n++){
      const r=n*PI/4,p=(t,w)=>rose(t*cos(r)-w*sin(r),t*sin(r)+w*cos(r),.18);
      near.face(ashlar,[p(0,-.08),p(2,-.08),p(2,.08),p(0,.08)]);
    }
    band(near,rose,0,.46,.27,brass,12);
  }
  // Brass double doors on the free end of the hall. The opposite gable
  // abuts the clock stage. Tie the iron window grid into the stone piers.
  const west=(u,h,d)=>P(-24-d,h,u);
  const end=wallTrim(near,west);
  end.panel(0,0,2.74,4.67,bronze);
  end.sill(0,4.65,3.22,.36,limestone,.46);
  for(const k of sides){
    end.panel(k*.63,1.18,1.06,3.21,glass,.11,8);
    end.panel(k*.63,.23,1.04,.76,rust,.11);
    end.panel(k*.19,1.26,.09,.71,brass,.16);
    const u=k*4.33;
    for(const y of [2.72,13.37])end.sill(u,y,6.34,.34,ashlar,.49);
    for(const t of [-1,0,1])end.panel(u+t*1.48,3.06,.13,10.32,bronze,.32);
    for(const y of [6,9,12])end.panel(u,y,5.94,.17,bronze,.34);
    for(const t of sides)end.panel(u+t*3.02,3,.24,10.48,ashlar,.31);
  }
  hall();
  for(const i of sides){
    const range=register(852,-1845+14.25*i,9.5,15,y+12,5.6,0,1);
    const wing=track(range,y,'commercial',layers);
    fitting(range,2,5.17,i*20.75,12.13,.37,3.73);
    gable(g,(u,v,w)=>P(2-w,v,u),14.25*i,0,0,9.5,12,15,5.6,0x98503b,copper,12);
    for(const k of sides)detail.solid(P,2+k*6.89,0,i*18.95,.76,12.1,.92,0x763e31);
    detail.solid(P,2,0,i*19.21,9.46,5.25,.49,iron);
    if(i<0){
      for(const k of sides)detail.solid(P,2+k*2.27,.16,i*19.54,4.17,4.76,.24,0x777874,-4);
    }else{
      for(let j=-2;j<=2;j++)detail.solid(P,2+j*1.81,0,19.54,1.69,4.98,.24,glass,8);
      near.solid(P,2,2.6,19.72,9.22,.21,.2,cream);
    }
    detail.solid(P,2,5.19,i*20.75,12.13,.29,3.73,0x3a635f);
    for(const k of sides)near.solid(P,2+k*5.4,0,i*22.23,.23,5.25,.23,iron);
    const front=(u,h,d)=>P(2+u,h,i*(19+d));
    // Riveted knee braces under the awning and glazed transoms above.
    // The loading side has strapped sliding doors on a common head rail.
    for(const k of sides){
      const post=k*5.4;
      fitting(range,2+post,0,i*22.23,.23,5.19,.23);
      for(const s of sides){
        const B=(u,h)=>front(post+s*u*(s===k?.42:1),h,3.23);
        near.face(bronze,[B(0,3.79),B(1.4,5.19),B(1.06,5.19),B(0,4.13)]);
      }
      const c=k*2.27;
      near.solid(front,c,6.48,.09,3.94,3.59,.24,bronze);
      near.solid(front,c,6.26,.16,4.31,.27,.55,limestone);
      near.solid(front,c,10.04,.13,4.23,.31,.47,ashlar);
      for(let j=-1;j<=1;j++){
        const u=c+j*1.25;
        for(const [a,b] of [[6.66,8.84],[8.98,9.9]])
          near.face(a<8?glass:0x4d6971,[front(u-.56,a,.22),front(u+.56,a,.22),front(u+.56,b,.22),front(u-.56,b,.22)]);
      }
      if(i<0){
        for(const h of [.28,2.41,4.52])near.solid(front,c,h,.7,4.15,.19,.12,iron);
        for(const s of sides){
          const u=c+s*1.43;
          near.solid(front,u,4.55,.7,.22,.52,.13,bronze);
          near.solid(front,u,4.89,.74,.44,.21,.19,iron);
          const D=(v,h)=>front(c+s*v,h,.68);
          near.face(iron,[D(0,2.41),D(1.82,.47),D(2.06,.47),D(.24,2.41)]);
        }
        near.solid(front,k*.43,1.29,.72,.13,.85,.19,brass);
      }
    }
    if(i<0)near.solid(front,0,4.98,.62,10.48,.16,.23,bronze);
    // Deep triangular pediment with an oculus and paired corbels.
    detail.solid(front,0,11.58,.19,15.42,.53,.91,limestone);
    detail.solid(front,0,11.29,.13,15,.29,.59,rust);
    detail.solid(front,0,5.61,.17,15.02,.42,.61,ashlar);
    for(let j=-7;j<=7;j++)near.solid(front,j,10.95,.27,.39,.4,.55,ashlar);
    for(const k of sides){
      detail.solid(front,k*6.91,0,.21,1.01,1.72,.88,ashlar);
      detail.solid(front,k*6.91,1.72,.21,1.18,.39,1,limestone);
      detail.solid(front,k*6.91,10.42,.21,1.18,.61,1,limestone);
      const roof=(u,h,d)=>front(u*k,17.6-u*5.77/8.1+h,d);
      for(const [h,t,d,col] of [[0,.21,.61,verdigris],[-.21,.38,.58,limestone],[-.59,.17,.49,rust]])
        detail.face(col,[roof(0,h,d),roof(8.1,h,d),roof(8.1,h-t,d),roof(0,h-t,d)]);
      // Folded copper seams terminate just beneath the hall eave. Short
      // parallel sheets flash the two sides of each glazed rooflight.
      const sheet=(u,v,a,b,y,col,kind=0)=>near.face(col,[
        roof(u,y,a),roof(v,y,a),roof(v,y,b),roof(u,y,b)],kind);
      for(let n=0;n<=5;n++){
        const t=n*1.32;
        if(n===3)continue;
        sheet(t,t+.11,-8.94,.55,.074,n?0x6f9586:verdigris);
      }
      sheet(2.73,5.23,-7.66,-1.28,.08,bronze);
      sheet(2.89,5.07,-7.47,-1.47,.13,0x466370,8);
      sheet(3.91,4.04,-7.47,-1.47,.17,verdigris);
      for(const v of [-6.04,-4.53,-3.02])sheet(2.89,5.07,v,v+.13,.19,verdigris);
      for(let j=1;j<5;j++){
        const u=j*1.14;
        near.solid(front,k*u,12.14,.06,.26,4.21-u*.71,.21,rust);
      }
      near.solid(front,k*5.43,5.45,2.85,.24,.15,2.1,verdigris);
      detail.face(rust,[roof(0,-.76,0),roof(8.1,-.76,0),roof(8.1,-.76,.49),roof(0,-.76,.49)]);
      near.solid(front,k*5.4,0,3.23,.64,.76,.62,ashlar);
      near.solid(front,k*5.4,4.74,3.23,.54,.46,.54,bronze);
      for(const h of [0,2.12,5.64,11.53])
        detail.solid(P,2+k*7.55,h,14.25*i,.36,h===0?.62:.29,9.5,h===0?stone:ashlar);
      for(let j=0;j<4;j++){
        const z=i*(9.58+j*3.08);
        near.solid(P,2+k*7.56,.65,z,.31,10.84,.43,rust);
      }
      // The side entrance bays sit between the existing pilasters.
      const side=wallTrim(near,(u,h,d)=>P(2+k*(7.5+d),h,i*(9.58+u)));
      for(let j=0;j<3;j++){
        const u=(j+.5)*3.08;
        side.sill(u,5.21,2.58,.19,limestone);
        side.panel(u,6.14,2.34,4.61,bronze);
        side.panel(u,6.34,2.04,4.22,glass,.09,8);
        side.panel(u,6.31,.11,4.29,verdigris,.13);
        for(const h of [7.71,9.23])side.panel(u,h,2.11,.12,verdigris,.14);
        side.sill(u,10.74,2.61,.26,ashlar);
      }
    }
    const rose=(u,v,d)=>front(u,14.03+v,d);
    band(detail,rose,0,1.16,.37,glass,16);
    band(detail,rose,1.08,1.42,.045,limestone,16,.37);
    for(let j=-2;j<=2;j++){
      const r=Math.sqrt(1.15**2-(j*.39)**2);
      near.solid(front,0,13.97+j*.39,.41,2*r,.13,.13,verdigris);
      if(i===1){
        near.solid(front,j*1.81,0,.71,1.8,.47,.13,bronze);
        near.solid(front,j*1.81,3.88,.71,1.8,.13,.13,brass);
        near.solid(front,j*1.81+.62,1,.74,.09,.74,.13,brass);
      }
    }
    near.solid(front,0,5.17,3.62,12.24,.37,.21,bronze);
    for(let j=-4;j<=4;j++)
      near.solid(front,j*1.39,5.48,1.9,.09,.09,3.51,0x66918a);
    wing();
  }
  // Boiler room with a tapered, banded brick flue.
  const plant=register(831,-1827,15,10,y+7.4);
  const boiler=track(plant,y,'commercial',layers);
  g.solid(P,-19,0,18,15,7.4,10,0x874836,12,slate,0,-2);
  // Three banks of wired glass over raised, flashed curbs. Sloping panes
  // drain into the clear roof runs between banks.
  for(let j=-1;j<=1;j++){
    const u=-19+4.9*j;
    detail.solid(P,u,7.35,18,2.63,.63,8,iron,0,glass,0,-1);
    fitting(plant,u,7.4,18,2.63,.58,8);
    fitting(plant,u,7.98,18,1.34,.48,8);
    near.solid(P,u,7.46,18,2.88,.16,8.25,verdigris);
    near.solid(P,u,8.38,18,.19,.12,8.12,bronze);
    for(const k of sides){
      const pane=(r,v,t=0)=>P(u+k*1.315*r,8.43-.45*r+t,18+v);
      detail.face(0x385666,[pane(1,-4),pane(1,4),pane(0,4),pane(0,-4)],8);
      for(const end of sides)
        detail.face(iron,[pane(0,end*4),pane(1,end*4),pane(0,end*4,-.45)]);
      near.solid(P,u+k*1.31,7.92,18,.14,.13,8.09,bronze);
      for(let m=-3;m<=3;m++)
        near.face(0x829995,[pane(0,m-.05,.025),pane(1,m-.05,.025),pane(1,m+.05,.025),pane(0,m+.05,.025)]);
    }
  }
  // Forced-draught intake on the boiler room's west wall.
  for(const k of sides){
    const vent=(u,h,d)=>P(-26.5-d,h,18+k*2.19+u);
    near.solid(vent,0,1.42,.09,3.31,3.93,.22,0x232d31);
    for(const h of [1.25,5.35])near.solid(vent,0,h,.21,3.75,.26,.53,ashlar);
    for(let m=0;m<9;m++){
      const h=1.57+m*.41;
      near.face(verdigris,[vent(-1.56,h,.41),vent(1.56,h,.41),vent(1.56,h+.32,.2),vent(-1.56,h+.32,.2)]);
    }
    near.solid(vent,0,1.49,.31,.13,3.88,.29,iron);
    for(const s of sides){
      near.solid(vent,s*1.6,1.49,.31,.14,3.88,.29,iron);
      near.solid(vent,s*1.62,5.08,.33,.28,.27,.32,bronze);
    }
    fitting(plant,-26.72,1.25,18+k*2.19,.44,4.36,3.75);
  }
  detail.solid(P,-19,6.89,18,15.46,.54,10.43,0x693c31,0,ashlar);
  detail.solid(P,-19,0,18,15.25,.64,10.28,stone,13);
  for(const i of sides){
    for(let j=-2;j<=2;j++)
      near.solid(P,-19+j*2.91,5.78,18+i*5.13,2.46,.23,.45,ashlar);
    for(const k of sides)detail.solid(P,-19+7.27*k,.66,18+i*4.86,.84,6.27,.82,rust);
  }
  boiler();
  const stack=track(register(837,-1833.55,3.1,3.1,y+33.9),y,'commercial',layers);
  drum(g,P,-13,0,11.45,1.55,33,0x8b4c39,1.04,8,false,13);
  drum(g,P,-13,33,11.45,1.23,.84,0x60413a,1.23,8);
  drum(detail,P,-13,33.84,11.45,.87,.05,0x282723,.87,8);
  for(let h=9;h<33;h+=6)drum(near,P,-13,h,11.45,1.62-.015*h,.17,iron,1.62-.015*h,8);
  for(const [h,r,t,col] of [[8,1.49,.5,rust],[25,1.26,.28,ashlar],[30,1.15,.26,ashlar],[31.93,1.16,.42,rust],[32.35,1.26,.49,ashlar],[33.69,1.32,.16,bronze]])
    drum(detail,P,-13,h,11.45,r,t,col,r,8);
  for(const k of sides)near.solid(P,-13+k*.28,8,12.97,.08,24,.09,iron);
  for(let j=0;j<6;j++)near.solid(P,-13,8+j*4.73,12.74,.73,.1,.66,iron);
  for(let j=0;j<=39;j++)near.solid(P,-13,8+.61*j,13.03,.65,.064,.08,iron);
  stack();
  const x=19;
  const clock=track(register(869,-1845,13,13,y+40,25.68),y,'commercial',layers);
  // The clock stage sits on a separate blind storey, above the offices.
  // Each of these caps is wholly enclosed by the next stage of the tower.
  g.solid(P,x,0,0,13,24.25,13,0x8c4938,12,slate,0,0,16);
  g.solid(P,x,24.25,0,13,6.88,13,0x75392f,0,slate,0,0,16);
  g.solid(P,x,31.8,0,10,4.92,10,0x263437,0,slate,0,0,16);
  for(const [h,w,t,col] of [[0,13.45,.67,stone],[5.77,13.43,.36,ashlar],[11.78,13.48,.41,ashlar],
    [17.78,13.49,.44,ashlar],[23.68,13.63,.48,rust],[24.16,14.2,.46,limestone],[24.62,13.84,.27,bronze],
    [30.68,13.83,.4,ashlar],[31.08,14.4,.52,limestone],[31.6,14.24,.22,verdigris],
    [32.61,11.16,.24,limestone],[35.98,11.14,.54,ashlar],[36.52,11.65,.27,bronze]])
    (h===24.16||h===31.08?g:detail).solid(P,x,h,0,w,t,w,col);
  for(const i of sides)for(const j of sides){
    const corner=(u,h,d)=>P(x+i*u,h,j*d);
    detail.solid(corner,6.14,.63,6.14,1.16,30.03,1.16,rust);
    for(let l=0;l<8;l++){
      const h=l*3+.69;
      near.solid(corner,6.07,h,6.07,1.48,.61,1.48,l%2?ashlar:0xb18461);
      near.solid(corner,6.24,h+.73,6.24,1.11,.46,1.11,0xa96b4b);
    }
    detail.solid(corner,4.93,31.8,4.93,.91,4.72,.91,limestone);
    detail.solid(corner,4.89,31.83,4.89,1.36,.79,1.36,ashlar);
    detail.solid(corner,4.89,35.57,4.89,1.32,.44,1.32,limestone);
    // Keep all the clocks at the same local time around the tower.
    const F=(u,h,d)=>i===1?P(x+j*u,h,j*d):P(x+j*d,h,-j*u);
    const dial=(u,v,d)=>F(u,27.78+v,6.5+d);
    band(detail,dial,2.58,2.86,.06,ashlar,32,.32);
    band(detail,dial,2.36,2.58,.32,bronze,32,.45);
    band(detail,dial,2.26,2.36,.45,brass,32,.39);
    band(detail,dial,0,2.26,.39,0xffeac2,32,.39,9);
    band(near,dial,1.53,1.59,.42,0xb99661,32);
    for(let n=0;n<60;n++){
      const a=n*PI/30,c=cos(a),s=sin(a);
      const tick=(d,w)=>dial(d*c-s*w,d*s+c*w,.46);
      const r=n%5?2.06:n%15?1.78:1.61,w=n%5?.031:n%15?.073:.127;
      near.face(0x282724,[tick(r,-w),tick(2.19,-w),tick(2.19,w),tick(r,w)]);
    }
    for(const [a,l,w,d] of [[1.96,2.08,.125,.51],[.43,1.51,.167,.56]]){
      const hand=(r,t)=>dial(r*cos(a)-t*sin(a),r*sin(a)+t*cos(a),d);
      detail.face(0x20272b,[hand(-.39,-w*.56),hand(l*.71,-w),hand(l*.71,w),hand(-.39,w*.56)]);
      detail.face(0x20272b,[hand(l*.71,-1.34*w),hand(l,0),hand(l*.71,1.34*w)]);
    }
    band(detail,dial,0,.24,.61,bronze,12);
    band(near,dial,0,.115,.64,brass,8);
    for(const k of sides){
      // Recessed bronze panels flank the clock. The louvres above
      // overlap at the bottom lip to shade the lantern interior.
      detail.solid(F,k*4.27,25.26,6.54,1.71,4.98,.16,rust);
      detail.solid(F,k*4.27,25.51,6.66,1.26,4.48,.13,bronze);
      for(const h of [25.18,30.01])near.solid(F,k*4.27,h,6.72,1.94,.26,.39,limestone);
      for(let l=0;l<3;l++){
        const u=k*(3.84+l*.42);
        near.solid(F,u,25.69,6.77,.13,4.12,.13,ashlar);
      }
      for(const h of [0,6,12,18]){
        near.solid(F,k*3.25,h+.36,6.57,.63,5.33,.27,rust);
        near.solid(F,k*3.25,h+5.19,6.6,.87,.53,.36,ashlar);
      }
      detail.solid(F,k*1.46,32.81,5.08,.39,3.21,.61,limestone);
      for(const h of [32.79,35.62])near.solid(F,k*1.46,h,5.1,.72,.39,.87,ashlar);
    }
    detail.solid(F,0,31.92,5.05,8.96,.66,.38,verdigris);
    for(let l=0;l<7;l++){
      const h=32.97+l*.42;
      near.face(l%2?0x495853:0x3d504b,[F(-4.53,h,5.28),F(4.53,h,5.28),F(4.53,h+.28,5.03),F(-4.53,h+.28,5.03)]);
    }
    for(let l=-6;l<=6;l++){
      near.solid(F,l,30.38,6.63,.49,.34,.39,ashlar);
      near.solid(F,l,31.79,6.57,.083,1.07,.092,iron);
    }
    for(const h of [32.17,32.81])near.solid(F,0,h,6.57,13.21,.098,.14,bronze);
    // The office ashlar follows the existing four window bays. Leave the
    // return facing the goods hall free of concealed dressing.
    if(i===1||j>0){
      const {sill,panel}=wallTrim(near,(u,h,d)=>F(u,h,6.5+d));
      for(const u of [-4.875,-1.625,1.625,4.875]){
        for(let level=0;level<8;level++){
          const h=level*3;
          if(level)sill(u,h+.39,2.37,.19,level%2?ashlar:limestone);
          panel(u,h+2.39,2.32,.21,0xbb7854);
          panel(u,h+2.39,.41,.31,limestone,.09);
        }
      }
    }
  }
  // Folded copper sheets over an octagonal bell roof and the needle.
  // The standing ribs follow each slope change through the flared skirt.
  const skin=[[36.69,8.8,bronze],[37.07,8.8,0x598a78],[37.96,7.51,verdigris],
    [39.8,5.82,copper],[42.62,4.09,0x578879],[44.39,3.51,bronze],[44.72,3.62,verdigris],
    [45.01,3.32,0x263a39],[47.25,3.32,brass],[47.46,3.66,verdigris],
    [47.98,4.87,bronze],[48.34,4.87,0x639184],[49.11,4.03,copper],
    [51.86,3.02,0x416e68],[57.8,1.59,verdigris],[62.41,.49,bronze],[62.84,.49,brass]];
  const oct=(n,h,r)=>P(x+r*cos(n*PI/4),h,r*sin(n*PI/4));
  for(let n=0;n<8;n++){
    for(let m=1;m<skin.length;m++){
      const [h,r,col]=skin[m-1],[H,R]=skin[m];
      const a=oct(n,h,r),b=oct(n+1,h,r),c=oct(n+1,H,R),d=oct(n,H,R);
      // Preserve the width of each folded sheet as the spire tapers.
      const finish=col===bronze||col===brass?7:col===0x263a39?8:3;
      if(finish===3)g.face(col,[a,b,c,d],3,(r+R)*sin(PI/8)/3,0,hypot(H-h,R-r)/2);
      else g.face(col,[a,b,c,d],finish);
      if(col===0x263a39){
        for(const t of [.2,.5,.8]){
          const u=n*PI/4,v=(n+1)*PI/4;
          detail.solid(P,x+r*((1-t)*cos(u)+t*cos(v)),h,r*((1-t)*sin(u)+t*sin(v)),.19,H-h,.19,ashlar);
        }
      }else if(H-h>.5){
        const u=oct(n,h,r+.14),v=oct(n,H,R+.14);
        for(const k of sides)near.face(k>0?0x82a599:0x2f5957,[oct(n+.025*k,h,r),u,v,oct(n+.025*k,H,R)]);
      }
    }
    g.face(bronze,[oct(n,62.84,.49),oct(n+1,62.84,.49),P(x,62.84,0)]);
    g.face(0x3d4a40,[oct(n,36.69,8.8),oct(n+1,36.69,8.8),P(x,36.69,0)]);
  }
  drum(g,P,x,62.84,0,.35,.48,brass,.78,12,false);
  drum(g,P,x,63.32,0,.78,.56,brass,.6,12,false);
  drum(g,P,x,63.88,0,.6,.37,brass,.16,12);
  drum(g,P,x,64.25,0,.16,1.43,bronze,0,8);
  clock();
  for(const i of sides)for(let j=0;j<9;j++){
    const z=-1870+j*6,x=850+i*35;
    gardenTrees.push([x,ground(x,z),z,7.1+j%3,6.24,.109*j]);
  }
}
function city({zone,ground,register,stamp,poles}){
  const layers=zone('Vesterport'),[g,d,near]=layers;
  // The east offices face the arterial. The lower residential terraces
  // turn west to the local street. Both rise above the high corner of
  // their lot, with the full depth of the plinth on the downhill side.
  for(const [x,z,r,east] of [[2280,4145,.162,true],[2170,3980,.108,false]]){
    const c=cos(r),s=sin(r),y=ground(x,z)+(east?4:2.55),P=frame(x,y,z,c,s);
    const sign=east?1:-1,entry=east?-15:0,base=east?9:6;
    const trim=east?0xa8b7b9:0xd6c09e;
    stamp(x,z,44,151);
    register(x,z,62,56,y+base,0,c,s);
    g.solid(P,0,-8,0,62,8,56,0x726e68,13,0xa59e90,0,13);
    g.solid(P,0,0,0,56,base-.7,48,east?0x3d535c:0x955a45,east?11:12,0x666564,0,0,16);
    g.solid(P,0,base-.71,0,57,.71,49,trim,0,0x81807a,0,-2);
    // Street-facing portico, glazed vestibule and weather cover, all
    // aligned with the approach instead of dropping cars at a blank wall.
    d.solid(P,sign*28.24,0,entry,.8,3.43,9,glass,11);
    d.solid(P,sign*29.46,3.42,entry,4.47,.34,13.6,trim,0,slate);
    for(const k of sides){
      near.solid(P,sign*30.57,0,entry+k*5.81,.37,3.51,.37,iron);
      near.solid(P,sign*28.73,0,entry+k*.83,.2,2.69,1.55,0x30404b,8);
    }
    const lobby=wallTrim(near,(u,h,d)=>P(sign*(28.835+d),h,entry+u));
    for(const k of sides){
      lobby.panel(k*.83,.19,1.29,2.31,glass,.04,8);
      lobby.panel(k*.23,.79,.08,1.09,trim,.09);
      lobby.panel(k*3.21,0,2.64,.34,trim,-.14);
      lobby.panel(k*3.21,2.63,2.64,.19,trim,-.14);
      lobby.panel(k*3.21,2.86,2.24,.37,0xffe2ac,-.14,9);
    }
    lobby.panel(0,3.44,13.58,.14,iron,2.9);
    // The ends stop at the shoulders of the road ribbons, at 75 and
    // 47.5 metres from the site centres. Fill below each ramp to grade.
    const curb=east?66:43.5,start=east?31:36.5;
    if(!east)for(let i=0;i<11;i++)
      d.solid(P,-31.25-.5*i,-3.4,entry,.5,3.24-.154*i,10.6,stone,13,0xb3ada0);
    const apron=(u,v)=>{
      const t=(u-start)/(curb-start),w=(east?4:3.55)+2*max(0,4*t-3);
      const p=P(sign*u,0,entry+w*v),h=ground(p[0],p[2]);
      p[1]=max(h+.12,(y-(east?0:1.88))*(1-t)+(h+.12)*t);
      return p;
    };
    for(let u=start;u<curb;u+=4){
      const v=min(curb,u+4);
      const a=apron(u,-1),b=apron(u,1),c=apron(v,1),e=apron(v,-1);
      d.face(east?0x737577:0xa39f96,[a,b,c,e],13,2);
      for(const [p,q] of [[a,e],[b,c]])
        d.face(0x817b71,[p,q,[q[0],q[1]-4,q[2]],[p[0],p[1]-4,p[2]]],13);
      stamp(a[0],a[2],8,123);stamp(b[0],b[2],8,123);
    }
    for(const k of sides){
      // Setbacks, lift cores and the plant decks give each tower its
      // own silhouette from the air. One damage range includes all LODs.
      const [u,v,w,depth,height,paint]=east
        ?k>0?[11.6,5.4,21.5,29,75,0x597789]:[-13,-5.5,20,32,45,0xa5b0a9]
        :k>0?[14,-2,17,38,51,0xd4c6b1]:[-10,6,24,26,30,0xa46351];
      const [a,,b]=P(u,0,v);
      const owner=register(a,b,w,depth,y+height+4,0,c,s);
      const tower=track(owner,y+base,'tower',layers);
      const step=height-(east?12:9),setback=east?4:6;
      const center=v-k*setback/2,span=depth-setback;
      g.solid(P,u,base,v,w,step-base,depth,paint,east?11:12,slate,base,0,16);
      g.solid(P,u,step-.27,v,w+.7,.46,depth+.8,trim,0,0x847f74,0,-2);
      g.solid(P,u,step+.17,center,w-1.8,height-step-.17,span,east?0x52696d:paint,11,slate,step,0,16);
      g.solid(P,u,height-.41,center,w-.63,.66,span+.9,trim,0,0x686b6a,0,-2);
      const core=u+k*.17*w;
      g.solid(P,core,height+.22,center,w*.4,3.63,span*.47,east?iron:stone,13,trim,0,-2);
      // Shade the office glazing with a folded metal lip at each storey.
      // On the flats, paired floors share a terracotta or stone course.
      // The 3 m datum is the same as the procedural windows on each tier.
      for(const side of sides){
        for(const upper of [false,true]){
          const W=upper?w-1.8:w,L=upper?span:depth,V=upper?center:v;
          const low=upper?step:base,high=upper?height:step;
          const front=(x,h,t)=>P(u+x,h,V+side*(L*.5+t));
          const flank=(x,h,t)=>P(u+side*(W*.5+t),h,V+x);
          const faces=[[front,W]];
          // The flats' outer return already carries a projecting staircase
          // and two decks per floor. Avoid running ledges through either.
          if(east||upper||side!==k)faces.push([flank,L]);
          for(const [F,width] of faces){
            const {panel}=wallTrim(near,F);
            const cap=upper?trim:east?0x91a2a6:k>0?0xb28d69:0xc69272;
            for(let h=low+(east?3:6);h<high-.5;h+=east?3:6){
              const a=width*.5,depth=east?.34:.19;
              panel(0,h-.18,width,.22,cap,depth);
              near.face(cap,[F(-a,h+.04,0),F(a,h+.04,0),F(a,h+.04,depth),F(-a,h+.04,depth)]);
              panel(0,h-.36,width,.18,east?0x354954:0x784b3d);
            }
            const bays=Math.round(width/3.05);
            for(const t of sides){
              const edge=t*(width/2-.14);
              panel(edge,low+.22,.29,high-low-.58,cap,.12);
              if(!upper&&east&&F===front)continue;
              const a=t*(width/2-width/bays);
              panel(a,low+.22,.23,high-low-.58,trim,.15);
              near.face(iron,[F(a-.11,low+.22,0),F(a-.11,low+.22,.15),
                F(a-.11,high-.36,.15),F(a-.11,high-.36,0)]);
            }
          }
        }
      }
      if(east){
        // Fins on the exposed ends and bronze spandrels across the lobby.
        for(const side of sides)for(let j=-2;j<=2;j++)
          d.solid(P,u+j*w*.21,base,v+side*depth*.5,.32,step-base,.91,trim);
        g.solid(P,u,base+5.3,v,w+.37,.6,depth+.4,0xb39069);
      }else{
        // Paired flats share a cantilever, with a privacy screen on
        // the party wall. Leave the air between floors open to shots.
        const a=u+k*w*.5,z=v+k*depth*.18,stair=v-k*depth*.32;
        const crown=owner.crown=[];
        const extension=(x,h,t,width,rise,length)=>{
          const [cx,bottom,cz]=P(x,h,t);
          crown.push({x:cx,z:cz,dx:c,dz:s,w:width/2,d:length/2,bottom,eaves:bottom+rise,rise:0});
        };
        for(let h=base+3;h<step-.5;h+=3){
          d.solid(P,a+k*.72,h,z,1.78,.24,depth*.51,cream);
          extension(a+k*.805,h,z,1.61,.24,depth*.51);
          extension(a+k*1.57,h+.24,z,.11,1.12,depth*.5);
          const rail=(l,t,x=1.57)=>P(a+k*x,h+t,z+depth*l);
          near.face(0x9e9586,[rail(-.255,0,0),rail(.255,0,0),rail(.255,0,1.61),rail(-.255,0,1.61)]);
          near.face(0x527077,[rail(-.25,.24),rail(.25,.24),rail(.25,1.3),rail(-.25,1.3)],-6);
          near.solid(P,a+k*1.57,h+1.28,z,.11,.08,depth*.5,iron);
          for(const j of [-.25,0,.25]){
            const top=j?1.3:2.26;
            near.face(j?0x527077:trim,[rail(j,.24,0),rail(j,.24),rail(j,top),rail(j,top,0)],j?-6:0);
            near.face(iron,[rail(j-.003,.24),rail(j+.003,.24),rail(j+.003,top),rail(j-.003,top)]);
          }
          for(const side of sides){
            near.solid(P,a+k*.78,h+1.28,z+side*depth*.25,1.56,.08,.11,iron);
            // Framed sliding doors set above the slab's weather sill.
            const mid=side*.125;
            const panel=(r,t,b,x,color)=>near.face(color,[
              rail(mid-r,t,x),rail(mid+r,t,x),rail(mid+r,b,x),rail(mid-r,b,x)]);
            panel(1.46/depth,.24,2.68,.045,iron);
            panel(1.34/depth,.32,2.56,.069,glass);
            panel(.045/depth,.32,2.56,.09,trim);
            near.solid(P,a+k*.115,h+.24,z+mid*depth,.25,.09,2.95,stone);
            // Planter boxes and striped canvas shades vary with the flat.
            const unit=(h-base)/3+side*2+k;
            if(unit%3===0){
              const start=side*(.25-1.7/depth),end=side*(.25-.24/depth);
              const box=(t,d,col)=>near.face(col,[rail(start,t,.43),rail(end,t,.43),
                rail(end,t,d),rail(start,t,d)]);
              box(.82,1.18,unit%2?0x4d6535:0x748149);
              near.face(0xb77b54,[rail(start,.24,1.18),rail(end,.24,1.18),
                rail(end,.82,1.18),rail(start,.82,1.18)]);
              for(const pos of [start,end])near.face(0x8e5b41,[rail(pos,.24,.43),rail(pos,.24,1.18),
                rail(pos,.82,1.18),rail(pos,.82,.43)]);
            }else if(unit%3===1){
              const shade=(x,y)=>rail(mid+x/depth,2.76-.43*y,1.26*y);
              for(let i=-2;i<2;i++)near.face(i%2?cream:k>0?0x497271:0xb65337,
                [shade(i*.84,0),shade((i+1)*.84,0),shade((i+1)*.84,1),shade(i*.84,1)]);
            }
          }
        }
        const shaft=u+k*w*.48,outer=shaft+k*.755;
        g.solid(P,shaft,base,stair,1.51,step-base+1.13,4.17,0x764f41);
        extension((outer+a)/2,base,stair,abs(outer-a),step-base+1.13,4.17);
        // Offset stair landing lights and a rainwater leader down the
        // brick return, terminating on the podium instead of in mid-air.
        d.solid(P,outer,base,stair-k*1.84,.21,step-base+1.13,.21,iron);
        for(let h=base+1.5;h<step;h+=3){
          const pane=(j,t)=>P(outer+k*.04,h+t,stair+j);
          near.face(0x476271,[pane(-1.2,0),pane(1.2,0),pane(1.2,1.48),pane(-1.2,1.48)]);
          near.solid(P,outer,h,stair,.16,1.48,.09,trim);
          near.solid(P,outer,h-.09,stair,.35,.13,2.67,cream);
        }
        if(k>0){
          extension(core,height+3.8,center,.68,10-3.8,.68);
          extension(core,height+10,center,.96,.53,.96);
        }
      }
      for(let j=-1;j<=1;j++){
        d.solid(P,u-k*w*.24,height+.24,center+j*3.46,3.12,1.32,2.87,iron,0,0xb3b8b0,0,-3);
        d.solid(P,u+j*3.42,height+.25,center-k*span*.34,2.98,.38,3.53,iron,0,0x34546a,0,-1);
        const z=center+j*3.46;
        const plant=wallTrim(near,(a,h,d)=>P(u-k*(w*.24+1.56+d),height+h,z+a));
        plant.grille(0,.39,2.51,.99,5,stone);
        // Supply ducts bridge the gap between the plant and lift core.
        const start=w*.03,end=w*.24-1.56;
        const duct=(x,h,t)=>P(u-k*x,height+h,z+t);
        near.face(trim,[duct(start,1.23,-.49),duct(end,1.23,-.49),duct(end,1.23,.49),duct(start,1.23,.49)]);
        for(const side of sides)near.face(stone,[duct(start,.27,side*.49),duct(end,.27,side*.49),
          duct(end,1.23,side*.49),duct(start,1.23,side*.49)]);
      }
      const machinery=wallTrim(near,(a,h,d)=>P(core+k*(w*.2+d),height+h,center+a));
      machinery.panel(0,.25,1.77,2.75,slate);
      machinery.panel(0,.32,1.54,2.55,trim,.08);
      machinery.panel(.54,1.36,.26,.09,iron,.13);
      for(const side of sides){
        machinery.grille(side*span*.135,.88,span*.138,2.1,8,trim);
        const end=wallTrim(near,(a,h,d)=>P(core+a,height+h,center+side*(span*.235+d)));
        end.grille(0,.84,w*.31,2.29,8,trim);
      }
      // Roof access hatch and the perimeter channels on the lift house.
      // The central mast on the taller tower remains clear of the hatch.
      const cap=(a,b,W,L,t,col,kind=0)=>{
        const pt=(i,j)=>P(core+a+i*W/2,height+3.85+t,center+b+j*L/2);
        near.face(col,[pt(-1,-1),pt(1,-1),pt(1,1),pt(-1,1)],kind);
      };
      cap(0,2.37,2.53,2.79,.04,iron);
      cap(0,2.37,2.26,2.51,.09,east?0x637f89:0x8c8173,8);
      cap(0,2.37,.14,2.51,.12,trim);
      for(const side of sides){
        cap(side*(w*.2-.23),0,.21,span*.47-.27,.046,stone);
        cap(0,side*(span*.235-.24),w*.4-.65,.21,.046,stone);
      }
      for(const side of sides){
        near.solid(P,u,height+.24,center+side*(span*.5+.33),w-.81,.65,.19,trim);
        near.solid(P,u+side*(w*.5-.43),height+.24,center,.19,.65,span+.59,trim);
      }
      // The setback is a usable terrace. A narrow planted edge breaks
      // up the horizontal slab from above without hiding upper windows.
      const lip=v+k*depth*.5;
      d.solid(P,u,step+.17,lip,w+.47,.77,.37,trim);
      for(const side of sides){
        const offset=u+side*w*.29;
        near.solid(P,offset,step+.18,lip-k*.95,w*.28,.51,1.18,stone,0,0x475830);
        near.solid(P,offset,step+.68,lip-k*.95,w*.26,.59,1.07,side>0?0x495c34:0x5b6d39);
      }
      if(k>0){
        const top=height+(east?15:10);
        g.solid(P,core,height+3.8,center,.68,top-height-3.8,.68,iron);
        d.solid(P,core,top,center,.96,.53,.96,0xff5845,9);
        owner.light=P(core,top+.53,center);
        poles.push(owner.light);
      }
      tower();
    }
    for(let i=-2;i<=2;i++){
      const [u,,v]=P(i*11,0,-30);stamp(u,v,8,136);
      d.solid(P,i*11,-.6,-27,8,1,1.78,stone,0,0x596c32);
      near.solid(P,i*11,.39,-27,7.63,i%2?.71:1.1,1.48,i%2?0x485535:0x62713a);
      if(i%2)near.solid(P,i*11,0,-25.82,5,.48,.53,0x755447);
    }
  }
}
// The boatyard road skirts the southern bluff before returning to the
// quay. It stays clear of the berth fingers and the navigable channel.
export const marinaRoad=[[-2081,7030],[-2067.8,7052],[-2046,7066],[-2014,7065],
  [-1980,7045],[-1965,7020],[-1967,7004],[-1982,6990],[-2006,6984],[-2018,6974],[-2020,6958.5]];

// The head of the marina sits almost fifteen metres below the access
// road. Land the road on the upper terrace, then descend in five flights
// to the open aisle between the boathouses.
function marinaAccess(g,yard,near,ground){
  const top=18.55,low=3.6,frame=(x,y,z)=>[x,y,6860+z];
  const height=(x,z)=>max(ground(x,z),top-.15);
  let last;
  for(const [x,w] of [[-2104,4.63],[-2096,7],[-2077,7],[-2070,4.5],[-2067,4.5]]){
    const pair=[-w,w].map(k=>[x,6860+k,k,x+2104]);
    if(last){
      yard.pavement(height,[last[0],last[1],pair[1],pair[0]],5.4);
      for(const i of [0,1]){
        const edge=([x,z],h)=>[x,h??height(x,z)+.15,z];
        g.face(stone,[edge(last[i]),edge(pair[i]),edge(pair[i],low),edge(last[i],low)]);
      }
    }
    last=pair;
  }
  // Close the cheeks where the stair is narrower than the landing.
  for(const side of sides){
    g.face(stone,[frame(-2067,top,side*4.5),frame(-2067,top,side*2.9),
      frame(-2067,low,side*2.9),frame(-2067,low,side*4.5)]);
    for(let i=0;i<=3;i++){
      const u=-2096+i*5.8;
      const line=(x,v)=>frame(x,height(x,6860+v)+.192,v);
      near.face(cream,[line(u,side*4.23),line(u+.15,side*4.23),line(u+.15,side*6.81),line(u,side*6.81)]);
    }
    for(const x of [-2077,-2074,-2071,-2068]){
      near.solid(frame,x,top-.1,side*4.05,.17,1.16,.17,iron);
      near.solid(frame,x,top+.81,side*4.05,.18,.12,.18,cream);
    }
    yard.solid(frame,-2072.5,top+.99,side*4.05,9.2,.1,.14,iron);
    yard.solid(frame,-2068.5,top-.05,side*3.1,.24,.92,.24,iron);
  }
  // Full-depth side cheeks close the steps into the bank. Adjacent
  // flights share a level landing and the last tread meets the apron.
  const count=17,rise=(top-low)/(count*5),run=.34,span=run*count;
  for(let i=0;i<5;i++){
    const x=-2067+i*(span+1.6),y=top-i*count*rise;
    const step=(j,h,s)=>frame(x+j*run,y-j*rise+h,s*2.9);
    for(let j=1;j<=count;j++){
      const a=step(j-1,-rise,-1),b=step(j-1,-rise,1);
      yard.face(0x666762,[step(j-1,0,-1),step(j-1,0,1),b,a]);
      yard.face(0xaba99f,[a,b,step(j,0,1),step(j,0,-1)]);
    }
    const landing=1.6;
    for(const s of sides){
      const a=step(0,.15,s),b=step(count,.15,s);
      g.face(stone,[a,b,[b[0],low-.24,b[2]],[a[0],low-.24,a[2]]]);
      for(const j of [0,5,11,count])
        near.solid(frame,x+j*run,y-j*rise,s*2.84,.09,1.04,.09,iron);
      yard.face(iron,[step(0,.97,s),step(count,.97,s),step(count,1.08,s),step(0,1.08,s)]);
      if(i<4)near.solid(frame,x+span+landing/2,y-count*rise+.99,s*2.84,landing,.09,.1,iron);
    }
    if(i<4)g.solid(frame,x+span+landing/2,low-.24,0,landing,y-count*rise-low+.24,5.8,stone);
  }
}
function quayRoad(g,near,ground,roadCurve,stamp){
  const line=roadCurve(marinaRoad),length=line.getLength(),n=Math.ceil(length/3.8);
  const start=ground(-2081,7030)+.15;
  let last;
  for(let j=0;j<=n;j++){
    const t=j/n,{x,z}=line.getPointAt(t),dir=line.getTangentAt(t);
    if(!j)dir.set(54,0,90).normalize();
    if(j===n)dir.set(0,0,-1);
    const w=4.63-.13*t,y=start+(3.59-start)*t+1.25*sin(PI*t);
    const point=(u,h=0)=>{
      const a=x-dir.z*u,b=z+dir.x*u;
      return [a,(j?y:ground(a,b)+.15)+h,b];
    };
    stamp(x,z,6.1,164);
    if(last){
      const {p,width}=last;
      // Split the first panel on the same diagonal of the 25 m survey
      // as the approaching lane. The curb has a slight crossfall here.
      const edges=j===1?[-width,-hypot(54,90)/36,width]:[-width,width];
      for(let i=1;i<edges.length;i++){
        const a=edges[i-1],b=edges[i];
        const road=g.cursor;
        g.face(0x575658,[p(a),p(b),point(b*w/width),point(a*w/width)],5,b-a,
          (j-1)*length/n,j*length/n,(a+b)*.5);
        g.markRoad(road);
      }
      for(const k of sides){
        const strip=(d,h,D,H,tint)=>g.face(tint,[p(k*(width+d),h),p(k*(width+D),H),
          point(k*(w+D),H),point(k*(w+d),h)]);
        strip(0,0,0,-15,0x756f61);
        strip(-.44,0,-.44,.67,0x8e8b80);
        strip(-.44,.67,0,.67,0xb1afa5);
        strip(0,.67,0,0,0x706c60);
        const P=(u,h,v)=>[x-dir.z*u+dir.x*v,y+h,z+dir.x*u+dir.z*v];
        if(j%2===0){
          near.solid(P,k*(w-.22),.65,0,.16,.44,.17,iron);
          near.solid(P,k*(w-.22),1.05,0,.17,.13,.18,0xe7b74c);
        }
        if(j===1||j===n){
          const at=j===1?p:point,u=k*(j===1?width:w),v=u-k*.44;
          g.face(stone,[at(u),at(u,.67),at(v,.67),at(v)]);
        }
      }
    }
    last={p:point,width:w};
  }
}
function marina({zone,ground,register,stamp,roadCurve}){
  const [g,yard,near]=zone('Lindvik');
  const P=frame(-2020,3.54,6860),timber=0x9b8063;
  const strip=(layer,x,y,z,w,d,c)=>layer.face(c,[P(x-w/2,y,z-d/2),P(x+w/2,y,z-d/2),
    P(x+w/2,y,z+d/2),P(x-w/2,y,z+d/2)]);
  // Cut-stone apron extends below the waves.
  g.solid(P,3,-12,0,86,12,197,0x706e65,13,0x969489,0,13);
  marinaAccess(g,yard,near,ground);
  quayRoad(g,near,ground,roadCurve,stamp);
  strip(yard,0,.05,-45.75,9,81.5,0x64635f);
  strip(yard,0,.05,51.75,9,93.5,0x64635f);
  strip(yard,15.85,.06,0,55.1,10,0x64635f);
  strip(yard,44,.07,0,1.22,196,cream);
  for(let j=-7;j<=8;j++)if(j)strip(near,0,.11,j*11,.23,4.2,cream);
  // A crossing between the stair landing and the slipways. Keep the
  // waiting line on the incoming half of the lower street.
  for(let j=-3;j<=3;j++)strip(near,j*1.14,.09,0,.58,3.1,cream);
  for(const k of sides){
    strip(near,k*2.16,.09,k*3.05,3.92,.22,cream);
    for(const u of [6.8,11.9,17,22.1,27.2,32.3,37.4]){
      strip(near,u,.11,k*4.38,4.42,.17,cream);
    }
  }
  // A small boatyard by the slipways. Keep the warehouse doors clear.
  for(const z of [-76,-19,38]){
    strip(yard,22,.09,z,23,13,0x7d7a70);
    for(let i=0;i<4;i++){
      const x=14+i*5.3;
      strip(near,x,.14,z,.21,11.9,cream);
      if((i+z)%3){
        yard.solid(P,x+2.56,.08,z,3.27,1.32,8.1,iron);
        yard.solid(P,x+2.56,1.4,z,3.09,.72,7.44,i%2?0x466982:cream);
      }
    }
  }
  for(let x=-2118;x<=-2020;x+=6)stamp(x,6860,10,210);
  for(let j=0;j<9;j++){
    const z=j*19-76;
    for(const k of sides){
      const x=k*22,h=(j+3)%4===0?8.2:5.8;
      if(j===4||k===1&&j%3===0)continue;
      const color=[brick,0x873832,0xa66933,cream,0xa74435][(j+k+1)%5];
      const shed=track(register(-2020+x,6860+z,24,13,3.54+h,4.1),3.54,'boathouse',[g,yard,near]);
      gable(g,P,x,0,z,24,h,13,4.1,color,slate);
      // The working end faces the central lane. Vary the repair bay,
      // loft doors and glazing without advancing the berth sequence.
      const pattern=(j+2+k)%3,paint=[0x406568,0x4c5d70,0x834539][pattern];
      const trim=color===cream?0x626361:cream;
      const lane=(u,y,d)=>P(x-k*(12+d),y,z+u);
      const base=wallTrim(yard,lane),shop=wallTrim(near,lane);
      const lintel=h*.71,width=pattern===0?5.2:4.3;
      base.panel(0,0,2*width,lintel+.29,paint);
      base.panel(0,lintel,2*width+.32,.29,trim,.15);
      for(const t of sides){
        const mid=t*width*.5;
        shop.panel(t*(width-.09),0,.23,lintel,trim,.11);
        shop.panel(t*.09,0,.16,lintel,iron,.12);
        shop.panel(t*.41,1.04,.11,.71,stone,.15);
        for(const m of [.16,.36,.56,.76]){
          const u=t*width*m;
          shop.panel(u,.09,.054,lintel*.51,0x29383a,.09);
        }
        for(const y of [.12,lintel*.51,lintel-.23])
          shop.panel(mid,y,width-.27,.16,trim,.14);
        if(pattern===2){
          const brace=(u,y)=>lane(t*u,y,.11);
          near.face(trim,[brace(.18,.28),brace(width-.23,lintel*.51-.19),
            brace(width-.23,lintel*.51),brace(.18,.49)]);
        }
        const panes=pattern+2;
        for(let m=0;m<panes;m++){
          shop.panel(t*(.21+(width-.42)*(m+.5)/panes),lintel*.51+.26,
            (width-.42)/panes-.11,lintel*.49-.56,glass,.11,8);
        }
        for(const end of [lane,(u,y,d)=>P(x+k*(12+d),y,z+u)]){
          const roof=(u,y)=>end(t*u,h+4.1-u*4.27/7.1+y,.57);
          near.face(trim,[roof(0,0),roof(7.1,0),roof(7.1,-.28),roof(0,-.28)]);
          near.face(paint,[roof(0,-.28),roof(7.1,-.28),roof(7.1,-.41),roof(0,-.41)]);
        }
      }
      shop.sill(0,h+.24,4.28,.21,trim,.29);
      if(pattern===1)shop.grille(0,h+.49,3.58,1.84,6,paint);
      else{
        shop.panel(0,h+.44,3.87,1.98,trim);
        for(let m=-1;m<=1;m++)shop.panel(1.2*m,h+.58,1.09,1.68,glass,.11,8);
      }
      yard.solid(P,x+k*12,0,z,.29,h*.74,6.48,0x585652,-4);
      yard.solid(P,x+k*12,h*.74,z,.67,.52,7.35,cream);
      // Twin tracks run out from the shutter. Keep the jambs, inspection
      // panes and protective bollards outside the path of the cradle.
      const front=(u,y,out)=>P(x+k*(12+out),y,z+u);
      const panel=(u,y,w,t,out,col,type=0)=>near.face(col,[
        front(u-w/2,y,out),front(u+w/2,y,out),
        front(u+w/2,y+t,out),front(u-w/2,y+t,out)],type);
      panel(0,h+.64,2.65,1.48,.05,iron);
      for(let i=0;i<4;i++){
        const y=h+.78+i*.33;
        near.face(stone,[front(-1.3,y,.23),front(1.3,y,.23),
          front(1.3,y+.19,.05),front(-1.3,y+.19,.05)]);
      }
      for(const s of sides){
        near.solid(P,x+k*12.14,0,z+s*3.36,.34,h*.74,.28,cream);
        near.solid(P,x+k*13.05,0,z+s*3.83,.38,1.21,.38,iron,0,0xe7ae45);
        strip(near,x+k*14.94,.09,z+s*1.48,5.6,.21,iron);
        for(const a of [.72,2.21])panel(a*s,2.19,1.28,.72,.18,glass,8);
        // Folded zinc gutter and downpipe below the low edge of each slope.
        near.solid(P,x,h-.38,z+s*7.02,24.99,.25,.28,stone,0,iron);
        near.solid(P,x-k*11.65,0,z+s*6.73,.23,h-.21,.51,stone);
        const wall=wallTrim(near,(u,y,d)=>P(x+u,y,z+s*(6.5+d)));
        // Stick to the 3 m window rhythm of the timber shed. Stop the
        // plinth on both sides of the personnel door.
        const bays=s<0?9:8;
        for(let m=0;m<=bays;m++){
          const u=(m/bays-.5)*23.66;
          wall.panel(u,0,.19,h-.23,trim);
          if(m===bays||s<0&&m===4)continue;
          wall.panel(u+11.83/bays,.03,23.66/bays,.37,stone,.07);
        }
        wall.panel(0,h-.62,24,.31,trim,.11);
        wall.panel(0,2.84,24,.19,paint,.12);
        // Rooflight flashing follows the exact pitched plane of gable().
        const roof=(u,t,lift)=>P(x+u,h+4.1-4.27*t+lift,z+s*7.1*t);
        const pane=(layer,a,b,l,r,lift,col,type=0)=>layer.face(col,[
          roof(a,l,lift),roof(b,l,lift),roof(b,r,lift),roof(a,r,lift)],type);
        pane(yard,-12.55,12.55,0,.055,.05,stone);
        const count=pattern+1,radius=5.72/count;
        for(let m=0;m<count;m++){
          const u=23*(m+.5)/count-11.5,bars=count===1?6:3;
          pane(yard,u-radius-.21,u+radius+.21,.25,.61,.06,stone);
          pane(yard,u-radius,u+radius,.28,.58,.1,0x537282,8);
          for(let a=1;a<bars;a++){
            const v=u+radius*(2*a/bars-1);
            pane(near,v-.07,v+.07,.28,.58,.13,cream);
          }
          pane(near,u-radius,u+radius,.422,.438,.14,trim);
        }
        for(const u of [-11,-7,-3,1,5,9])pane(near,u-.07,u+.07,.63,.985,.04,0x65717b);
      }
      shed();
    }
    for(const k of sides)yard.solid(P,46,-8,z+k*5,1.7,8.81,1.7,iron);
  }
  // Fixed local sequence so neighbouring settlement edits never reshuffle
  // the berths. Hulls scale about the stern, keeping the swim step by the dock.
  let seed=1393;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const paints=[cream,snow,0x923a34,0x303f58,0x356069,snow];
  for(let j=0;j<4;j++){
    const z=j*49-74;
    g.solid(P,95,-2.2,z,102,1.1,6,timber,0,timber,0,13);
    yard.face(0x736f65,[P(45,.13,z-1.9),P(53,-1,z-1.9),P(53,-1,z+1.9),P(45,.13,z+1.9)]);
    for(const k of sides){
      strip(yard,96,-1.02,z+k*2.74,99,.38,0x614c3a);
      for(let i=0;i<=8;i+=2){
        const x=50+i*12;
        yard.solid(P,x,-2.04,z+k*7.3,1.15,.86,8.64,0x645447,0,timber);
        near.solid(P,x,-4.68,z+k*11.4,.83,4.05,.88,iron,0,cream);
      }
    }
    for(let i=0;i<8;i++){
      near.solid(P,56+i*12,-4.3,z,.86,3.73,1.15,iron,0,stone);
      for(const k of sides){
        if(rand()<.23)continue;
        const kind=rand(),sail=kind<.49,skiff=kind>.80;
        const length=(skiff?.48:sail?.88:.71)+rand()*.29;
        const beam=(skiff?.6:sail?.75:.93)+rand()*.21;
        const h=skiff?.77:sail?1.35:1.87;
        const x=56+i*12+rand()*1.4-.7,stern=3.94+rand()*.65;
        const hull=(a,b,q)=>P(x+a*beam,b-3.54,z+k*(stern+(q+6)*length));
        // Keep shots through the air over the foredeck clear. Raised parts
        // are struck separately but sink and restore with the hull.
        const [cx,,cz]=hull(0,0,.65);
        const owner=register(cx,cz,5.14*beam,13.3*length,h);
        const boat=track(owner,-1,'ship',[yard,near]);
        owner.crown=[];
        const raised=(q,w,d,bottom,eaves)=>{
          const [x,,z]=hull(0,0,q);
          owner.crown.push({x,z,w:w*beam/2,d:d*length/2,dx:1,dz:0,bottom,eaves,rise:0});
        };
        const col=paints[floor(rand()*paints.length)];
        const cover=rand()<.5?0x506579:0x8c4e3e;
        // A flared bow and the coloured boot stripe under the topsides.
        const outline=[[-2,-6],[-2.57,-1],[-2.27,3.25],[0,7.3],[2.27,3.25],[2.57,-1],[2,-6]];
        const mid=hull(0,h,0);
        for(let a=0;a<outline.length;a++){
          const [u,r]=outline[a],[w,t]=outline[(a+1)%outline.length];
          const A=hull(u,h,r),B=hull(w,h,t);
          const C=hull(w*.93,.32,t*.94),D=hull(u*.93,.32,r*.94);
          yard.face(col,[A,B,C,D],7);
          yard.face(iron,[D,C,hull(w*.8,-1,t*.88),hull(u*.8,-1,r*.88)]);
          yard.face(skiff?timber:snow,[A,B,mid]);
          // Return the gunwale inwards over the deck, with a dark rubbing
          // strip riding the same flare on both sides of the stem.
          const rim=(u,r)=>hull(u*.91,h+.13,r*.93);
          near.face(iron,[A,B,hull(w,h+.13,t),hull(u,h+.13,r)]);
          near.face(skiff?cream:timber,[hull(u,h+.13,r),hull(w,h+.13,t),rim(w,t),rim(u,r)]);
        }
        const deck=(u,y,q,w,d,c)=>near.face(c,[hull(u-w/2,y,q-d/2),hull(u+w/2,y,q-d/2),
          hull(u+w/2,y,q+d/2),hull(u-w/2,y,q+d/2)]);
        // Flush forepeak locker, inset lid and recessed pull.
        deck(0,h+.025,4.47,1.72,1.48,iron);
        deck(0,h+.05,4.47,1.48,1.24,skiff?cream:stone);
        deck(0,h+.075,4.12,.45,.15,iron);
        for(const sign of sides){
          const a=sign*1.64,b=sign*3.2;
          near.solid(hull,a,h,-5.69,.22,.26,.46,stone);
          near.face(cream,[hull(a,h+.23,-5.69),hull(a+.11,h+.23,-5.69),
            P(x+b+.11,-1,z+k*2.68),P(x+b,-1,z+k*2.68)]);
          // Paired navigation lamps reverse with the berth heading.
          near.solid(hull,sign*2.13,h,2.68,.31,.29,.49,iron,0,sign*k>0?0xc54637:0x389e78,0,9);
        }
        if(skiff){
          yard.solid(hull,0,h,-1.05,3.48,.13,8.35,iron);
          for(const q of [-3.59,.68]){
            near.solid(hull,0,h+.1,q,4.08,.32,1.04,cream);
            raised(q,4.08,1.04,h,h+.42);
            deck(0,h+.45,q,3.58,.74,timber);
          }
          for(const u of [-.94,0,.94])deck(u,h+.16,-1.05,.7,7.91,0x816851);
          yard.solid(hull,0,.36,-6.24,1.31,1.12,1.21,iron);
          near.solid(hull,0,1.48,-6.24,1.18,.24,1.1,slate,0,cover);
          near.solid(hull,0,.02,-6.55,.54,.36,.53,iron);
          raised(-6.24,1.31,1.21,0,1.72);
        }else{
          const roof=h+(sail?.8:1.61);
          raised(.57,3.56,5.29,h,roof+(sail?0:.19));
          raised(-3.88,3.33,2.89,h,h+.26);
          yard.solid(hull,0,h,.57,3.56,roof-h,5.29,cream);
          // Framed side glazing with a raked leading pane and divided windshield.
          for(const s of sides){
            const pane=(u,q,t)=>hull(s*u,h+(roof-h)*t,q);
            for(const q of [-1.86,-.23,1.4])near.face(glass,[pane(1.81,q,.22),pane(1.81,q+1.48,.22),
              pane(1.81,q+(q>1?1.11:1.48),.86),pane(1.81,q,.86)],8);
            near.face(glass,[pane(.08,3.25,.22),pane(1.6,3.25,.22),pane(1.6,3.25,.86),pane(.08,3.25,.86)],8);
          }
          yard.solid(hull,0,h,-3.88,3.33,.26,2.89,timber,0,sail?timber:cover);
          if(sail){
            near.solid(hull,0,roof,-.42,2.21,.1,1.74,glass);
            const mast=11.2+length*5;
            raised(1.44,.21,.18,roof,roof+mast);
            yard.solid(hull,0,roof,1.44,.21,mast,.18,cream);
            near.solid(hull,0,roof+.45,-1.36,.47,.52,5.79,cover);
            near.solid(hull,0,roof+mast*.52,1.44,2.84,.13,.17,stone);
            for(const q of [-5.58,6.83])near.face(cream,[hull(-.04,roof+mast,1.44),
              hull(.04,roof+mast,1.44),hull(.04,h,q),hull(-.04,h,q)]);
            for(const s of sides)near.face(cream,[hull(0,roof+mast,1.44),
              hull(.084,roof+mast,1.44),hull(2.29*s,h,-.74),hull(2.29*s-.085,h,-.74)]);
          }else{
            yard.solid(hull,0,roof-.04,.56,3.83,.23,5.58,snow);
            near.solid(hull,0,roof+.19,-.36,2.67,.37,2.06,cover);
            raised(-.36,2.67,2.06,roof+.19,roof+.56);
            near.solid(hull,0,roof+.19,1.59,.37,.55,.32,stone);
            near.solid(hull,0,roof+.74,1.59,2.45,.21,.33,cream);
          }
        }
        boat();
      }
    }
  }
  g.solid(P,171,-8,8,9,10,235,stone,13,stone,0,13);
  g.solid(P,116.25,-8,121,100.5,10,9,stone,13,stone,0,13);
  yard.solid(P,174,2,8,1.46,.96,235,cream);
  yard.solid(P,119,2,124,106,.96,1.46,cream);
  for(let i=0;i<15;i++){
    const z=-102+15.3*i;
    strip(near,170,2.07,z,6.64,.25,iron);
    yard.solid(P,166.48,-5,z,1.48,7.51,1.49,iron,0,cream);
  }
  // Keep the navigation light and its gallery on the breakwater's damage
  // plane so debris lands on the stone cap above the water.
  const beacon=track(register(-1849,6757,5.3,5.3,3.54+11.9),3.54+2,'tower',[g,yard,near]);
  drum(g,P,171,2,-103,2.83,7.3,snow,2,10,false,13);
  drum(g,P,171,9.3,-103,2.55,.54,0xdd4939);
  drum(g,P,171,9.84,-103,1.55,1.41,glass,1.55,10,false,8);
  drum(g,P,171,11.25,-103,1.94,.65,0xdd4939,0);
  const radial=(i,r,y)=>P(171+r*cos(i*PI/5),y,-103+r*sin(i*PI/5));
  for(let i=0;i<10;i++){
    const band=(layer,r,y,t,col,type=0)=>layer.face(col,[radial(i,r,y),radial(i+1,r,y),
      radial(i+1,r,y+t),radial(i,r,y+t)],type);
    band(yard,1.57,10.23,.57,0xff6347,9);
    band(near,2.44,10.19,.09,iron);
    band(near,2.44,10.65,.11,iron);
    // Carry the gallery on triangular outriggers. The attachment radius
    // follows the taper of the painted concrete shaft.
    near.face(iron,[radial(i,2.11,8.47),radial(i,2.51,9.3),radial(i,2,9.3)]);
    const tower=(j,h,d)=>radial(i+j,2.83-.83*(h-2)/7.3+d,h);
    near.face(0xb94437,[tower(0,6.3,.04),tower(1,6.3,.04),tower(1,7.15,.04),tower(0,7.15,.04)]);
    if(i===4){
      // The shaft has a corner facing due west, so place the hatch on
      // the adjoining flat, halfway between the two gallery brackets.
      const A=4.5*PI/5;
      const face=wallTrim(near,(u,h,d)=>{
        const radius=(2.83-.83*(h-2)/7.3)*cos(PI/10)+d;
        return P(171+radius*cos(A)-u*sin(A),h,-103+radius*sin(A)+u*cos(A));
      });
      face.panel(0,2,1.34,2.46,iron);
      face.panel(0,2.08,1.14,2.24,0xa74136,.09);
      face.panel(.34,3.13,.24,.09,cream,.13);
    }
    for(const r of [1.58,2.44]){
      const top=r<2?11.25:10.76;
      near.face(iron,[radial(i-.05,r,9.84),radial(i+.05,r,9.84),
        radial(i+.05,r,top),radial(i-.05,r,top)]);
    }
  }
  beacon();
}
function observatory({zone,ground,register}){
  const layers=zone('Haldor Observatory'),[g,d,near]=layers;
  const y=3100,P=frame(7100,y,850);
  // The retaining wall follows a cut summit. Rock and snow aprons bridge
  // from its base to the steep local elevation field along every edge.
  const rim=[[-46,-33],[-28,-38],[30,-38],[46,-26],[46,21],[37,32],[10,34],[-31,34],[-46,23]];
  for(let i=0;i<rim.length;i++){
    const [x,z]=rim[i],[u,v]=rim[(i+1)%rim.length];
    g.face(0x8d9295,[P(x,0,z),P(u,0,v),P(0,0,0)],13);
    g.face(0x686c72,[P(x,-59,z),P(u,-59,v),P(u,0,v),P(x,0,z)],13);
    const n=Math.ceil(hypot(u-x,v-z)/7);
    for(let j=0;j<n;j++){
      const edge=(k,r)=>{
        const a=x+(u-x)*k/n,b=z+(v-z)*k/n;
        if(!r)return P(a,-1.5-2.8*abs(sin(1.23*a+b)),b);
        const t=1.45+.15*sin(12*a+b);
        const p=P(a*t,0,b*t);
        p[1]=ground(p[0],p[2])-7;return p;
      };
      const a=edge(j),b=edge(j+1),c=edge(j,1),e=edge(j+1,1);
      g.face(0xd7dce1,[a,b,c],14);
      g.face(0xd7dce1,[b,c,e],14);
    }
    const ax=u-x,az=v-z,l=hypot(ax,az);
    const F=frame(7100+x,y,850+z,ax/l,az/l);
    g.solid(F,l*.5,0,0,l,.52,.68,stone);
    d.solid(F,l*.5,1.4,0,l,.1,.14,iron);
    for(let u=0;u<l;u+=4.25)d.solid(F,u,0,0,.13,1.52,.13,iron);
  }
  register(7100,850,94,73,y);
  // Tower debris uses the elevated deck as its floor, even where the
  // mountain drops away below the retaining wall.
  const structure=(x,z,w,l,h,rise=0,crown)=>{
    const lot=register(7100+x,850+z,w,l,y+h,rise);
    if(crown)lot.crown=crown;
    return track(lot,y,'tower',layers);
  };
  const fitting=(x,z,w,l,base,h)=>({x:7100+x,z:850+z,w:w/2,d:l/2,
    dx:1,dz:0,bottom:y+base,eaves:y+base+h,rise:0});
  const link=structure(21,7,13,29,6);
  g.solid(P,21,0,7,13,6,29,cream,11,slate);
  for(const k of sides)d.solid(P,21+k*6.36,6,7,.28,.33,29,stone);
  // The service passage links the lab to the south telescope. Keep
  // the roof walk and its seams clear of the dome's rotation ring.
  for(let j=0;j<4;j++){
    const t=-3+j*2.08;
    near.face(stone,[P(15,6.05,t),P(27,6.05,t),P(27,6.05,t+.1),P(15,6.05,t+.1)]);
    for(const side of sides)near.face(0xb59762,[P(21+side*1.1,6.05,t),P(21+side*1.27,6.05,t),
      P(21+side*1.27,6.05,t+1.91),P(21+side*1.1,6.05,t+1.91)]);
  }
  link();
  for(const [x,z,r,entrance] of [[-21,11,17.3,0],[25,16,10.1,5],[29,-19,8.7,4]]){
    const base=r*.97;
    const dome=structure(x,z,r*2,r*2,base+r*.67,r*.33+.91);
    drum(g,P,x,.04,z,r*1.12,.41,slate,r*1.12,20);
    drum(g,P,x,.44,z,r*.94,base-.44,stone,r*.94,20,false,13);
    for(let k=0;k<16;k++){
      const a=PI*k/8;
      d.solid(P,x+r*.93*cos(a),.24,z+r*.93*sin(a),.89,base-3,.89,0x73797b);
    }
    drum(g,P,x,base-3.72,z,r*.98,3,glass,r*.98,20,false,8);
    drum(g,P,x,base-.84,z,r+1.11,1.82,slate,r+1.11,20);
    const globe=(i,j,R=r)=>{
      const a=i*PI/12,b=j*PI/16;
      return P(x+R*cos(a)*cos(b),base+.91+R*sin(b),z+R*sin(a)*cos(b));
    };
    for(let i=0;i<24;i++)for(let j=0;j<8;j++){
      const aperture=(i===10||i===11)&&j>0;
      // The final course closes on one vertex at the zenith.
      const skin=[globe(i,j),globe(i+1,j),globe(i+1,j+1)];
      if(j!==7)skin.push(globe(i,j+1));
      // The bottom course collects runoff around the rotation track.
      const enamel=j===0?0xb1bdc2:i%3===0?0xc9d1d3:snow;
      g.face(aperture?0x26303c:enamel,skin,aperture?0:7);
      if(!aperture&&j%2){
        const seam=(a,b)=>globe(i+a,j+b,r+.053);
        near.face(0x87939b,[seam(0,0),seam(1,0),seam(1,.044),seam(0,.044)]);
      }
    }
    for(const k of sides)d.solid(P,x+k*.53*r,0,z-r*.9,1.2,base,1.35,cream);
    drum(d,P,x,base-4.2,z,r*1.031,.66,iron,r*1.031,24);
    drum(d,P,x,base-.6,z,r*1.09,.33,0x9e4f37,r*1.09,24);
    // Raised shutter tracks and the folded seams of the aluminium gores.
    // Taper them into the last course, leaving the zenith clear.
    for(const i of [0,3,6,9,10,12,15,18,21]){
      const rail=i===10||i===12,w=rail?.11:.047,R=r+(rail?.36:.13);
      for(let j=rail?1:0;j<7;j++)for(const k of sides){
        d.face(rail?(k<0?iron:stone):0xabb7be,
          [globe(i+k*w,j,r-.08),globe(i,j,R),globe(i,j+1,R),globe(i+k*w,j+1,r-.08)]);
      }
    }
    // Optical tube and stepped lens cell through the viewing slit.
    const a=11*PI/12,b=3*PI/16;
    const tube=(u,v,w)=>P(x+(v*cos(b)-w*sin(b))*cos(a)-u*sin(a),
      base+.91+v*sin(b)+w*cos(b),z+(v*cos(b)-w*sin(b))*sin(a)+u*cos(a));
    drum(d,tube,0,r*.91,0,r*.133,r*.17,iron,r*.133,10,false);
    drum(d,tube,0,r*1.075,0,r*.15,r*.045,cream);
    drum(d,tube,0,r*1.12,0,r*.123,.04,0x193443);
    // Recessed lens, retaining ring and three spiders inside the hood.
    const lens=(j,radius,t)=>tube(radius*r*cos(j*PI/8),r*1.12+.04+t,radius*r*sin(j*PI/8));
    for(let j=0;j<16;j++){
      near.face(0x485761,[lens(j,.121,.01),lens(j+1,.121,.01),lens(j+1,.113,.15),lens(j,.113,.15)]);
      near.face(0x255774,[lens(j,.112,.024),lens(j+1,.112,.024),lens(0,0,.024)]);
    }
    for(const j of [0,16/3,32/3])
      near.face(iron,[lens(j-.12,.112,.096),lens(j+.12,.112,.096),lens(0,0,.096)]);
    // Glazing bars sit at the joints of the gallery's twenty glass panes.
    for(let i=0;i<20;i++){
      const angle=i*PI/10,c=cos(angle),s=sin(angle);
      const F=frame(7100+x,y,850+z,c,s);
      d.solid(F,r*.98,base-3.6,0,.23,2.8,.19,cream);
      // Work on the flat chord rather than an arc. All seals and
      // inspection hatches then sit flush against their drum panels.
      const mid=angle+PI/20,depth=cos(PI/20),width=r*2*sin(PI/20);
      const chord=radius=>(u,h,d)=>{
        const R=radius*depth+d;
        return P(x+R*cos(mid)-u*sin(mid),h,z+R*sin(mid)+u*cos(mid));
      };
      const gallery=wallTrim(near,chord(r*.98));
      if(i%5===3)gallery.grille(0,base-3.55,width*.84,2.51,7,stone);
      else{
        gallery.panel(0,base-3.52,width*.91,2.53,i%3?0x344e61:0x526674,.045,8);
        gallery.panel(0,base-1.83,width*.97,.11,iron,.09);
        gallery.panel(0,base-3.52,.12,2.51,stone,.09);
      }
      if(i===entrance){
        const door=wallTrim(near,chord(r*.94));
        const width=min(2.07,r*.172);
        door.panel(0,.45,width,2.99,slate);
        door.panel(0,.52,width-.2,2.79,0x954f38,.09);
        door.panel(0,2.19,width*.61,.71,glass,.13,8);
        door.panel(width*.26,1.58,.41,.11,cream,.16);
        door.sill(0,3.46,width+.26,.19,iron,.43);
      }
      if(i%5===0){
        d.solid(F,r+.58,base-1.57,0,.94,.84,1.52,iron);
        d.solid(F,r+1.03,base-1.45,0,.14,.57,1.13,0xc48839);
      }
    }
    dome();
  }
  const arrays=[];
  const mast=structure(-37,-29,3.2,3.2,44,0,arrays);
  g.solid(P,-37,0,-29,3.1,44,3.1,cream);
  for(let i=0;i<4;i++){
    g.solid(P,-37,8+i*10,-29,3.21,4,3.21,0xbf4132);
    d.solid(P,-37,16+i*9,-29,9,.64,1.76,slate);
    arrays.push(fitting(-37,-29,9,1.76,14.65+i*9,2.99));
    for(const k of sides){
      const x=-37+k*4,h=16+i*9;
      d.solid(P,x,h-1.35,-29,.31,2.99,.37,iron);
      for(const t of sides)d.solid(P,x,h-.64,-29+t*.29,.76,2.13,.28,cream);
      const strut=(a,b)=>P(-37+k*a,h+b,-29);
      near.face(iron,[strut(1.51,-2.61),strut(3.74,0),strut(3.44,0),strut(1.51,-2.24)]);
    }
  }
  // A single service ladder feeds all four aerial galleries.
  const ladder=wallTrim(near,(u,h,d)=>P(-37+u,h,-30.61-d));
  for(const k of sides)ladder.panel(k*.44,0,.11,43.64,iron,.21);
  for(let i=0;i<83;i++)ladder.panel(0,.37+.52*i,.95,.085,iron,.23);
  for(let i=0;i<12;i++)for(const k of sides){
    const bracket=(d,h)=>P(-37+k*.44,i*3.88+h,-30.55-d);
    near.face(iron,[bracket(0,0),bracket(.3,0),bracket(.3,.16),bracket(0,.16)]);
  }
  mast();
  const rooftop=[fitting(10,-14,19.2,19.2,8,.83)];
  const lab=structure(-9,-13,63,19,8,0,rooftop);
  g.solid(P,-9,0,-13,63,8,19,cream,12,iron);
  for(const k of sides)d.solid(P,-9,8,-13+k*9.36,63,.31,.28,stone);
  const north=wallTrim(near,(u,h,d)=>P(u,h,-22.5-d));
  for(let j=0;j<=21;j++)north.panel(-40.36+j*2.986,0,.16,7.84,stone);
  for(const h of [.13,2.86]){
    for(const [a,b] of [[-40.5,-26.85],[-21.15,.15],[5.85,22.5]])
      north.sill((a+b)/2,h,b-a,.21,slate);
  }
  for(const h of [5.86,7.7])north.sill(-9,h,63,.21,h>7?stone:slate);
  for(const x of [-24,3]){
    north.panel(x,0,5.7,4.94,slate,.11);
    north.panel(x,.1,5.31,4.52,stone,.15,-4);
    north.sill(x,4.94,6.27,.26,0xbd643d,.63);
    for(const k of sides)north.panel(x+k*2.37,.8,.19,1.29,0xeab150,.21);
  }
  const intake=wallTrim(near,(u,h,d)=>P(-40.5-d,h,-13+u));
  for(let i=-1;i<=1;i++){
    intake.grille(i*5.86,1.21,4.82,5.33,14,0x627079);
    intake.sill(i*5.86,6.54,5.12,.23,snow,.48);
  }
  for(let i=0;i<4;i++){
    const x=-31+i*8.5;
    rooftop.push(fitting(x,-12,6.14,7.2,8,1.98));
    d.solid(P,x,8,-12,6.14,1.8,7.2,0x32465a);
    for(const k of sides){
      d.solid(P,x+k*2.98,9.8,-12,.18,.18,7.2,stone);
      d.solid(P,x,9.8,-12+k*3.49,5.8,.18,.22,stone);
    }
    for(let j=-2;j<=2;j++)d.solid(P,x,9.8,-12+j*1.27,5.8,.12,.09,iron);
    for(let j=-2;j<=2;j++){
      const a=x+j*1.16;
      near.face(0x93a7af,[P(a-.043,9.84,-15.5),P(a+.043,9.84,-15.5),
        P(a+.043,9.84,-8.5),P(a-.043,9.84,-8.5)]);
    }
    for(const side of sides){
      const bank=wallTrim(near,(u,h,d)=>P(x+u,h,-12+side*(3.6+d)));
      bank.grille(0,8.19,5.72,1.38,5,stone);
    }
  }
  const helipad=frame(7110,y+8.1,836);
  drum(g,helipad,0,-.1,0,8.1,.1,iron,8.1,20,false);
  drum(g,helipad,0,0,0,9.6,.42,slate,9.6,20);
  drum(g,helipad,0,.42,0,8.16,.08,0xd5a346,8.16,20);
  drum(g,helipad,0,.51,0,7.64,.08,slate,7.64,20,true,0,13);
  for(const k of sides)g.solid(helipad,k*2.1,.59,0,1.19,.08,7.61,snow);
  g.solid(helipad,0,.59,0,3.16,.08,1.37,snow);
  for(let i=0;i<10;i++){
    const x=9*cos(i*PI/5),z=9*sin(i*PI/5);
    d.solid(helipad,x,.42,z,.53,.14,.53,iron);
    d.solid(helipad,x,.56,z,.32,.17,.32,0x76d1a7,9,0x76d1a7,0,9);
    for(const side of sides){
      const pad=(u,r)=>helipad((r*x-u*z)/9,.47,(r*z+u*x)/9);
      const a=side*.57,b=side*1.76;
      near.face(0xc8b895,[pad(a,8.24),pad(b,8.24),pad(b,8.42),pad(a,8.42)]);
    }
  }
  lab();
}
export function buildLandmarks(world){
  crofts(world);crossing(world);oldQuay(world);city(world);marina(world);observatory(world);
}
