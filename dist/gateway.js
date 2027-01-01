// The airport bypass runs south of the crosswind strip, reconnecting to the
// coastal road just before the approach village. All coordinates in metres.
import * as T from './three.module.js';
import {track} from './ruins.js';

const {abs,min,max,ceil}=Math;
const sides=[-1,1],asphalt=0x515458,stone=0x969895,white=0xd9d8cb,steel=0x69747a;
const frame=(x,y,z)=>(a,b,c)=>[x+a,y+b,z+c];
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
export const expressway=[
  [2600,-245],[2735,-245],[2839,-226],[2905,-164],[2930,-61],
  [2930,120],[2930,432],[2930,910],[2930,1420],[2923,1658],
  [2883,1796],[2785,1883],[2692,1910],[2605,1910]
];
export const connectors=[
  [[2600,120],[2700,120],[2800,120],[2870,120],[2930,120],[2990,120],[3050,120]]
];
export const localStreets=[
  [[2600,-92],[2700,-92],[2800,-92]],
  [[2600,303],[2700,303],[2800,303]],
  [[2700,-92],[2700,120],[2700,303],[2705,411]],
  [[2800,-92],[2800,120],[2800,303],[2810,451]],
  [[3050,120],[3057,245],[3105,344],[3167,302],[3178,177],[3132,120],[3050,120]]
];
const road=new T.CatmullRomCurve3(expressway.map(([x,z])=>new T.Vector3(x,0,z)));
const length=road.getLength(),reserve=road.getSpacedPoints(ceil(length/20));
// Open the kerbs of the two T junctions and the four ramp mouths exactly
// where the motorway pavement starts. Leave the underpass in one piece.
export const junctions=[
  ...[expressway[0],expressway.at(-1)].map(([x,z])=>[x+5,z,0,1,12.5]),
  ...sides.flatMap(s=>sides.map(k=>[2930+s*60,120+k*5,-k,0,3.16]))
];
export function reservedLot(x,z){
  if(x<2550||x>3010||z< -300||z>1960)return false;
  if(x>=2598&&z<385)return true;
  return reserve.some(p=>(p.x-x)**2+(p.z-z)**2<39**2);
}

// A shallow vertical curve climbs to a clear span over the airport road.
// Vehicle poses, the retaining walls and the deck all use this profile.
const opening=18;
const crown=z=>7.25*(1-smooth((abs(z-120)-24)/173));
export function deckHeight(x,z,ground){return ground(x,z)+.15+.17*smooth((x-2610)/18)+crown(z)}
function axisAt(z){
  const j=reserve.findIndex(p=>p.z>=z),a=reserve[j-1],b=reserve[j];
  return a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z);
}
export function bypassHit(f){
  const {x,y,z}=f.pos;
  if(abs(z-120)>206||abs(x-2930)>26)return false;
  for(const [dir,d] of [[f.forward,0],[f.forward,7],[f.forward,-6],[f.right,4.9],[f.right,-4.9]]){
    const u=x+dir.x*d,v=z+dir.z*d,h=crown(v);
    if(h<.04||abs(u-axisAt(v))>12.9)continue;
    const above=y+dir.y*d-(f.ground?.(u,v)??(y-f.agl))-.32-h;
    if(above<1.2&&(abs(v-120)>opening||above> -2.4))return true;
  }
  return false;
}

// Single-stroke sign lettering in the near mesh. Each path uses a 4 x 6
// grid, allowing the two faces to read in opposite travel directions.
const letters={
  A:['002640','1232'],I:['0646','2620','0040'],R:['00063645443303','2340'],
  P:['00063645443303'],O:['103041453616050110'],T:['0646','2620'],
  S:['46160504133342413000'],K:['0006','460340'],L:['060040'],
  C:['461605011040'],Y:['062346','2320']
};
function board(detail,near,P,s,offset,label,exit){
  const a=s*offset;
  detail.solid(P,a,6.38,s*.415,4.73,2.13,.26,0x174d4e);
  const ink=(u,v)=>P(a+u*s,v,s*.565);
  const line=(x,y,u,v,width=.088,color=white)=>{
    const r=width*.5/Math.hypot(x-u,y-v),dx=(y-v)*r,dy=(u-x)*r;
    near.face(color,[ink(x+dx,y+dy),ink(u+dx,v+dy),ink(u-dx,v-dy),ink(x-dx,y-dy)]);
  };
  for(const k of sides){
    line(k*2.26,6.49,k*2.26,8.4,.05);
    line(-2.26,7.445+k*.95,2.26,7.445+k*.95,.05);
  }
  for(let j=0;j<label.length;j++)for(const path of letters[label[j]]){
    const x=(j-label.length*.5)*.54+.09;
    for(let p=2;p<path.length;p+=2)line(x+.09*path[p-2],7.52+.12*path[p-1],x+.09*path[p],7.52+.12*path[p+1]);
  }
  if(exit){
    line(-.42,6.69,.22,7.23,.17,0xf7ce57);
    line(.18,6.83,.18,7.26,.14,0xf7ce57);
    line(-.23,7.2,.25,7.2,.14,0xf7ce57);
  }else{
    line(0,6.68,0,7.18,.18);
    near.face(white,[ink(-.32,7.01),ink(.32,7.01),ink(0,7.32)]);
  }
}

