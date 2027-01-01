// Access lanes in station/offset metres. The centreline and its normal
// follow the highway round a bend. Paired turnoffs reach a terrace, with
// smaller branches on higher ground. Leave the levee and bridge mouths open.
import {routes,clearAccess,reserveAccess,nearRoute,accessRoads} from './regional-roads.js';
import {roadCurve,streetPlan} from './roads.js';
import {inCity} from './skyline-plan.js';
import {reserveLevee} from './levee.js';
import {span,marinaRoad} from './landmarks.js';

const {floor,min,max,hypot,abs}=Math;
const hamlets=[
  // Narrow sloping ground east of Port Alder, below the wooded crest.
  [0,'Alder foothills',[
    [[910,0],[910,59],[955,82],[1040,68],[1093,127],[1052,179],[996,183],[955,139],[955,82]],
    [[1540,0],[1540,56],[1550,102],[1591,133],[1660,115],[1750,105],[1845,112],[1907,86],[1934,50],[1934,0]],
    [[1934,0],[1934,-53],[1976,-89],[2028,-117],[2105,-136],[2198,-125],[2257,-141],[2282,-215]]
  ]],
  // Two villages around the lower Sable. The second follows a dry levee
  // inland of a low, brackish cove rather than crossing the basin floor.
  [0,'Sable meadows',[
    [[16220,0],[16220,78],[16265,152],[16246,222],[16172,237],[16095,205],[16029,143],[15990,138]],
    [[16220,78],[16330,97],[16417,128],[16477,219],[16579,221]],
    [[16314,0],[16314,-69],[16289,-137],[16240,-166],[16139,-121],[16086,-77]]
  ]],
  [0,'Sable landing',[
    [[16870,0],[16870,-60],[16910,-111],[17028,-105],[17143,-149],[17216,-132],[17267,-71],[17267,0]],
    [[16910,-111],[16848,-188],[16855,-250],[16923,-273],[17015,-220],[17143,-149]],
    [[17363,0],[17363,79],[17313,131],[17243,128],[17167,92],[17130,86]],
    [[17363,79],[17495,104],[17532,166],[17515,227],[17440,235],[17313,131]]
  ]],
  // The Summit road descends a wide, almost level hanging valley. The
  // outer roads pinch in where the two foothills close across the valley.
  [1,'Summit orchards',[
    [[915,0],[915,74],[832,162],[868,257],[1021,281],[1226,252],[1353,177],[1389,84],[1389,0]],
    [[915,74],[1040,102],[1171,90],[1276,122],[1353,177]],
    [[1021,281],[1059,197],[1040,102]],
    [[1185,0],[1185,-58],[1240,-99],[1398,-100],[1474,-85],[1520,-115]]
  ]],
  [1,'Larch hollow',[
    [[2126,0],[2126,-87],[2041,-149],[2036,-217],[2113,-258],[2251,-232],[2431,-249],[2553,-191],[2540,-72],[2540,0]],
    [[2126,-87],[2272,-140],[2438,-99],[2540,-72]],
    [[2251,-232],[2272,-140]],
    [[2465,0],[2465,70],[2397,118],[2280,161],[2272,241],[2407,255],[2520,166],[2465,70]],
    [[2520,166],[2612,140],[2717,174],[2818,160]]
  ]],
  [1,'Pass market',[
    [[3700,0],[3700,88],[3798,157],[3916,140],[4020,203],[4131,197],[4250,260]],
    [[3916,140],[3964,78],[3964,0]],
    [[3700,88],[3622,130],[3596,195]]
  ]],
  // Courtyards on Solana's ridge and smaller groups along the low shore.
  [2,'Solana uplands',[
    [[3430,0],[3430,83],[3389,164],[3419,251],[3521,285],[3671,224],[3780,228],[3888,157],[3860,78],[3860,0]],
    [[3430,83],[3553,97],[3671,167],[3671,224]],
    [[3419,251],[3350,318],[3241,314],[3180,268],[3195,191],[3265,153],[3389,164]],
    [[3580,0],[3580,-62],[3628,-119],[3575,-196],[3519,-241]]
  ]],
  [2,'Palm shore',[
    [[6900,0],[6900,68],[6950,131],[7041,176],[7144,168],[7220,192],[7269,259]],
    [[6950,131],[6863,203],[6866,245],[6930,267],[7006,241],[7041,176]]
  ]]
];

