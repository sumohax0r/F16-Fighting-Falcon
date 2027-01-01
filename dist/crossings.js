// Local +X crosses the gorge, -Z follows the river route. Elevations are
// relative to the water below each crossing, not to either cliff top.
import * as T from './three.module.js';
import {along,direction,passFloor} from './pass.js';
import {baseGround as ground} from './terrain.js';
import {onStrike} from './worldDamage.js';
import {registerSolids,boxHit} from './solids.js';
import {breakableSpan} from './span-damage.js';

export const crossingSpecs=[
  {station:11400,kind:'power lines',height:146},
  {station:17000,kind:'bridge',height:85}
];
const V=(...p)=>new T.Vector3(...p);
const {abs,min,max,cos,sin,PI}=Math,sides=[-1,1];
const layouts=new Map();
export function crossingLayout(spec){
  if(layouts.has(spec))return layouts.get(spec);
  const origin=along(spec.station).setY(passFloor(spec.station));
  if(ground(origin.x,origin.z)<-200)return null;
  const forward=direction(spec.station).setY(0).normalize();
  const right=V(-forward.z,0,forward.x);
  const yaw=Math.atan2(-forward.x,-forward.z);
  const height=(x,z=0)=>ground(origin.x+right.x*x-forward.x*z,origin.z+right.z*x-forward.z*z)-origin.y;
  const bank=(side,h)=>{
    for(let x=38;x<450;x+=.5)if(height(side*x)>=h)return x*side;
    return 450*side;
  };
  const spans=sides.map(side=>bank(side,spec.kind==='bridge'?spec.height:122));
  const layout={...spec,origin,forward,right,yaw,heightAt:height,spans};
  layouts.set(spec,layout);
  return layout;
}

const steel=0x50575c, zinc=0xa0a5a1, ice=0xdde2de, stone=0x777773;
const rust=0x963e27, primer=0xb65a36, iron=0x352f2c, yellow=0xffb32b;
const orange=0xff5110, dark=0x26262b, white=0xfffae8;