// Reinforced deck over the service road. Follow the surveyed deck edge
// on the curved approach, leaving headroom for the vans below.
function overpass(detail,near,point,last,open){
  if(open){
    for(const u of [-11.6,-7.7,-3.85,0,3.85,7.7,11.6]){
      const strip=(a,b,h,k,c)=>detail.face(c,[last(a,h),last(b,k),point(b,k),point(a,h)]);
      strip(u,u,-1.22,-1.64,0x51595c);
      strip(u-.27,u+.27,-1.64,-1.64,0x9e9c8f);
    }
    for(const s of sides){
      const a=last(12.5*s,-1.21),b=point(12.5*s,-1.21);
      detail.face(0x97a1a1,[a,b,point(12.62*s,-1.08),last(12.62*s,-1.08)]);
      for(const u of [0,2.2,4.4,6.6,8.8,11]){
        const p=last(u*s,-1.22);
        if(u>0||s>0)near.solid(frame(...p),0,-.37,0,.18,.37,.17,steel);
      }
    }
  }
  for(const s of sides){
    const a=last(s*12.5),b=point(s*12.5),x=(a[0]+b[0])*.5,z=(a[2]+b[2])*.5;
    const dx=b[0]-a[0],dz=b[2]-a[2],r=Math.hypot(dx,dz);
    // The amber reflectors face the inward lane of each parapet.
    const P=(u,h,v)=>[x+(u*dz+v*dx)/r,(a[1]+b[1])*.5+h,z+(v*dz-u*dx)/r];
    near.solid(P,-s*.46,.53,0,.11,.21,.46,0x454c4e);
    near.face(0xe79931,[P(-s*.523,.57,-.17),P(-s*.523,.57,.17),
      P(-s*.523,.7,.17),P(-s*.523,.7,-.17)]);
  }
}
function motorway({zone,ground,poles,stamp}){
  const [g,detail,near]=zone('Airport bypass');
  const step=ceil(length/9),p=new T.Vector3(),t=new T.Vector3();
  const edges=[[],[]];
  let last;
  for(let i=0;i<=step;i++){
    // Stop at the edge of the existing asphalt at each T junction.
    const distance=5+(length-10)*i/step;
    road.getPointAt(distance/length,p);road.getTangentAt(distance/length,t);
    if(i===0||i===step){
      const [x,z]=junctions[i?1:0];
      p.set(x,0,z);t.set(i?-1:1,0,0);
    }else if(abs(abs(p.z-120)-opening)<4){
      const z=120+Math.sign(p.z-120)*opening;
      p.set(axisAt(z),0,z);t.set(0,0,1);
    }
    const {x,z}=p,dx=t.z,dz=-t.x;
    const point=(offset,h=0)=>{
      const u=x+offset*dx,v=z+offset*dz;
      return [u,deckHeight(u,v,ground)+h,v];
    };
    if(abs(z-120)<268)for(const s of sides)edges[s>0?1:0].push(point(s*12.5));
    if(last){
      const middle=(last.z+z)/2,open=abs(middle-120)<opening;
      const strip=(layer,col,a,b,h=0,k=h,kind=0)=>layer.face(col,
        [last.point(a,h),last.point(b,k),point(b,k),point(a,h)],kind,abs(a-b),last.distance,distance);
      const nose=i===2||i===step-1,median=i>=2&&i<=step-1;
      const middleStart=g.cursor;
      strip(g,median?0x736f65:asphalt,-1.36,1.36);
      g.markRoad(middleStart);
      for(const side of sides){
        // Each half has two lanes with its own painted shoulders. Adjacent
        // surfaces share vertices along the verge and centre reservation.
        const merge=abs(middle-120)>158&&abs(middle-120)<223;
        const lane=g.cursor;
        strip(g,asphalt,side*1.36,side*11.46,0,0,merge?6.44:6);
        strip(g,merge?asphalt:0x656766,side*11.46,side*12.5);
        g.markRoad(lane);
        const skirt=(P,side)=>{
          const a=P(side*12.5);a[1]=open?a[1]-1.22:ground(a[0],a[2])-.37;return a;
        };
        g.face(open?steel:0x888883,[last.point(side*12.5),point(side*12.5),skirt(point,side),skirt(last.point,side)]);
        if(median&&!nose)strip(g,0x959895,side*.61,side*.34,0,.89);
        if(abs(middle-120)<151){
          strip(detail,stone,side*12.5,side*12.5,0,.84);
          strip(detail,white,side*12.5,side*12.09,.84);
          strip(detail,steel,side*12.09,side*12.09,.84,0);
        }
      }
      if(abs(middle-120)<151)overpass(detail,near,point,last.point,open);
      if(open)strip(g,0x464b50,-12.5,12.5,-1.22);
      if(last.open!==undefined&&last.open!==open){
        const end=s=>{const a=last.point(s);a[1]=ground(a[0],a[2])-.25;return a};
        const plate=g.cursor;
        g.face(stone,[last.point(-12.5),last.point(12.5),end(12.5),end(-12.5)]);
        g.markRoad(plate,false);
        const into=open?1:-1;
        for(const u of [-11.6,-7.7,-3.85,0,3.85,7.7,11.6]){
          const bearing=frame(...last.point(u));
          detail.solid(bearing,0,-2.25,into*.23,1.22,.42,.52,0xadafa9);
          detail.solid(bearing,0,-1.83,into*.25,.81,.19,.49,0x383e41);
          near.solid(bearing,0,-2.06,into*.16,.36,.94,.38,steel);
        }
        for(const u of [-10.68,10.68]){
          const drain=frame(...last.point(u));
          near.solid(drain,0,-7.68,into*.13,.29,6.36,.31,steel);
          for(const h of [-6.8,-4.3,-1.9])near.solid(drain,0,h,into*.17,.42,.13,.39,white);
        }
      }
      if(nose){
        // The centre barrier ends low at the mouth, with a striped
        // concrete taper. Its wide end uses the next panel's vertices.
        const tip=i===2?last.point:point,stem=i===2?point:last.point;
        for(const s of sides){
          g.face(stone,[stem(s*.61),stem(s*.34,.89),tip(s*.19,.17),tip(s*.31)]);
          const a=tip(s*.92,.024),b=stem(s*.92,.024);
          const mark=(t,u)=>a.map((x,j)=>x+(b[j]-x)*t+(tip(u*s,.024)[j]-a[j]));
          for(const t of [.15,.38,.61,.84])
            near.face(0xdcb965,[mark(t,1.28),mark(t+.08,.69),mark(t+.12,.69),mark(t+.04,1.28)]);
        }
        g.face(0xc3c1af,[stem(-.34,.89),stem(.34,.89),tip(.19,.17),tip(-.19,.17)]);
        g.face(0xba8832,[tip(-.31),tip(.31),tip(.19,.17),tip(-.19,.17)]);
      }else if(median)strip(g,0xc3c1af,-.34,.34,.89);
      last={point,distance,z,open};
    }else last={point,distance,z};
    if(i%9===4){
      const P=(u,h,v)=>[x+u*dx-v*dz,deckHeight(x,z,ground)+h,z+u*dz+v*dx];
      detail.solid(P,0,.52,0,.22,10.32,.22,steel);
      detail.solid(P,0,10.78,0,5.44,.19,.22,steel);
      for(const s of sides){
        detail.solid(P,s*2.65,10.52,0,.85,.29,.42,0xc5c5b3);
        poles.push(P(s*2.65,10.51,0));
      }
    }
  }
  // Clip each taper to the actual outer edge, including the bend on
  // the north side. Sample the edge vertices to share their deck level.
  for(const s of sides)for(const k of sides){
    const verge=edges[s>0?1:0];
    const stations=Array.from({length:35},(_,i)=>5+209*i/34);
    for(const [,,z] of verge){
      const d=(z-120)*k;
      if(d>156&&d<214)stations.push(d);
    }
    stations.sort((a,b)=>a-b);
    let previous;
    for(const d of stations){
      const u=(d-5)/209,z=120+k*d;
      const j=verge.findIndex(q=>q[2]>=z),a=verge[j-1],b=verge[j],t=(z-a[2])/(b[2]-a[2]);
      const lip=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z];
      const w=3.16*(1-.9*smooth((u-.78)/.22));
      const centre=2930+(axisAt(z)-2930)*smooth(u);
      const x=centre+s*(60-47.86*smooth((u-.11)/.89));
      const edge=sign=>{
        const v=x+s*sign*w,away=s*(v-lip[0]);
        if(away<=0)return lip;
        const y=ground(v,z)+.15+.14*smooth((d-5)/14);
        return [v,y+(lip[1]-y)*smooth((4-away)/4),z];
      };
      const inside=edge(-1),outside=edge(1);
      if(previous){
        const {inner,outer,start}=previous,tip=outside===lip;
        const span=abs(inside[0]-outside[0]);
        const lane=g.cursor;
        g.face(asphalt,tip?[inner,outer,lip]:[inner,outer,outside,inside],span<5?5.4:5,span,start,d);
        g.markRoad(lane);
        const toe=([x,,z])=>[x,ground(x,z)-.12,z];
        g.face(0x756f61,[outer,outside,toe(outside),toe(outer)]);
        if(inside!==lip)g.face(0x756f61,[inner,inside,toe(inside),toe(inner)]);
        if(tip)break;
      }
      previous={inner:inside,outer:outside,start:d};stamp(x,z,10,182);
    }
  }
  // Direction boards span the carriageway rather than the adjoining streets.
  for(const [z,s] of [[515,1],[1280,-1],[1010,1]]){
    const P=frame(2930,deckHeight(2930,z,ground),z);
    for(const k of sides)detail.solid(P,k*12.14,-.4,0,.32,7.92,.32,steel);
    detail.solid(P,0,7.31,0,24.61,.41,.54,steel);
    board(detail,near,P,s,3.93,s>0?'SKALA':'CITY',false);
    board(detail,near,P,s,8.93,s>0?'AIRPORT':'PORT',z===515);
  }
}

