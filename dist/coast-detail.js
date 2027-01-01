// These finishes belong to the existing visual batches. They follow the
// local coordinates of each vessel, dock, lighthouse or rotating hub.
import {Vector3} from './three.module.js';

const V=(...xyz)=>new Vector3(...xyz),sides=[-1,1],tau=2*Math.PI;
const steel=0x6c787d,iron=0x323e44,black=0x1a262a,ivory=0xe1ded0,
  safety=0xe7b844,orange=0xd75926,glass=0x264056,rubber=0x23272a;

// Reuse the same profiles at each berth. Close the seam with the first
// point so adjacent panels meet even when the mesh is split for damage.
function profile(n){
  const points=Array.from({length:n},(_,i)=>[Math.sin(i*tau/n),Math.cos(i*tau/n)]);
  points.push(points[0]);
  return points;
}
const drum=profile(8),lens=profile(10),bearing=profile(12),ring=profile(16);
const gallery=Array.from({length:30},(_,i)=>{
  const a=i*tau/30,b=a+.21*tau/10;
  return [[Math.sin(a),Math.cos(a)],[Math.sin(b),Math.cos(b)]];
});
const galvanized=[0x778184,0x909795,steel,0x798688,0x839192];
const faded=[0xd69940,safety,0xe3b956,0xd5a741,0xedc774];
const panes=[glass,0x345163,glass,0x406074,0x314c5c];