// Bake all members into one indexed surface, plus obstruction lights and
// thin line cores. The latter keep the wires readable at subpixel widths.
function fabricate(s,draw=true){
  const group=new T.Group(),solids=[],lights=[],lines=[],hits=[],obstacles=[];
  const trim=[],cores=[];
  const [left,right]=s.spans,wire=s.kind==='power lines';
  const length=right-left-28,bays=2*Math.round(length/23),step=length/bays;
  // One bay per truss, plus an independent stone portal at each end.
  // Wire sections follow the conductor sag samples exactly.
  const span=s.sections??=wire?
    breakableSpan(left,right,32,x=>s.height+15*((2*x-left-right)/(right-left))**2):
    breakableSpan(left+14-step,right-14+step,bays+2,()=>s.height,1);
  const cube=draw&&new T.BoxGeometry(),sphere=draw&&new T.SphereGeometry(1,10,6);
  const lamp=draw&&new T.SphereGeometry(1,5,3);
  const yAxis=V(0,1,0),color=new T.Color(),p=V(),n=V(),a=V(),b=V(),q=new T.Quaternion();
  let seed=239;
  function mark(batch,x,start,count){
    const piece=span.at(x),last=piece.parts.at(-1);
    if(last?.batch===batch&&last.start+last.count===start)last.count+=count;
    else piece.parts.push({batch,start,count});
  }
  function add(batch,g,center,scale,c,rot,firstFace=0,endFace=6,detail=false){
    if(!draw)return;
    const base=batch.length/9;
    const attrs=g.attributes;
    const first=firstFace*4,end=g===cube?endFace*4:attrs.position.count;
    mark(batch,center.x,base,end-first);
    const patina=.87+.21*((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    color.setHex(c);
    const oxide=c===rust||c===primer;
    const masonry=c===stone||c===0x69675e||c===0x555653||c===0x57554d;
    for(let i=first;i<end;i++){
      p.fromBufferAttribute(attrs.position,i).multiply(scale);
      n.fromBufferAttribute(attrs.normal,i);
      if(rot){p.applyQuaternion(rot);n.applyQuaternion(rot)}
      p.add(center);
      // Damp plinths, sun-bleached upper edges and oxidised lower flanges.
      // Bake the gradient once, so the finish follows a falling span.
      const exposure=g===cube?min(1,max(0,.5+(p.y-center.y)/max(1,scale.y))):.5;
      const wear=masonry?.65+.43*exposure:oxide?.74+.38*exposure:1;
      const k=patina*wear*(n.y<-.4?.61:1);
      const stain=oxide?.75+.25*exposure:1;
      batch.push(p.x,p.y,p.z,n.x,n.y,n.z,k*color.r,k*color.g*stain,k*color.b*stain);
    }
    const indices=detail?trim:(batch.indices??=[]);
    const stop=g===cube?endFace*6:g.index.count;
    for(let i=firstFace*6;i<stop;i++)indices.push(g.index.array[i]+base-first);
  }
  // Exposed sheet faces and tunnel lining share the steel batch. Keep the
  // winding of each quad and let its vertex colours carry light into the bore.
  function panel(p0,p1,p2,p3,front,back=front){
    if(!draw)return;
    const base=solids.length/9;
    mark(solids,(p0[0]+p1[0]+p2[0]+p3[0])*.25,base,4);
    p.set(...p0);
    n.crossVectors(a.set(...p1).sub(p),b.set(...p3).sub(p)).normalize();
    color.setHex(front);
    for(const v of [p0,p1,p2,p3]){
      if(v===p2)color.setHex(back);
      solids.push(...v,n.x,n.y,n.z,color.r,color.g,color.b);
    }
    solids.indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  function block(x,y,z,w,h,d,physical=true){
    const shape={piece:span.at(x),x0:x-w/2,x1:x+w/2,y0:y-h/2,y1:y+h/2,z0:z-d/2,z1:z+d/2};
    if(physical)hits.push(shape);
    obstacles.push(shape);
  }
  function box(x,y,z,w,h,d,c,physical=false,joined=false){
    if(!wire&&w>24){
      // Split the long road slab, painted lines, fascia and guardrails
      // at the same bearings as their physical obstruction volumes.
      let start=x-w/2;
      for(let i=0;i<=bays+1;i++){
        const end=min(x+w/2,i>bays?Infinity:left+14+i*step);
        if(end-start<.0001)continue;
        box((start+end)/2,y,z,end-start,h,d,c,physical,true);
        start=end;
      }
      return;
    }
    // Keep the slab ends but omit hidden interfaces between adjacent
    // strips of trim. Road paint and asphalt only expose their upper face.
    const paint=!wire&&!physical&&h<=.14&&abs(y-s.height)<=.1;
    if(draw)add(solids,cube,V(x,y,z),V(w,h,d),c,null,paint||joined&&d<11?2:0,paint?3:6,
      !physical&&min(w,h,d)<.24&&max(w,h,d)<4);
    if(!paint)block(x,y,z,w,h,d,physical);
  }
  function rod(from,to,width,c,physical=false){
    a.set(...from);b.set(...to);
    const l=a.distanceTo(b);
    if(l<.001)return;
    q.setFromUnitVectors(yAxis,b.sub(a).normalize());
    a.addScaledVector(b,l*.5);
    if(draw)add(solids,cube,a,V(width,l+.03,width),c,q,0,6,!physical&&width<.22);
    const r=width*.5;
    // Keep the square beam's local frame so a diagonal brace doesn't
    // block an entire truss opening. a now contains the beam centre.
    const shape={piece:span.at(a.x),a:V(...from),d:b.clone(),length:l,r,
      x0:min(from[0],to[0])-r,x1:max(from[0],to[0])+r,
      y0:min(from[1],to[1])-r,y1:max(from[1],to[1])+r,
      z0:min(from[2],to[2])-r,z1:max(from[2],to[2])+r};
    if(physical)hits.push(shape);
    shape.center=a.clone();shape.inverse=q.clone().invert();
    obstacles.push(shape);
  }
  function orb(x,y,z,r,c,light=false){
    if(draw)add(light?lights:solids,light?lamp:sphere,V(x,y,z),V(r,r,r),c);
    const shape={piece:span.at(x),x0:x-r,x1:x+r,y0:y-r,y1:y+r,z0:z-r,z1:z+r};
    if(!light)hits.push(shape);
    obstacles.push(shape);
  }
  const tools={box,rod,orb,lines,panel,block,cores};
  if(s.kind==='bridge')viaduct(s,tools);
  else transmission(s,tools);
  s.hits=hits;s.obstacles=obstacles;
  if(!draw)return;
  function surface(data,mat){
    const g=new T.BufferGeometry(),buf=new T.InterleavedBuffer(new Float32Array(data),9);
    for(const [i,name] of ['position','normal','color'].entries())
      g.setAttribute(name,new T.InterleavedBufferAttribute(buf,3,3*i));
    data.position=g.attributes.position;
    g.setIndex(data.indices);g.computeBoundingSphere();
    group.add(new T.Mesh(g,mat));
  }
  // Order only the indices. Vertex ownership and replay ranges stay fixed.
  const coarse=solids.indices.length;
  for(const index of trim)solids.indices.push(index);
  surface(solids,new T.MeshLambertMaterial({vertexColors:true}));
  const beacon=new T.MeshBasicMaterial({vertexColors:true});
  surface(lights,beacon);
  if(lines.length){
    const offset=lines.length;
    for(const value of cores)lines.push(value);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    for(let i=0;i<lines.length;i+=6)mark(lines,lines.owner?.[i]??(lines[i]+lines[i+3])*.5,i/3,2);
    lines.position=g.attributes.position;
    g.userData.coreStart=offset/3;
    group.add(new T.LineSegments(g,new T.LineBasicMaterial({color:0x3c4244})));
  }
  for(const piece of span.pieces)for(const part of piece.parts){
    part.position=part.batch.position;
    delete part.batch;
  }
  group.name='Glacier Pass '+s.kind;
  group.rotation.y=s.yaw;group.position.copy(s.origin);group.updateMatrix();group.matrixAutoUpdate=false;
  const [body,,seams]=group.children;
  function detail(close){
    body.geometry.setDrawRange(0,close?Infinity:coarse);
    seams.visible=close||wire;
    seams.geometry.setDrawRange(close?0:seams.geometry.userData.coreStart,Infinity);
  }
  return {group,beacon,detail};
}

// A deck truss with a shallow rise in its lower chord. Bearing shoes sit
// on the river side of each portal. Nothing stands in the middle channel.
function viaduct(s,{box,rod,orb,lines,panel,block}){
  const H=s.height,abut=s.spans.map(x=>x-Math.sign(x)*14);
  const [a,b]=abut,mid=(a+b)/2,len=b-a;
  const cells=2*Math.round(len/23),step=len/cells;
  const low=i=>H-20+6*(1-(2*i/cells-1)**2);
  const full=s.spans[1]-s.spans[0],rail=len+14;
  // Surface joints use the thin line batch. Keep every segment inside a
  // single bay so the line and its substrate hinge about the same bearing.
  const seam=(p,q,owner)=>{
    if(owner!==undefined)(lines.owner??={})[lines.length]=owner;
    lines.push(...p,...q);
  };
  box(mid,H-1,0,full,1.88,11.6,steel,true);
  box(mid,H-.07,0,rail,.14,10.5,0x43464a);
  for(const side of sides)box(mid,H+.015,side*.14,rail,.04,.13,yellow);
  for(const d of sides){
    const z=d*4.75;
    // Folded metal, paint and reflector plates on the outward web.
    const plate=(u,v,y,h,offset,c,slant=0)=>{
      const l=d<0?v:u,r=d<0?u:v,f=d*offset;
      panel([l,y,f],[r,y,f],[r+slant,y+h,f],[l+slant,y+h,f],c);
    };
    box(mid,H+.018,d*4.07,rail,.04,.18,ice);
    // The corrugated barrier and tubular rail terminate in the wing walls.
    box(mid,H+.14,d*5.37,rail,.4,.85,zinc,true);
    box(mid,H+.76,d*5.29,rail,.36,.16,steel);
    for(const y of [.62,.9])box(mid,H+y,d*5.21,rail,.09,.16,zinc);
    box(mid,H+1.35,d*5.41,rail,.14,.15,ice,true);
    // A drainage main on hangers under the outer deck lip.
    box(mid,H-2.03,d*5.76,len,.36,.38,0x78644b);
    box(mid,H-1.85,z,len,.78,1.2,rust,true);
    box(mid,H-1.46,z,len,.11,1.43,primer);
    box(mid,H-2.28,z,len,.11,1.43,iron);
    for(let i=0;i<=cells;i++){
      // Avoid assigning opposite halves of one gusset to different bays.
      const x=a+i*step+.001,y=low(i);
      rod([x,y,z],[x,H-2,z],.55,rust,true);
      box(x,y,z,1.57,1.38,1.13,rust,true);
      box(x,H-2.35,z,1.66,1.29,1.15,primer);
      box(x,H-1.93,d*5.74,.28,.83,.58,steel);
      // Backing rib over the post and paired bolt rows on the lap.
      box(x,y,z+d*.58,.135,.76,.06,iron);
      box(x,H-2.31,z+d*.59,.16,.66,.06,iron);
      for(const [level,face] of [[y,5.33],[H-2.31,5.34]]){
        plate(x-.7,x+.7,level-.5,1,face,i%2?primer:rust);
        for(const side of sides){
          for(const t of [.26,.58]){
            const u=x+side*t;
            for(const h of [-.36,0,.36])
              seam([u-.088,level+h,d*(face+.01)],[u+.088,level+h,d*(face+.01)],x);
          }
        }
      }
      if(i===cells)break;
      const next=x+step,j=i<cells/2;
      rod([x,y,z],[next,low(i+1),z],.96,rust,true);
      for(const h of [-.49,.49])
        rod([x,y+h,z+d*.44],[next,low(i+1)+h,z+d*.44],.19,h<0?iron:primer);
      // Splice seams and fasteners follow the slope of the lower chord.
      for(const sign of sides){
        const web=(u,h)=>[x+u,y+u/step*(low(i+1)-y)+sign*h,z+d*.49];
        seam(web(.81,.35),web(step-.81,.35));
        for(let k=1;k<=8;k++){
          const u=step*k/9;
          seam(web(u-.08,.22),web(u+.08,.22));
        }
      }
      const top=j?H-2:y,end=j?low(i+1):H-2;
      rod([x,top,z],[next,end,z],.76,primer,true);
      rod([x,top,z+d*.36],[next,end,z+d*.36],.21,rust);
      rod([x,y,-z],[next,low(i+1),z],.29,steel,true);
      rod([x,H-2.05,-z],[next,H-2.05,z],.24,iron);
      for(let k=0;k<4;k++){
        const u=x+k*step/4;
        box(u,H+.76,d*5.4,.16,1.23,.17,steel);
        if(!k)box(u,H+1.23,d*5.52,.44,.38,.11,yellow);
        else plate(u-.07,u+.07,H+1,.24,5.49,(i+k)%2?yellow:ice);
        for(const h of [.39,1.19]){
          seam([u-.075,H+h,d*5.50],[u+.075,H+h,d*5.50]);
          seam([u-.075,H+h+.06,d*5.50],[u+.075,H+h+.06,d*5.50]);
        }
      }
      // Handed hazard bands point toward the nearest abutment. Leave a
      // clear margin at each folded edge and around the drain downpipe.
      box(x+step*.5,H-.99,d*5.82,step-.28,1.17,.09,i%2?ice:rust);
      for(let k=0;k<4;k++){
        const u=x+k*step/4,v=u+step/4;
        if(k)seam([u,H-1.56,d*5.88],[u,H-.41,d*5.88]);
        const stripe=(u+v)/2+(j?.42:-.42);
        plate(stripe-.36,stripe+.36,H-1.44,.92,5.876,i%2?rust:ice,j?-.84:.84);
        for(const bolt of [u+.34,v-.34])for(const h of [-1.34,-.62])
          seam([bolt-.06,H+h,d*5.89],[bolt+.06,H+h,d*5.89]);
      }
      for(const h of [-1.44,-.52])
        seam([x+.18,H+h,d*5.88],[next-.18,H+h,d*5.88]);
      // Curb inlet with parallel grate bars, elbow into the collector
      // and wraparound strap at the coupling.
      const drain=x+step*.5;
      for(let k=-4;k<=4;k++){
        const u=drain+k*.125;
        seam([u,H+.016,d*4.33],[u,H+.016,d*4.9]);
      }
      for(const edge of [4.33,4.9])
        seam([drain-.5,H+.016,d*edge],[drain+.5,H+.016,d*edge]);
      box(drain,H-1.12,d*5.9,.37,1.91,.35,steel);
      for(const h of [-.56,-1.62]){
        plate(drain-.18,drain+.18,H+h-.09,.18,6.081,zinc);
        seam([drain-.18,H+h,d*6.09],[drain+.18,H+h,d*6.09]);
      }
      for(const u of [drain-1.25,drain+1.25]){
        plate(u-.12,u+.12,H-2.21,.36,5.96,zinc);
        for(const off of [-.095,.095])seam([u+off,H-2.21,d*5.97],[u+off,H-1.85,d*5.97]);
      }
      if(i%4===0){
        box(x,H+1.54,d*5.42,.2,.96,.2,iron);
        orb(x,H+2.12,d*5.42,.21,orange,true);
      }
    }
  }
  for(let i=0;i<=cells;i++){
    const x=a+i*step+.001;
    box(x,H-2.16,0,.69,1.06,10.12,iron,true);
    box(x,low(i),0,.48,.48,9.5,steel,true);
    for(const edge of [.06,.24])
      seam([x+edge,H+.045,-4.94],[x+edge,H+.045,4.94]);
    // Transverse movement joint with interlocking steel fingers.
    if(i%4===0)for(let k=0;k<30;k++){
      const z=-4.8+.32*k;
      seam([x+.06,H+.045,z],[x+.24,H+.045,z]);
    }
    if(i===cells)break;
    // Gussets at the crossing of each pair of lateral braces are visible
    // from the river. Rivet each arm and splice the soffit at the bearing.
    const u=x+step*.5;
    for(const y of [(low(i)+low(i+1))/2-.218,H-2.24]){
      panel([u-.89,y,-.66],[u+.89,y,-.66],[u+.89,y,.66],[u-.89,y,.66],zinc);
      for(const end of sides)for(const side of sides)for(const t of [.32,.61]){
        const v=u+end*t,z=side*t*.77;
        seam([v-.1,y-.01,z],[v+.1,y-.01,z]);
      }
    }
    for(const side of sides)for(const dz of [1.33,2.58,3.82]){
      const z=side*dz;
      seam([x+.36,H-1.96,z],[x+step-.36,H-1.96,z]);
    }
  }
  for(const [i,d] of sides.entries()){
    const x=abut[i],wall=x+7*d;
    // Cut the stepped footing into the slope across its full width. Set the
    // pier face back from the truss so the end bearings sit on a real shelf.
    const foot=min(...[-8,-4,0,4,8].map(z=>s.heightAt(x,z)))-4;
    const seat=H-22.9,toe=min(seat-2,foot+9);
    box(x+6*d,(toe+foot)/2,0,12,toe-foot,16.4,0x57554d,true);
    box(x+6.5*d,(seat+toe)/2,0,11,seat-toe,14.7,0x69675e,true);
    box(x+5*d,seat+1,0,14,2,16,stone,true);
    box(x+6.7*d,H-11.9,0,11.6,18.1,14,0x555653,true);
    box(x+8*d,H-2.19,0,20,1.34,16.3,0x87847a,true);
    box(x+8*d,H-.83,0,20,1.5,15.6,stone,true);
    box(x+6*d,H-3.06,0,10.6,.44,14.9,0x393b38);
    box(x+6*d,H-20.58,0,10.6,.65,14.9,iron);
    for(const side of sides){
      const z=side*4.75;
      box(x,H-20.78,z,2.36,.27,2.18,iron);
      box(x,H-20.55,z,1.8,.28,1.89,steel);
      rod([x+2*d,seat-3.4,z],[x-d,seat+.29,z],1.94,stone,true);
      box(x+1.45*d,H-11.9,side*6.5,2.17,18.1,2.39,stone,true);
      box(x+8.88*d,H-11.9,side*7.23,2.14,18.1,1.04,stone);
      for(let k=1;k<=4;k++)box(x+5.6*d,H-3.05-k*3.51,side*7.04,6.33,.15,.12,iron);
      // Staggered courses in the recessed masonry between buttresses.
      const face=side*7.015;
      for(let k=0;k<10;k++){
        const y=H-3.05-k*1.755;
        if(k%2)seam([x+2.54*d,y,face],[x+7.79*d,y,face]);
        for(let u=k%2?3.21:4.52;u<7.79;u+=2.62)
          seam([x+u*d,y,face],[x+u*d,y-1.755,face]);
      }
      // Stepped approach parapets rise from the guardrail to the portal.
      for(let k=0;k<3;k++){
        box(x+d*(.3+2.31*k),H+.8,side*5.41,.21,1.18,.22,steel);
        const start=x+d*(3.3*k-2);
        box((start+wall)/2,H+.66+k*1.52,side*6.63,9-k*3.3,1.6,1.67,stone,true);
        const run=k===2?2.4:3.3;
        box(start+d*run/2,H+1.54+k*1.52,side*6.63,run+.4,.29,1.95,0xa19e8e);
      }
      box(wall+7*d,H+4.25,side*6.48,14,8.8,2.48,stone,true);
      box(wall+.6*d,H+4.3,side*7.15,1.95,8.61,1.65,0x8e8a7a,true);
      box(wall+6*d,H+2.5,side*7.79,10,.43,.33,0x494741);
      box(wall+6*d,H+7.89,side*7.79,10,.46,.39,0x494741);
      box(wall+d,H+6.26,side*8.03,1.06,1.56,.22,dark);
      for(const j of sides)box(wall+d,H+6.26+j*.38,side*8.19,.81,.45,.12,yellow);
      box(wall-.08*d,H+1.62,side*5.61,.27,3.24,.57,yellow);
      for(let k=0;k<4;k++)box(wall-.24*d,H+.36+.82*k,side*5.61,.1,.4,.58,dark);
    }
    box(wall+8*d,H+9.15,0,16.84,1.07,16.35,0x918f84,true);
    box(wall+8*d,H+9.76,0,17.35,.28,16.9,0xb4af9f);
    box(wall-.41*d,H+8.92,0,.65,1.49,1.14,0xb4af9f);
    // Survey the whole lane width. Fade the pavement, paint and continuous
    // barrel vault into darkness just before the first exposed rock.
    const radius=5.24,spring=3.17,night=0x06080b;
    const at=(u,y,z)=>[wall+d*u,H+y,d*z];
    let depth=3;
    while(depth<6&&[-radius,-2.62,0,2.62,radius].every(z=>s.heightAt(wall+d*(depth+.5),z)<H-.25))
      depth+=.25;
    const strip=(z,width,h,c)=>{
      const l=z-width/2,r=z+width/2;
      panel(at(0,h,l),at(0,h,r),at(depth,h,r),at(depth,h,l),c,night);
    };
    strip(0,2*radius,0,0x43464a);
    for(const side of sides){
      strip(side*.14,.13,.035,yellow);
      strip(side*4.07,.18,.038,ice);
      const z=side*(radius-.01),lo=side>0?0:spring,hi=spring-lo;
      panel(at(0,lo,z),at(0,hi,z),at(depth,hi,z),at(depth,lo,z),0x696458,night);
      for(let k=0;k<3;k++){
        const u=(.1+.36*k)*depth;
        box(wall+d*u,H+3.11,side*5.16,.42,.34,.2,iron);
        orb(wall+d*u,H+3.11,side*5,.11,0xffbd54,true);
      }
    }
    const arch=(u,j,r=radius)=>at(u,spring+r*sin(j*PI/18),r*cos(j*PI/18));
    const crown=j=>at(0,8.62,radius*cos(j*PI/18));
    for(let j=0;j<18;j++){
      const k=j+1,p=arch(0,j),q=arch(0,k),r=radius+.68;
      panel(p,q,arch(depth,k),arch(depth,j),0x504e49,night);
      panel(crown(j),crown(k),q,p,stone);
      // Alternating dressed wedges project out from the wall.
      const u=-.62,c=j%2?0xaaa699:0x929084;
      panel(arch(u,j,r),arch(u,k,r),arch(u,k),arch(u,j),c);
      panel(arch(u,j),arch(u,k),q,p,0x80786b);
      panel(arch(u,k,r),arch(u,j,r),arch(0,j,r),arch(0,k,r),c);
      seam(arch(u-.01,j),arch(u-.01,j,r));
      for(const v of [1,2.55,4.1])seam(arch(v,j,radius-.02),arch(v,k,radius-.02));
      // Keep the impact volumes behind the lining, one per arch segment.
      const y=(p[1]+q[1])*.5;
      block(wall+d*(depth+u)/2,(H+8.62+y)/2,(p[2]+q[2])/2,depth-u,H+8.62-y,abs(p[2]-q[2]));
    }
    panel(at(depth,0,-radius),at(depth,0,radius),at(depth,8.62,radius),at(depth,8.62,-radius),night);
    block(wall+d*(depth+.15),H+4.31,0,.3,8.62,2*radius);
  }
}

// Two circuits on lattice pylons. Conductor heights and the sagging
// shield wire are shared by every rendered segment and its impact capsule.
function transmission(s,{rod,box,orb,lines,cores}){
  const [a,b]=s.spans,span=b-a,H=s.height,sag=15;
  const wireZ=(j,d)=>d*(j===1?9:7.2);
  const wireY=(j,u)=>H+(j===3?14:5*j)+sag*(2*u-1)**2;
  const mast=wireY(3,0);
  const seam=(p,q)=>lines.push(...p,...q);
  for(const [i,side] of sides.entries()){
    const x=s.spans[i],front=x-side*4;
    const sill=u=>max(s.heightAt(u,-4),s.heightAt(u,4))+2;
    const base=sill(x+side*4),toe=sill(front);
    const width=j=>max(.89,4-j*.39);
    const leg=(j,k,l)=>[x+k*width(j),base+j*(mast-base)/8,l*width(j)];
    // On a steep bank, extend the downhill legs in braced bays. Each pair
    // lands on short rock anchors instead of unsupported concrete stilts.
    const bays=Math.ceil((base-toe)/6);
    for(const d of sides){
      rod([front,toe,4*d],[front,base,4*d],.46,steel,true);
      rod([front,base-8,4*d],[x+side*4,base,4*d],.32,steel,true);
      for(let j=0;j<bays;j++){
        const rise=(base-toe)/bays,y=toe+j*rise;
        rod([front,y,4*d],[front,y+rise,-4*d],.25,steel,true);
        if(d===1)rod([front,y,4],[front,y,-4],.26,steel,true);
      }
    }
    for(const k of sides)for(const l of sides){
      const [u,,z]=leg(0,k,l),foot=s.heightAt(u,z)-5,top=k===side?base:toe;
      box(u,(top+foot)/2,z,2.39,top-foot,2.39,stone,true);
      box(u,top,z,2.6,.57,2.6,zinc);
      box(u,top+.36,z,1.49,.22,1.49,iron);
      for(const dx of sides)for(const dz of sides)
        box(u+.52*dx,top+.55,z+.52*dz,.19,.18,.19,zinc);
      for(let j=0;j<8;j++){
        const p=leg(j,k,l),q=leg(j+1,k,l),c=j<4?steel:j%2?orange:ice;
        // Splice shoes straddle the changes of steel section and paint.
        if(j>0&&j%2===0){
          const [cx,cy,cz]=p;
          box(cx,cy,cz,.57,.78,.57,j===4?primer:zinc);
          for(const sign of sides){
            const h=cy+sign*.27;
            seam([cx-.28,h,cz+l*.29],[cx+.28,h,cz+l*.29]);
            seam([cx+k*.29,h,cz-.28],[cx+k*.29,h,cz+.28]);
          }
        }
        rod(p,q,.36,c,true);
        rod(p,leg(j+1,-k,l),.18,c,true);
        rod(p,leg(j+1,k,-l),.18,c,true);
        if(k===1)rod(p,leg(j,-k,l),.19,c);
        if(l===1)rod(p,leg(j,k,-l),.19,c);
      }
    }
    // The climbing ladder follows the battered gorge face. Tie it back
    // at each horizontal girt and keep the rungs on the same damage bay.
    const rail=(j,d)=>[x-side*(width(j)+.32),base+j*(mast-base)/8,d*.34];
    for(const d of sides){
      rod(rail(0,d),rail(8,d),.093,zinc,true);
      for(let j=0;j<=8;j++){
        const [u,y,z]=rail(j,d);
        rod([u,y,z],[u+side*.35,y,z],.105,steel);
      }
    }
    const steps=Math.ceil((mast-base)/.39);
    for(let j=0;j<steps;j++)seam(rail(8*j/steps,-1),rail(8*j/steps,1));
    box(x,mast,0,2.24,.46,2.24,orange,true);
    orb(x,mast+.56,0,.38,0xff2213,true);
    for(let j=0;j<3;j++)for(const d of sides){
      const level=wireY(j,i);
      const z=wireZ(j,d),y=level+2.51;
      rod([x,y,0],[x,y,z],.44,j===1?ice:orange,true);
      rod([x,y-2.67,d*1.02],[x,y,z],.28,j===1?ice:orange,true);
      for(let k=1;k<=5;k++)rod([x,y,z*k/6],[x,y-2.67*(1-k/6),z*k/6],.14,steel);
      const halfWidth=width(8*(y-base)/(mast-base));
      for(const k of sides)rod([x+halfWidth*k,y,d*halfWidth],[x,y,z],.18,steel);
      box(x,y-.13,z,.78,.42,.75,steel);
      box(x,y-1.2,z,.19,2.46,.19,dark,true);
      for(let k=1;k<=9;k++)box(x,y-k*.238,z,.44,.115,.44,k%2?0x487774:0x659496);
      // Suspension saddle and a small twin-weight vibration damper.
      box(x,level+.09,z,1.12,.32,.38,iron);
      box(x,level+.25,z,.45,.42,.54,zinc);
      // Outward-facing arc horns leave a clear air gap beside the glass.
      for(const end of sides){
        const h=end>0?y-.24:level+.28;
        rod([x,h,z],[x,h,z+d*.66],.085,zinc);
        rod([x,h,z+d*.66],[x,h-end*.43,z+d*.86],.085,zinc);
      }
      // Diagonal web lacing between the existing crossarm verticals.
      for(let k=1;k<6;k++){
        const node=n=>[x-side*.07,y-(n%2?2.67*(1-n/6):0),z*n/6];
        seam(node(k),node(k+1));
      }
      const u=x-2.3*side,v=wireY(j,(u-a)/span)-.47;
      box(u,v+.25,z,.16,.63,.18,steel);
      box(u,v,z,.99,.1,.1,zinc);
      for(const k of sides)box(u+k*.45,v,z,.29,.29,.29,iron);
    }
  }
  for(let j=0;j<=3;j++)for(const d of j===3?[0]:sides){
    const z=wireZ(j,d),point=u=>[a+span*u,wireY(j,u),z];
    function run(p,q){
      rod(p,q,j===3?.15:.107,dark,true);
      cores.push(...p,...q);
    }
    for(let k=0;k<32;k++)run(point(k/32),point((k+1)/32));
    // Continue both three-phase circuits and the shield into each ridge.
    for(const [i,side] of sides.entries()){
      const p=point(i),[x,y]=p;
      let length=8;
      while(length<140&&s.heightAt(x+length*side,z)<y+2)length+=4;
      run(p,[x+length*side,y,z]);
    }
    if(j!==3&&!(j===0&&d===1))continue;
    for(let i=j===3?1:2;i<16;i+=2){
      const [x,y]=point(i/16),r=j===3?.88:.71;
      orb(x,y,z,r,i%4<2?orange:white);
      // The moulded halves meet at a meridian perpendicular to the cable.
      // Bias the whole seam into its sphere's section at the break plane.
      const plane=x+Math.sign(s.sections.at(x).u-x)*.01;
      const rim=k=>[plane,y+r*1.013*cos(k*PI/6),z+r*1.013*sin(k*PI/6)];
      for(let k=0;k<12;k++)seam(rim(k),rim(k+1));
      for(const sign of sides)box(x,y+sign*.105,z,2.12*r,.065,.28,zinc);
      box(x,y,z,2.19*r,.19,.19,steel);
      if(j===3)orb(x,y+.91,z,.15,0xff3608,true);
    }
  }
}

function sweepCrossing(spec){
  const start=V(),end=V(),u=V(),v=V();
  return (a,b,r)=>{
    const s=crossingLayout(spec);
    if(!s||a.distanceToSquared(s.origin)>(680+r+a.distanceTo(b))**2)return Infinity;
    if(!s.hits)fabricate(s,false);
    delta.subVectors(a,s.origin);
    start.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));
    delta.subVectors(b,s.origin);
    end.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));
    if(boxHit(start,end,r,s.spans[0]-141,-100,-11,s.spans[1]+141,220,11)===Infinity)return Infinity;
    const left=min(start.x,end.x)-r,right=max(start.x,end.x)+r;
    let first=Infinity;
    for(const h of s.obstacles){
      if(h.piece.down||h.x1+1<left||h.x0-1>right)continue;
      if(!h.inverse){
        first=min(first,boxHit(start,end,r,h.x0,h.y0,h.z0,h.x1,h.y1,h.z1));
        continue;
      }
      u.subVectors(start,h.center).applyQuaternion(h.inverse);
      v.subVectors(end,h.center).applyQuaternion(h.inverse);
      const y=h.length*.5+.015;
      first=min(first,boxHit(u,v,r,-h.r,-y,-h.r,h.r,y,h.r));
    }
    return first;
  };
}