const walls=[
  [0xf1e7cf,0xbf694c,0x81a4a1,0x849397,0xe0c18d,0x7e4334,0xb6bcb1],
  [0xc1aa83,0x92714b,0xdee0da,0xa86a49,0x5b6657,0x815a46,0xb89b84],
  [0xe6b883,0xf3e4cc,0xeee3d4,0xd6c6b3,0xbd976d,0xe8d2a0,0xc2d0c8]
];
const roofs=[
  [0x334855,0x514b49,0x8a493b,0x46545a,0x666360],
  [0x3a3d42,0x696666,0x573c33,0x37423e,0x414554],
  [0xa85836,0x9b5139,0xc77752,0x7d523a,0x9b8e7a]
];

// Use the plot itself as a stable source of variation. Exposed coastal
// roofs bleach faster than sheltered walls. Keep the placement RNG intact.
function weather(paint,roof,x,z,h){
  const hash=(Math.imul(Math.round(x*4),73856093)^Math.imul(Math.round(z*4),19349663))>>>0;
  const salt=max(0,1-h/65);
  const fade=(c,t)=>{
    const r=c>>>16,g=(c>>>8)&255,b=c&255;
    return (Math.round(r+(198-r)*t)<<16)|(Math.round(g+(190-g)*t)<<8)|Math.round(b+(172-b)*t);
  };
  return [fade(paint,(hash&255)*(.09+.07*salt)/255),
    fade(roof,((hash>>>8)&255)*(.14+.12*salt)/255)];
}

function station(line,s){
  let i=0,j=line.length-1;
  while(j-i>1){
    const k=(i+j)>>1;
    if(line[k].s<s)i=k;else j=k;
  }
  return s-line[i].s<line[j].s-s?line[i]:line[j];
}

// Replace complete sections of highway shoulder. Follow each deck edge
// exactly, including intermediate vertices on the outside of a bend.
function turnoff(layer,ground,line,curve,{p,side,start}){
  const i=line.indexOf(p),end=curve.getPointAt(start?0:1),t=curve.getTangentAt(start?0:1);
  const edge=(q,d)=>[q.x-side*q.dz*d,q.y+.2,q.z+side*q.dx*d];
  const middle=edge(p,11.7);
  for(const k of [-1,1]){
    let j=i;
    do{
      const n=j+k;
      (line[min(j,n)].turnoffs??=new Set()).add(side);
      const lane=layer.cursor;
      layer.face(0x535352,[middle,edge(line[j],9),edge(line[n],9)],5.4);
      layer.markRoad(lane);
      j=n;
    }while(abs(line[j].s-p.s)<7.2);
    const q=line[j],mouth=edge(q,9),shoulder=edge(q,11.7),toe=edge(q,15.3);
    toe[1]=ground(toe[0],toe[2])-.18;
    const inset=5.35/abs(q.s-p.s);
    const lip=middle.map((a,l)=>a+(shoulder[l]-a)*inset);
    const lane=layer.cursor;
    layer.face(0x535352,[middle,mouth,lip],5.4);
    layer.markRoad(lane);
    layer.face(0x797b77,[lip,mouth,shoulder]);

    // The apron meets the first kerb on the actual curve tangent. Clip
    // it against the terrain triangles just like the local street, with
    // its upper edge locked to the sloping highway instead of the bank.
    const u=k*side*4.63,w=start?-u:u;
    const corner=[end.x-t.z*w,end.z+t.x*w,u,8.3];
    const dx=lip[0]-middle[0],dz=lip[2]-middle[2];
    function ramp(x,z){
      const a=x-middle[0],b=z-middle[2];
      const from=abs(a*dz-b*dx),to=abs((x-end.x)*t.x+(z-end.z)*t.z);
      const top=middle[1]-.15+(lip[1]-middle[1])*(a*dx+b*dz)/(dx*dx+dz*dz);
      return top+(ground(x,z)-top)*from/(from+to);
    }
    layer.pavement(ramp,[[middle[0],middle[2],0,0],[lip[0],lip[2],u,0],corner,[end.x,end.z,0,8.3]],5.18);
    const [x,z]=corner,a=x-t.z*w*.4,b=z+t.x*w*.4;
    const kerb=[x,ground(x,z)+.15,z];
    layer.face(0x695f4a,[lip,shoulder,toe,kerb]);
    layer.face(0x695f4a,[kerb,toe,[a,ground(a,b)-.18,b]]);
  }
}