// Flat panels are drawn only on their exposed faces. A positive normal
// points to starboard along X, or south along Z for a vessel in port.
function facingX(g,x,y,z,w,h,c){
  g.quad([x,y,z-w/2],[x,y+h,z-w/2],[x,y+h,z+w/2],[x,y,z+w/2],c);
}
function facingZ(g,x,y,z,w,h,c){
  g.quad([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c);
}

// Folded angle stock has two exposed leaves. Keep the extents of a
// square rail, with the open corner facing the inside of the walkway.
function upright(g,x,y,z,w,h,d,s,c){
  facingZ(g,x,y-h/2,z+s*d/2,s*w,h,c);
  facingX(g,x+w/2,y-h/2,z,d,h,c);
}
function rail(g,x,y,z,w,h,d,s,c){
  facingZ(g,x,y-h/2,z+s*d/2,s*w,h,c);
  g.plate(x,y+h/2,z,w,d,c);
}

export function ferryEquipment(g){
  const {box,plate,quad,beam}=g;
  for(const s of sides){
    const at=(x,y,z)=>V(x*s,y,z);
    // Under the vehicle deck the rubbing band meets a row of scuppers.
    // A rolled lip around each opening leaves a thin dark recess.
    for(let i=0;i<13;i++){
      const z=-23.6+i*5.28;
      const patina=(i*3+(s+1))%5;
      facingX(g,11.724*s,6.99,z,s*1.63,.47,galvanized[patina]);
      facingX(g,11.752*s,7.08,z,s*1.39,.31,black);
      facingX(g,11.77*s,7.09,z,s*.11,.3,ivory);
      // Salt and runoff extend down from the low corner of each drain.
      const lip=z+.48*s,fall=6.74-.14*patina;
      quad([11.72*s,fall,lip],[11.72*s,7,lip-.13*s],
        [11.72*s,7,lip+.29*s],[11.72*s,fall-.23,lip+.09*s],0x806452);
    }
    // Fairleaders at the raised bow and draft scales on the upright
    // hull section. Keep the marks tangent to the sloping forefoot.
    const bow=(z,y,d)=>[s*(3.3+(z+66)*4/9+d),y,z];
    for(const [z,w,h,d,c] of [[-63.6,3.17,1.28,.035,steel],[-63.44,2.84,.92,.07,black]]){
      const y=7.83-h/2;
      const a=s>0?z:z+w,b=s>0?z+w:z;
      quad(bow(a,y,d),bow(a,y+h,d),bow(b,y+h,d),bow(b,y,d),c);
    }
    for(const z of [-25,41.2])for(let i=0;i<12;i++){
      const w=i%4===0?.93:i%2===0?.58:.32;
      facingX(g,11.738*s,.8+i*.31,z+w/2,s*w,.103,ivory);
    }
    // Shaded deck edge, wheelhouse wipers and sun visors. The forward
    // windshield leans out from -39.68 to -40.08 metres.
    facingX(g,s*10.014,15.51,3,s*86.5,.16,iron);
    box(8.37*s,22.04,-39.54,1.51,.24,1.15,iron);
    for(let j=0;j<4;j++){
      const x=.98+j*1.96;
      beam(at(x-.53,21.89,-40.17),at(x+.26,20.42,-39.93),.069,.066,black);
      beam(at(x-.41,20.35,-39.94),at(x+.69,20.52,-39.97),.07,.082,iron);
    }
    // Painted walkways with a non-slip centre strip, evacuation arrows,
    // external fire cabinets and ring buoys on the observation terrace.
    for(const z of [-29.9,5.8,35.2]){
      plate(9.29*s,16.49,z,1.24,9.5,0x767c78);
      for(const u of [-.56,.56])plate((9.29+u)*s,16.52,z,.09,9.5,safety);
      for(let j=0;j<3;j++){
        const a=z-3+3*j,x=s*9.29;
        g.triangle([x-.36,16.55,a+.54],[x+.36,16.55,a+.54],[x,16.55,a-.24],ivory);
      }
    }
    box(7.19*s,19.01,30.47,.72,1.15,.5,0xb03c24);
    facingZ(g,7.19*s,19.03,30.737,.49,.14,ivory);
    const buoy=(i,r)=>[s*7.83,19.04+r*ring[i][1],34.66+s*r*ring[i][0]];
    for(let i=0;i<16;i++)quad(buoy(i,.5),buoy(i+1,.5),buoy(i+1,.29),buoy(i,.29),i%4===0?ivory:orange);
    for(let j=0;j<4;j++)plate(5.36*s,19.17,32.01+j*.19,3.83,.14,0x916b51);
    // Paired thermal wraps, exhaust screens and diagonal stiffeners.
    for(let i=-2;i<=2;i++)plate(s*2.14+i*.37,29.1,16,.09,Math.sqrt(1.28-(i*.37)**2)*2,steel);
    for(const z of [12.53,19.47]){
      beam(at(4.17,19.4,z),at(4.17,25.27,32-z),.13,.13,steel);
      box(5.57*s,19.1,z,.14,1.05,.14,safety);
    }
    box(5.57*s,19.59,16,.12,.11,7.02,safety);
    // Service hatch and striped weather screen along the rear roof.
    for(let j=-4;j<=4;j++)plate(2.45*s,22.42,-29.6+j*.28,1.43,.15,steel);
    for(let j=0;j<4;j++){
      const x=s*(1.25+2.1*j);
      facingZ(g,x,16.98,37.06,1.78,.97,glass);
      facingZ(g,x,17.73,37.09,1.76,.12,0x738b98);
    }
  }
}

// The berth builders run along local X before their final keel rotation.
export function workboatEquipment(g,length,width,deck){
  const {quad,box,plate,beam,pole}=g;
  const large=length>50,x=-length/2,b=large?length/2-12:x+length*.39,
    w=large?11:6,h=deck+(large?6:2.4),mid=b-.37;
  // Splayed bridge fascia, front panes and overhead shades.
  const face=mid-w*.465;
  for(let i=-3;i<=3;i++){
    const z=width*i*.111;
    facingX(g,face-.02,h+.21,z,-width*.103,1.66,panes[(i+3)%5]);
    facingX(g,face-.06,h+.21,z,-.11,1.66,ivory);
    facingX(g,face-.085,h+1.62,z,-width*.102,.18,0x537585);
  }
  box(face-.18,h+2.03,0,.69,.16,width*.83,iron);
  for(const s of sides){
    const side=s*width*.335;
    // Nonskid access stairs, sill rails and weather doors.
    const door=b+w*.32;
    facingZ(g,door,deck+.04,side+s*.106,1.42*s,2.12,iron);
    facingZ(g,door,deck+.14,side+s*.14,1.19*s,1.96,steel);
    facingZ(g,door,deck+1.31,side+s*.18,.89*s,.53,glass);
    facingZ(g,door-.34,deck+1.03,side+s*.2,.41*s,.1,safety);
    for(let i=0;i<(large?7:3);i++){
      const u=x+length*(.36+.43*i/(large?6:2)),z=s*(width*.5+.036);
      facingZ(g,u,deck-.67,z,1.36*s,.29,black);
      facingZ(g,u,deck-.64,z+.036*s,.11*s,.26,ivory);
      if(large){
        facingZ(g,u,deck-1.87,z,1.52*s,.77,steel);
        facingZ(g,u,deck-1.78,z+.033*s,1.27*s,.57,black);
      }
    }
    // Radio repeaters and guards on the pilothouse roof.
    const edge=s*width*.424;
    rail(g,mid,h+3.32,edge,w*.86,.09,.09,s,iron);
    for(let i=-2;i<=2;i++)upright(g,mid+i*w*.21,h+2.91,edge,.086,.89,.09,s,steel);
    pole(mid+w*.28,h+2.48,s*width*.31,.28,.24,.49,steel,6);
    pole(mid+w*.28,h+2.97,s*width*.31,.072,.04,2.77,ivory,5);
    for(let j=0;j<2;j++)plate(mid-w*.26,h+2.54,s*(1.37+j*.32),w*.25,.18,iron);
    // An access walk and mooring fairleads along the curved foredeck.
    const front=x+.11*length;
    beam(V(front,deck+.92,s*width*.38),V(x+.29*length,deck+.92,s*width*.48),.097,.1,ivory);
    for(let i=0;i<=4;i++)upright(g,front+i*.045*length,deck+.47,s*width*(.38+i*.025),.11,.96,.1,s,steel);
    for(let i=0;i<5;i++){
      const px=front+.11*length*(i+.5)/5;
      plate(px,deck+.15,s*.2*width,.02*length,.52,iron);
      plate(px,deck+.17,s*.2*width,.02*length,.11,safety);
    }
    if(large){
      const x=length/2-4.1,z=s*1.66;
      pole(x,h+1.9,z,.67,.67,.37,steel,9);
      pole(x,h+2.26,z,.54,.54,.04,black,9);
      // Deckhouse sash rails, portholes and emergency ladder.
      for(let i=-2;i<=2;i++){
        const u=b+i*1.68;
        facingZ(g,u,deck+2.49,side+s*.04,1.02*s,1.24,steel);
        facingZ(g,u,deck+2.61,side+s*.07,.84*s,.98,glass);
        facingZ(g,u,deck+3.42,side+s*.11,.81*s,.13,0x6291a4);
        facingZ(g,u,h-1.43,side+s*.15,.12*s,.87,ivory);
      }
      for(const u of [b+4.54,b+5.31])upright(g,u,deck+3.11,side+s*.31,.09,6.2,.09,s,safety);
      for(let i=0;i<14;i++)rail(g,b+4.92,deck+.39+i*.408,side+s*.31,.78,.09,.09,s,steel);
      box(-1,deck+.46,s*7.86,55,.08,.09,iron);
    }else{
      // Tow cable winds over the winch barrel and through hanging blocks.
      const cx=x+.72*length;
      for(let i=0;i<6;i++){
        const z=s*(.14+.256*i);
        const at=(j,d)=>[cx+.68*drum[j][1],deck+1.72+.68*drum[j][0],z+d];
        for(let j=0;j<4;j++)quad(at(j,-.075),at(j+1,-.075),at(j+1,.075),at(j,.075),0xa69b80);
      }
      box(x+.9*length,deck+4.56,s*1.21,.53,.52,.39,safety);
      beam(V(x+.9*length,deck+4.54,s*1.21),V(x+.96*length,deck+1.26,s*.42),.118,.118,iron);
      for(let j=0;j<5;j++){
        const x0=x+length*(.32+j*.12);
        pole(x0,deck-.04,s*width*.48,.45,.44,.13,steel,7);
        plate(x0,deck+.13,s*width*.48,.43,.43,rubber);
      }
    }
  }
}
// Corner castings, hinge plates, keepers and a warning placard. Draw
// these only on the ends that clear the next stack or face the quay.
export function containerDoors(g,x,y,z){
  const wear=Math.abs(Math.round(x*7+y*13+z*3))%5;
  for(const s of sides){
    for(const h of [.13,2.18]){
      facingX(g,x-.032,y+h,z+s*1.075,-.24,.27,iron);
      facingX(g,x-.043,y+h+.04,z+s*.68,-.31,.11,galvanized[wear]);
    }
    facingX(g,x-.056,y+.86,z+s*.49,-.53,.093,ivory);
    facingX(g,x-.032,y+1.29,z+s*1.07,-.19,.15,steel);
  }
  facingX(g,x-.03,y+1.75,z-.32,-.34,.5,ivory);
  facingX(g,x-.05,y+1.84,z-.32,-.27,.125,wear<3?orange:safety);
}

export function shedEquipment(g,x,y,z,service){
  const {plate,box,quad}=g;
  const front=x-(service?21.73:17.56),span=service?21:13,w=service?7:4.5;
  const roof=y+(service?9.6:12.6),top=roof+(service?1:.52);
  for(let j=-1;j<=1;j++){
    const d=z+j*span,age=Math.abs(Math.round(d))%5;
    if(service){
      for(let k=1;k<=8;k++)facingX(g,front,y+.8*k,d,-13.88,.095,k<3?iron:galvanized[age]);
      for(let k=-2;k<=2;k++)facingX(g,front-.07,y+3.45,d+k*2.63,-2.12,.94,panes[(k+age+2)%5]);
      box(front+.45,y+7.96,d,1.9,.33,14.8,iron);
    }
    const back=x+(service?21:17);
    upright(g,back+.19,(y+roof-.89)*.5,d,.25,roof-y-.87,.24,1,galvanized[age]);
    for(const s of sides){
      const post=d+s*(w-.24);
      facingX(g,front-.094,y+.24,post,-.38,2.14,iron);
      for(let k=0;k<3;k++){
        const u=y+.41+k*.61,p=(v,h)=>[front-.116,u+h+.57*v,post+v];
        quad(p(-.19,0),p(.19,0),p(.19,.31),p(-.19,.31),faded[age]);
      }
      // Recessed clerestory along the back, with a standing drainpipe.
      facingX(g,back+.043,roof-3.41,d+s*w,w*1.64,1.15,glass);
      facingX(g,back+.079,roof-2.54,d+s*w,w*1.64,.11,0x698894);
    }
    // Dock door numbers use one to three reflective bars at speed.
    for(let k=0;k<j+2;k++)facingX(g,front-.17,y+5.52,d+.37*(k-(1+j)*.5),-.22,.91,ivory);
  }
  for(let i=0;i<(service?4:3);i++){
    const d=z+(i-(service?1.5:1))*(service?19:13);
    if(service)for(let j=-2;j<=2;j++)plate(x+j*4.94,top+.032,d,4.45,2.58,panes[(Math.abs(Math.round(z))+2+i+j)%5]);
    for(let j=-2;j<=2;j++)plate(x+j*4.94,top+.069,d,.13,2.8,ivory);
    for(const s of sides)plate(x,top+.058,d+s*1.28,25.29,.13,steel);
  }
  const rows=service?13:8;
  for(let j=-rows;j<=rows;j++)plate(x,roof+.037,z+2.83*j,service?43.5:35.5,.105,0x494f53);
}

export function quayEquipment(g,z){
  const {box,plate}=g;
  for(const s of sides){
    for(let i=0;i<8;i++){
      const x=867+i*18,d=z+10.51*s;
      for(const q of [-.43,.43]){
        facingZ(g,x+q,.25,d+s*1.073,s*.17,3.09,steel);
        plate(x+q,4.18,d,.25,.25,iron);
      }
      if(i%2===0){
        // A ladder between the pile and the next bollard.
        for(const q of [-.52,.52])upright(g,x+4+q,2,z+11.12*s,.12,3.3,.16,s,safety);
        for(let k=0;k<7;k++)facingZ(g,x+4,.51+k*.44,z+11.19*s,1.03*s,.13,iron);
      }
      plate(x+2.14,3.53,z+s*8.84,1.61,1.18,iron);
      box(x+2.14,3.91,z+s*8.84,.62,.77,.65,steel);
      box(x+2.14,4.29,z+s*8.84,1.38,.28,.64,faded[(i+s+1)%5]);
    }
    for(let i=0;i<13;i++)plate(866+i*11.41,3.59,z+s*2.91,4.3,.14,ivory);
  }
}

export function gantryEquipment(g,z){
  const {box,beam,plate}=g;
  for(const s of sides){
    // Service walk with toe boards tracing the jib, plus the suspended
    // operator's cab and the paired sheave blocks over the spreader.
    const near=z+s*3.79;
    for(const h of [33.89,34.64])rail(g,976,h,near,53,.105,.14,s,iron);
    for(let j=0;j<=12;j++)upright(g,949.55+j*4.39,34.09,near,.12,1.19,.12,s,faded[j%5]);
    facingZ(g,988,31.13,z+s*4.021,s*78.56,1.72,0x9b602d);
    for(let i=-1;i<=1;i++)box(973+i*1.78,29,z+s*2.47,.14,3.42,.17,iron);
    box(973,28.07,z+s*2.48,5.45,.11,.17,iron);
    for(const x of [958,962]){
      box(x,33.72,z+s*1.97,1.88,.57,1.81,steel);
      for(let j=0;j<4;j++)plate(x-.59+j*.39,34.04,z+s*1.97,.15,1.63,iron);
    }
    // Raking legs, flanged bogies and weathered access doors on the
    // machinery house. The climbing ladder follows the vertical kingpost.
    for(const x of [991,1011]){
      const top=V(x+(1001-x)*.3,12,z+7.4*s);
      beam(V(x-1.42,4.47,z+s*8),top,.34,.36,0x915225);
      for(let j=-1;j<=1;j++)facingX(g,x+1.74,3.54,z+s*8+j*1.86,1.39,.92,black);
    }
    for(let i=0;i<5;i++){
      const x=1006+i*2.87;
      facingZ(g,x,34.05,z+s*4.53,2.28*s,2.69,0x616a70);
      for(let j=0;j<4;j++)facingZ(g,x,34.27+j*.53,z+s*4.57,2.06*s,.29,iron);
    }
    box(995.33,44.82,z+s*.61,.14,21.63,.12,steel);
    box(997,58.52,z+s*1.73,.31,.67,.31,0xb62520);
  }
  for(let i=0;i<36;i++)facingX(g,995.27,34.57+i*.58,z,-1.29,.12,ivory);
}

export function lanternEquipment(g,x,y,z){
  const point=(i,r,h)=>[x+lens[i][0]*r,y+h,z+lens[i][1]*r];
  const prism=[0xb68b51,0xd2a965,0xe9c37f,0xfff6cb,0xf8d395,0xddb579,0xb2894f];
  for(let i=0;i<10;i++){
    // Refracting lens prisms and sun shields sit behind the gallery.
    for(let j=0;j<7;j++){
      const h=33.18+j*.35;
      g.quad(point(i,3.327,h),point(i+1,3.327,h),point(i+1,3.327,h+.13),point(i,3.327,h+.13),
        prism[j]);
    }
    g.beam(V(...point(i,3.94,36.04)),V(...point(i+1,3.94,36.04)),.18,.18,iron);
    for(let j=0;j<3;j++){
      const [a,b]=gallery[3*i+j];
      const slat=(dir,r)=>[x+dir[0]*r,y+32.46,z+dir[1]*r];
      g.quad(slat(a,3.53),slat(a,4.63),slat(b,4.63),slat(b,3.53),galvanized[(i+j)%5]);
    }
  }
  for(const s of sides){
    // Lightning downlead and the fixings for each colour band.
    g.beam(V(x+s*5.23,y+1.13,z-2.58),V(x+s*3.46,y+30.84,z-1.67),.096,.096,iron);
    for(let i=1;i<=6;i++){
      const r=6-.3*i;
      g.box(x+s*r*.9,y+4*i,z-r*.442,.24,.17,.34,steel);
    }
  }
}

export function turbineEquipment(mast,rotor){
  // Pile walk with a gap for the ladder, handrails and weather shields.
  const at=(a,r,y)=>V(r*Math.sin(a),y,r*Math.cos(a));
  for(let i=1;i<15;i++){
    const a=i*tau/16,b=(i+1)*tau/16;
    mast.beam(at(a,7.42,10.02),at(a,7.42,11.27),.108,.13,iron);
    for(const h of [10.58,11.27])mast.beam(at(a,7.42,h),at(b,7.42,h),.115,.14,safety);
    mast.quad(at(a,5.99,10.05),at(a,7.42,10.05),at(b,7.42,10.05),at(b,5.99,10.05),steel);
  }
  for(const s of sides){
    for(let j=0;j<4;j++){
      const z=-7.82+j*2.37;
      facingX(mast,s*4.54,131.07,z,s*2.19,7.78,0xb8c3c3);
      facingX(mast,s*4.58,131.26,z,s*1.96,7.36,0xd4d8d6);
    }
    mast.box(s*3.52,140.79,.02,.11,.11,15,iron);
    for(let i=-2;i<=2;i++)mast.box(s*3.52,140.12,i*3.72,.1,1.34,.1,steel);
    mast.pole(s*1.62,139.51,7.21,.13,.11,1.86,steel,6);
    mast.box(s*1.62,141.35,7.21,1.09,.21,.24,orange);
    for(let j=0;j<9;j++)mast.plate(s*1.47,140.07,-1.87+j*.95,2.58,.49,iron);
  }
  // Each pitch bearing follows its blade, including a blade strike.
  for(let i=0;i<3;i++){
    const a=i*tau/3;
    const sin=Math.sin(a),cos=Math.cos(a);
    const point=(r,w,z)=>V(r*sin+w*cos,r*cos-w*sin,z);
    for(const [r,w,c] of [[3.69,1.54,iron],[4.08,1.38,steel]]){
      const edge=(k,d)=>point(r+d,w*bearing[k][1],w*bearing[k][0]);
      for(let k=0;k<12;k++)rotor.quad(edge(k,0),edge(k,.32),edge(k+1,.32),edge(k+1,0),c);
    }
    for(const s of sides)rotor.beam(point(10,-.94,.41*s),point(16,-1.53,.46*s),.12,.13,steel);
  }
}