let detachCrossings;
const detachSolids=[];
export function buildCrossings(scene){
  const active=new Map();
  detachCrossings?.();
  for(const detach of detachSolids)detach();
  detachSolids.length=0;
  for(const spec of crossingSpecs)detachSolids.push(registerSolids(spec.kind,sweepCrossing(spec),'air',f=>{
    f.crossingImpact=spec.kind;
    f.failure=spec.kind==='bridge'?'You struck the bridge. Climb over the deck or pass below the truss.':'You struck the power lines. Follow the drone under the markers.';
  }));
  for(const s of layouts.values()){
    s.sections?.reset();s.hits=s.obstacles=s.sections=null;
  }
  function build(s){
    const obj=fabricate(s);
    active.set(s,obj);scene.add(obj.group);
    return obj;
  }
  function prepare(){
    if(scene.userData.crossingLayouts||!crossingLayout(crossingSpecs[0]))return;
    scene.userData.crossingLayouts=crossingSpecs.map(crossingLayout);
  }
  prepare();
  detachCrossings=onStrike({
    trace(a,b){
      let nearest=Infinity,hit;
      const dist=a.distanceTo(b);
      for(const spec of crossingSpecs){
        const s=crossingLayout(spec);
        if(!s||a.distanceToSquared(s.origin)>(650+dist)**2)continue;
        if(!s.hits)fabricate(s,false);
        delta.subVectors(a,s.origin);
        p.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));
        delta.subVectors(b,a);
        v.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));
        for(const h of s.hits){
          if(h.piece.down||!touches(h,.16,dist*dist)||touchFraction>=nearest)continue;
          nearest=touchFraction;hit=s.kind;
        }
      }
      if(!hit)return null;
      const point=V().lerpVectors(a,b,nearest);
      point.kind=hit;return point;
    },
    strike(point,radius,time,store,report){
      let count=0;
      for(const spec of crossingSpecs){
        const s=crossingLayout(spec);
        if(!s||point.distanceToSquared(s.origin)>(650+radius)**2)continue;
        delta.subVectors(point,s.origin);
        p.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));v.set(0,0,0);
        if(store==='bombNova'){
          if(abs(p.z)>radius+13||p.x<s.spans[0]-radius||p.x>s.spans[1]+radius)continue;
          if(!active.has(s))build(s);
          count+=s.sections.wave(p.x,p.y,p.z,radius,time,report,s.kind);
          continue;
        }
        if(!s.hits)fabricate(s,false);
        if(!s.hits.some(h=>!h.piece.down&&touches(h,radius,0)))continue;
        if(!active.has(s))build(s);
        return s.sections.strike(p.x,radius*(s.kind==='bridge'?1.28:1.86),time,report,s.kind);
      }
      return count;
    },
    reset(){for(const s of active.keys())s.sections.reset()}
  });
  return (camera,time)=>{
    prepare();
    for(const spec of crossingSpecs){
      const s=crossingLayout(spec);
      if(!s)continue;
      let obj=active.get(s);
      const distance=camera.position.distanceToSquared(s.origin);
      const near=distance<6700**2;
      if(!obj){
        if(!near)continue;
        obj=build(s);
      }
      s.sections.update(time);
      obj.group.visible=near;
      if(near){
        const close=distance<1150**2;
        if(close!==obj.close)obj.detail(obj.close=close);
        obj.beacon.color.setScalar(1.18+5*max(0,cos(4.65*time))**11);
      }
    }
  };
}