// Widen the lane into a turning court beyond its last driveway. Start
// and end the arc at the exact two kerb corners so it never doubles back
// over the street. Reuse its concrete, edge paint and expansion joints.
function turningCourt(layer,ground,curve){
  const a=curve.getPointAt(1),t=curve.getTangentAt(1),radius=7.6;
  const run=Math.sqrt(radius*radius-4.63**2),arc=Math.acos(-run/radius);
  const x=a.x+t.x*run,z=a.z+t.z*run;
  const centre=[x,z,0,0];
  function rim(angle,r){
    const s=Math.cos(angle)*r,w=Math.sin(angle)*r;
    return [x+t.x*s-t.z*w,z+t.z*s+t.x*w,4.63+r-radius,(angle+arc)*radius];
  }
  let last=rim(-arc,radius),inner=rim(-arc,radius-2);
  for(let i=1;i<=16;i++){
    const angle=arc*(i/8-1),outer=rim(angle,radius),next=rim(angle,radius-2);
    layer.pavement(ground,[centre,inner,next],5.4);
    layer.pavement(ground,[inner,last,outer,next],5);
    last=outer;inner=next;
  }
  layer.pavement(ground,[centre,last,rim(-arc,radius)],5.4);
  reserveAccess(x,z,radius+1.8);
}

let survey;
export {layout as hamletLayout};
function layout(){
  return survey??=hamlets.map(([style,name,lanes])=>{
    const {line}=routes[style];
    const curves=lanes.map(lane=>{
      const gates=[];
      const path=lane.map(([s,d],i)=>{
        const p=station(line,s);
        if(!d){
          const side=Math.sign(lane[i===0?1:i-1][1]);
          gates.push({p,side,start:i===0});
          d=side*20;
        }
        return [p.x-p.dz*d,p.z+p.dx*d];
      });
      const curve=roadCurve(path),n=Math.ceil(curve.getLength()/8);
      const points=curve.getSpacedPoints(n).map(({x,z})=>[x,z]);
      return {path,points,curve,gates};
    });
    return {style,name,curves};
  });
}

// Cut narrow shelves in the original 25 m survey. Keep the height of the
// highway embankments and the complete wet perimeter, including the cove.
// A single shared field at junctions keeps both ribbons on the same surface.
export function gradeAccess(heights,n,step,x0,z0){
  clearAccess();
  const cuts=new Map(),radius=62;
  function sample([x,z]){
    const u=x/step+x0,v=z/step+z0,i=floor(u),j=floor(v),a=u-i,b=v-j;
    const k=i+j*n;
    return (heights[k]*(1-a)+heights[k+1]*a)*(1-b)+(heights[k+n]*(1-a)+heights[k+n+1]*a)*b;
  }
  for(const {curves} of layout())for(const {points,gates} of curves){
    let y=points.map(sample),prev=y.slice();
    const last=y.length-1;
    for(let iter=0;iter<11;iter++){
      const swap=y;y=prev;prev=swap;
      for(let i=1;i<last;i++)y[i]=(prev[i-1]+2*prev[i]+prev[i+1])*.25;
    }
    const lo=y.slice(),hi=y.slice();
    for(const d of [1,-1])for(let i=d>0?1:last-1;i>=0&&i<=last;i+=d){
      lo[i]=min(lo[i],lo[i-d]+.62);
      hi[i]=max(hi[i],hi[i-d]-.62);
    }
    for(let i=0;i<=last;i++){
      const [x,z]=points[i];
      let target=(lo[i]+hi[i])*.5;
      for(const {p,start} of gates){
        const run=(start?i:last-i)*.67;
        target=max(p.y-.78-run,min(p.y-.36+run,target));
      }
      for(let a=Math.ceil((x-radius)/step);a*step<=x+radius;a++){
        for(let b=Math.ceil((z-radius)/step);b*step<=z+radius;b++){
          const dist=(x-a*step)**2+(z-b*step)**2,k=x0+a+(z0+b)*n;
          if(dist>radius*radius||heights[k]<4||cuts.get(k)?.dist<=dist)continue;
          cuts.set(k,{dist,target,x:a*step,z:b*step});
        }
      }
    }
  }
  for(const [k,{dist,target,x,z}] of cuts){
    if(nearRoute(x,z,29))continue;
    const t=max(0,(Math.sqrt(dist)-24)/(radius-24));
    heights[k]=Math.round(target+(heights[k]-target)*t*t*(3-2*t));
  }
}