// Width, depth and parapet heights describe the actual occupied lots.
// Loading docks face the north courts. The hotels step up towards the
// centre of the precinct, leaving the airport-facing frontage low.
const lots=[
  [2651,-181,58,42,10,'depot'],[2750,-181,61,38,12,'depot'],
  [2650,-47,56,35,18,'office'],[2633,71,27,38,30,'hotel'],[2671,76,27,32,21,'office'],
  [2730,-50,28,34,21,'office'],[2771,-51,25,37,15,'shop'],[2750,72,58,35,42,'hotel'],
  [2830,-52,25,30,9,'shop'],[2831,10,31,28,12,'shop'],[2830,73,26,30,15,'office'],
  [2651,166,54,37,24,'office'],[2634,262,26,31,15,'shop'],[2671,263,28,29,12,'shop'],
  [2750,164,58,33,33,'hotel'],[2750,259,56,32,21,'office'],
  [2831,162,27,26,9,'shop'],[2829,255,25,43,12,'office']
];
const concrete=0xbdb8aa,glass=0x466577,graphite=0x434d52;
const accent=[0x4b7779,0xb87445,0x82574c,0x5c7580,0xa84435];
const vehiclePaint=[0xe0e0dc,0x825f50,0x404957,0x44606b,0x9d3029,0x353638,0xa0a3a0];