// Sweep a chain of spheres along the aircraft's displacement. Thin cables
// need the distance between two finite segments, not an end-of-frame test.
const nose=V(),p=V(),v=V(),delta=V(),normal=V(),orientation=new T.Quaternion(),aoa=new T.Quaternion();
const sections=[];
for(let i=-7;i<=6;i++)sections.push([0,0,i,.92]);
for(const d of sides){
  for(let i=1;i<=6;i++)sections.push([i*.78*d,0,-.41+.27*i,.53]);
  for(let i=1;i<=3;i++)sections.push([i*.84*d,0,4.9+.33*i,.56]);
}
for(let i=1;i<=4;i++)sections.push([0,i*.8,4.38+i*.39,.54]);
const axes=['x','y','z'];
const bounded=(x,u)=>min(u,max(0,x));
let touchFraction;
function touches(shape,r,dist2){
  let low=0,high=1;
  for(const axis of axes){
    const a=shape[axis+'0']-r-p[axis],b=shape[axis+'1']+r-p[axis],w=v[axis];
    if(abs(w)<1e-9){if(a>0||b<0)return false;continue}
    low=max(low,(w>0?a:b)/w);
    high=min(high,(w>0?b:a)/w);
    if(low>high)return false;
  }
  if(!shape.d){touchFraction=low;return true}
  delta.subVectors(p,shape.a);
  const u=v.dot(shape.d),b=delta.dot(shape.d),c=delta.dot(v);
  const den=dist2-u*u;
  const t=den>1e-10?bounded((u*b-c)/den,1):0;
  const along=bounded(b+u*t,shape.length);
  const closest=dist2?bounded((u*along-c)/dist2,1):0;
  touchFraction=closest;
  return delta.addScaledVector(v,closest).addScaledVector(shape.d,-along).lengthSq()<=(r+shape.r)**2;
}