export function buildHamlets(ground,zone,dwelling,poles,turns=[]){
  clearAccess();
  // The street atlas deliberately leaves water under Skala unpainted.
  // Reserve the actual deck corridor separately so trees and rocks on
  // both banks cannot protrude through the four traffic lanes.
  const [[x,z],[u,v]]=span,count=Math.ceil(hypot(u-x,v-z)/12);
  for(let i=0;i<=count;i++)reserveAccess(x+(u-x)*i/count,z+(v-z)*i/count,16.2);
  for(const p of roadCurve(marinaRoad).getSpacedPoints(32))reserveAccess(p.x,p.z,7.5);
  for(const {pt,big} of turns){
    const [a,b]=pt(0,big?8:5);
    reserveAccess(a,b,big?14:9);
  }
  reserveLevee();
  for(const {style,name,curves} of layout()){
    const plan=streetPlan(),layers=zone(name),surface=layers[0];
    for(const {path,points,curve,gates} of curves){
      for(const gate of gates)turnoff(surface,ground,routes[style].line,curve,gate);
      accessRoads.push(points);
      for(const [x,z] of points)reserveAccess(x,z,6.35);
      plan.survey(path,curve,true);
    }

    // Reserve frontages against the whole road network before choosing a
    // setback. A slope too steep for a slab becomes a wooded gap instead.
    let seed=floor(curves[0].gates[0].p.s)*93581;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const pick=list=>list[floor(rand()*list.length)];
    for(const {curve} of curves)for(const sign of [-1,1]){
      const length=curve.getLength();
      for(let s=15+rand()*10;s<length-11;s+=22+rand()*13){
        if(rand()<.12)continue;
        const a=curve.getPointAt(s/length),t=curve.getTangentAt(s/length);
        const dx=t.x,dz=t.z;
        const shop=rand()<.095;
        const w=shop?18+rand()*4:10+rand()*6.6,d=shop?12+rand()*3:8.75+rand()*5;
        const front=4.63+d*.5+9.5+rand()*9;
        const x=a.x-dz*sign*front,z=a.z+dx*sign*front;
        const radius=hypot(w,d)*.5+1.5;
        if(inCity(x,z,radius+4)||nearRoute(x,z,radius))continue;
        const h=ground(x,z),y=h+.44;
        const P=(u,v,r)=>[x+dx*u-dz*r*sign,y+v,z+dz*u+dx*r*sign];
        let low=h,high=h;
        for(const u of [-w*.5-1.5,w*.5+1.5])for(const v of [-d*.5-2,d*.5+1]){
          const [px,,pz]=P(u,0,v),q=ground(px,pz);
          low=min(low,q);high=max(high,q);
        }
        if(low<3.5||high-low>2.85||abs(ground(a.x,a.z)-h)>.145*front)continue;
        // The road end of the drive must clear the kerb of a crossing lane.
        const [u,,v]=P(0,0,8-front);
        if(plan.obstructed(u,v)||nearRoute(u,v,1))continue;
        const storeys=shop?2:1+Number(rand()<.46);
        const [paint,roof]=weather(pick(walls[style]),pick(roofs[style]),x,z,h);
        const start=surface.cursor;
        dwelling({P,x,z,dx,dz,sign,road:4.63,front,w,d,y,base:low-y-1.25,
          storeys,shop,paint,roof},layers,ground,rand,pick,poles,plan);
        if(start===surface.cursor)continue;
        reserveAccess(x,z,radius);
        for(let m=8;m<front-d*.5;m+=4)reserveAccess(a.x-dz*sign*m,a.z+dx*sign*m,4.2);
      }
    }
    plan.emit((poly,type)=>surface.pavement(ground,poly,type));
    for(const {path,curve,gates} of curves){
      if(gates.some(g=>!g.start))continue;
      const end=path.at(-1);
      if(curves.some(c=>c.path.some(p=>p!==end&&p[0]===end[0]&&p[1]===end[1])))continue;
      turningCourt(surface,ground,curve);
    }
  }
}