function precinct({zone,ground,stamp,register,gardenTrees,poles,parkedCar}){
  const layers=zone('Airport quarter'),[g,detail,near]=layers;
  let seed=55987;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function tree(x,z){
    gardenTrees.push([x,ground(x,z),z,5+random()*5.2,4.1+random()*2.3,random()]);
  }
  for(const [i,[x,z,w,d,h,style]] of lots.entries()){
    const y=ground(x,z),P=frame(x,y,z),trim=accent[i%accent.length];
    const depot=style==='depot',hotel=style==='hotel',shop=style==='shop';
    const facing=z<0||z>=130&&z<220?1:-1;
    // Each raised sidewalk meets a sunken foundation. Clip the lot as one
    // unit, including canopies and roof equipment, on damage or replay.
    stamp(x,z,Math.hypot(w,d)*.57+5,142);
    g.solid(P,0,-.48,0,w+6.4,.69,d+6.4,0x92928b,0,0x92918d);
    const finish=track(register(x,z,w,d,y+h+.25),y,'commercial',layers);
    if(depot){
      g.solid(P,0,-.21,0,w,h-2,d,0x999c98,0,steel);
      g.solid(P,0,h-2.21,0,w+.28,1.68,d+.28,glass,11,graphite,h-2.21);
      g.solid(P,0,h-.53,0,w+1.24,.54,d+1.24,trim,0,0xbdbaae,0,-2);
      for(let j=-2;j<=2;j++){
        const a=j*9;
        detail.solid(P,a,.23,d/2+.24,6.41,5.39,.58,graphite);
        detail.face(0xb1ada2,[P(a-2.91,.3,d/2+.56),P(a+2.91,.3,d/2+.56),
          P(a+2.91,5.29,d/2+.56),P(a-2.91,5.29,d/2+.56)],-4);
        detail.solid(P,a,h,j%2,2.95,.68,d*.69,steel,0,0x718893,0,-1);
      }
      detail.solid(P,0,6,d/2+1.54,w*.87,.36,3.52,trim);
    }else{
      const wall=hotel?0x829ca6:shop?0xaa7865:concrete;
      const podium=hotel?6:3;
      g.solid(P,0,-.42,0,w,podium+.42,d,graphite,11,steel);
      g.solid(P,0,podium-.26,0,w+.48,.51,d+.48,trim);
      const inset=hotel?2.5:1.1;
      const a=w-inset*2,b=d-inset*2;
      g.solid(P,0,podium+.24,0,a,h-podium-.24,b,wall,hotel?11:12,graphite);
      g.solid(P,0,h-.47,0,a+.68,.67,b+.68,white,0,0x787973,0,-2);
      if(hotel){
        // Contrasting lift core and recessed sky lobby.
        const side=i%2?1:-1;
        g.solid(P,side*(a*.5-.79),podium,0,3.84,h-podium+1.42,b*.49,0x727977,0,steel);
        g.solid(P,-side*a*.13,h+.11,0,a*.48,2.79,b*.53,glass,11,stone,h+.11,-2);
        for(const k of sides)for(let j=1;j<6;j++)
          detail.solid(P,a*(j/6-.5),podium,k*b*.5,.4,h-podium,.64,white);
      }else{
        const offset=i%2?-.23:.23;
        detail.solid(P,a*offset,h+.12,0,a*.28,1.74,b*.42,steel,0,stone,0,-2);
        for(const k of sides)detail.solid(P,-a*offset,h+.14,k*2.26,3.22,1.12,3.14,steel,0,white,0,-3);
      }
      const overhang=min(16,w*.58),face=facing*(d/2+1.63);
      detail.solid(P,0,2.92,face,overhang,.38,3.55,trim);
      for(const k of sides)detail.solid(P,k*(overhang/2-.57),.19,face+facing*.94,.22,2.8,.28,white);
      if(shop)for(const k of sides)detail.solid(P,k*(w*.5-.86),.12,0,.61,h-.38,d-1.03,0x9a705e);
    }
    finish();
  }

  // One open aisle crosses each block. The gaps between groups of spaces
  // contain planting islands, and the opposing rows face the same aisle.
  for(const x of [2650,2750])for(const z of [-122,13,214]){
    const y=ground(x,z),P=frame(x,y,z);
    const west=x===2650?-40.37:-45.37;
    g.solid(P,(45.37+west)/2,-.35,0,45.37-west,.49,7.6,0x646568);
    stamp(x,z,38,151);
    for(const side of sides){
      g.solid(P,0,-.32,side*7.54,72,.46,7.48,0x636568);
      for(const end of [-33,0,33]){
        detail.solid(P,end,.13,side*7.54,3.14,.21,6.91,0x8c8b80,0,0x636f49);
        tree(x+end,z+side*7.54);
      }
      for(const k of sides)for(let j=0;j<10;j++){
        const a=k*(2.56+3.08*j),p=side*7.31;
        near.face(0xc3bc9e,[P(a-.082,.18,p-2.93),P(a+.082,.18,p-2.93),
          P(a+.082,.18,p+2.93),P(a-.082,.18,p+2.93)]);
        if(j===9||random()<.49)continue;
        const u=a+k*1.54,dir=random()<.78?side:-side;
        const car=register(x+u,z+p,1.82,4.28,y+1.61);
        const finish=track(car,y+.14,'car',[near]);
        parkedCar(near,(i,h,j)=>P(u+dir*i,.14+h,p+dir*j),vehiclePaint[Math.floor(random()*vehiclePaint.length)],car);
        finish();
      }
    }
  }
  for(const z of [-214,-166,-110,-64,-22,42,88,148,188,237,280,324,364]){
    for(const x of [2614,2692,2708,2792]){
      if(z< -92&&(x===2692||x===2708))continue;
      tree(x,z+random()*3);
    }
  }
  for(const x of [2623,2669,2721,2773,2829,2850]){
    for(const side of sides){
      const z=120+side*11.4,P=frame(x,ground(x,z),z);
      detail.solid(P,0,-.15,0,.16,8.53,.16,steel);
      detail.solid(P,0,8.28,-side*1.15,.24,.21,2.48,steel);
      detail.solid(P,0,8.02,-side*2.21,.57,.3,1.17,white);
      poles.push(P(0,8.02,-side*2.22));
    }
  }
}

export function addRoadNetwork(world){
  motorway(world);precinct(world);
}