export function crossingImpact(f,dt=0){
  // The main sweep stops at first contact, before the old point probes
  // necessarily overlap the wire or truss.
  if(f.failure&&f.crossingImpact)return f.crossingImpact;
  const travel=max(0,(f.speed||0)*dt);
  for(const spec of crossingSpecs){
    const s=crossingLayout(spec);
    if(!s)continue;
    delta.subVectors(f.pos,s.origin);
    if(delta.lengthSq()>(520+travel)**2||delta.y>201+travel||delta.y<29-travel)continue;
    nose.set(delta.dot(s.right),delta.y,-delta.dot(s.forward));
    if(abs(nose.z)>19+travel)continue;
    if(!s.hits)fabricate(s,false);
    orientation.setFromAxisAngle(normal.set(0,1,0),-s.yaw).multiply(f.rot);
    v.set(0,0,travel).applyQuaternion(orientation);
    orientation.multiply(aoa.setFromAxisAngle(normal.set(1,0,0),f.aoa||0));
    for(const [x,y,z,r] of sections){
      p.set(x,y,z).applyQuaternion(orientation).add(nose);
      const x0=min(p.x,p.x+v.x)-r,x1=max(p.x,p.x+v.x)+r;
      const y0=min(p.y,p.y+v.y)-r,y1=max(p.y,p.y+v.y)+r;
      for(const h of s.hits){
        if(h.piece.down||h.x1<x0||h.x0>x1||h.y1<y0||h.y0>y1)continue;
        if(touches(h,r,travel**2))return s.kind;
      }
    }
  }
  return null;
}
