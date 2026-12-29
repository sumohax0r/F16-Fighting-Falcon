// Property damage operates on the existing district meshes. Keep only
// index spans until impact, then save the affected triangles for replay.
import * as T from './three.module.js';
import {boxHit,registerSolids} from './solids.js';
import {districtGrid} from './district-solids.js';
import {damageTrees,resetTrees,traceTrees} from './blowdown.js';
import {collapse,fallProfile} from './collapse.js';
import {airborne} from './airborne.js';
const {abs,min,max,floor,sin,cos}=Math;
let town;
export function track(b,bottom,kind,layers){
  b.bottom=bottom;b.kind=kind;b.parts=[];
  const start=layers.map(layer=>layer.cursor);
  return ()=>layers.forEach((layer,i)=>layer.mark(b,start[i]));
}

// Clip the segment in the building's local frame. The two sloping planes
// meet at the ridge, so shots skimming the corners of a gable can pass.
function entry(b,a,x,y,z){
  const px=a.x-b.x,pz=a.z-b.z;
  const u=px*b.dx+pz*b.dz,v=pz*b.dx-px*b.dz;
  const du=x*b.dx+z*b.dz,dv=z*b.dx-x*b.dz;
  let near=0,far=1;
  function clip(gap,rate){
    if(rate>0)far=min(far,gap/rate);
    else if(rate<0)near=max(near,gap/rate);
    else if(gap<0)return false;
    return near<=far;
  }
  if(!clip(b.w-u,du)||!clip(b.w+u,-du)||!clip(b.d-v,dv)||!clip(b.d+v,-dv)||
     !clip(a.y-b.bottom,-y))return Infinity;
  const roof=b.eaves+b.rise-a.y,slope=b.rise/b.d;
  return clip(roof-v*slope,y+dv*slope)&&clip(roof+v*slope,y-dv*slope)?near:Infinity;
}

export function traceScenery(a,b){
  const wall=traceBuildings(a,b);
  return traceTrees(a,wall||b)??wall;
}
export function traceBuildings(a,b){
  if(!town||min(a.y,b.y)>town.ceiling)return null;
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  if(!Number.isFinite(x+y+z))return null;
  let i=floor(a.x/64),j=floor(a.z/64),nearest=Infinity,hit;
  // Traverse only crossed 64 m cells, stopping at the first obstruction.
  const sx=x<0?-1:1,sz=z<0?-1:1;
  let tx=x?((x<0?i:i+1)*64-a.x)/x:Infinity;
  let tz=z?((z<0?j:j+1)*64-a.z)/z:Infinity;
  while(true){
    const cell=town.cells.get(i*65536+j);
    if(cell)for(const item of cell){
      if(!item.parts||item.destroyed)continue;
      let t=min(a.y,b.y)>item.eaves+item.rise?Infinity:entry(item,a,x,y,z);
      if(item.crown)for(const cap of item.crown)t=min(t,entry(cap,a,x,y,z));
      if(t<nearest){nearest=t;hit=item}
    }
    if(min(tx,tz)>min(1,nearest))break;
    if(tx<tz){i+=sx;tx+=64/abs(x)}else{j+=sz;tz+=64/abs(z)}
  }
  if(!hit)return null;
  const point=new T.Vector3().lerpVectors(a,b,nearest);
  point.kind=hit.kind;
  return point;
}

function affected(b,p,radius){
  if(!b.parts||b.destroyed)return false;
  if(b.crown)for(const cap of b.crown)if(inBlast(cap,p,radius))return true;
  return inBlast(b,p,radius);
}
function inBlast(b,p,radius){
  return rangeSquared(b,p)<=radius*radius+1e-6;
}
function rangeSquared(b,p){
  const x=p.x-b.x,z=p.z-b.z;
  const u=abs(x*b.dx+z*b.dz),v=abs(z*b.dx-x*b.dz);
  const roof=b.eaves+b.rise*max(0,1-v/b.d);
  const h=max(b.bottom-p.y,p.y-roof,0);
  return max(0,u-b.w)**2+max(0,v-b.d)**2+h*h;
}

function change(event,broken){
  if(event.applied===broken)return;
  const street=town.uniforms.street.value;
  const data=street.image.data;
  let dirty=false,rows;
  for(const b of event.hits){
    b.destroyed=broken;
    b.onBreak?.(broken);
    if(b.light){
      b.lightY??=b.light[1];
      b.light[1]=broken?b.bottom:b.lightY;
    }
    for(const part of b.parts){
      const {index,start,count}=part;
      if(broken){
        part.saved=index.array.slice(start,start+count);
        index.array.fill(0,start,start+count);
      }else{
        index.array.set(part.saved,start);
        part.saved=null;
      }
      // Hidden trim can miss many uploads during a wave or replay seek.
      // Bound the list of deferred ranges until this batch is drawn again.
      if(index.updateRanges.length>=128){
        index.clearUpdateRanges();
        index.addUpdateRange(0,index.count);
      }else if(index.updateRanges[0]?.count!==index.count)index.addUpdateRange(start,count);
      index.needsUpdate=true;
    }
    // Erase projected roof shadows, retaining road paint in channel R.
    // Three r180 counts partial image offsets in groups of four even for RG.
    if(b.shadow){
      if(broken)b.shadowBefore=b.shadow.map(n=>data[n]);
      for(let i=0;i<b.shadow.length;i++){
        const n=b.shadow[i];
        data[n]=broken?(b.kind==='tower'?100:0):b.shadowBefore[i];
        if(town.uploaded){
          // Coalesce the many addresses on a street into one texture
          // upload per touched scanline. Ranges may not span two rows.
          const row=floor(n/(street.image.width*2)),pixel=(n-1)*2;
          const span=(rows??=new Map()).get(row);
          if(span){span[0]=min(span[0],pixel);span[1]=max(span[1],pixel)}
          else rows.set(row,[pixel,pixel]);
        }
      }
      dirty=true;
    }
  }
  if(rows)for(const [lo,hi] of rows.values())street.addUpdateRange(lo,hi-lo+4);
  if(dirty)street.needsUpdate=true;
  event.applied=broken;
}

export function damageScenery(p,radius=35,time=0,report,treesOnly=false){
  // Sample the undamaged street mask before erasing any roof shadows.
  const trees=damageTrees(p,radius,time,town?.ground);
  if(trees)report?.('tree',trees);
  return treesOnly?trees:trees+damageBuildings(p,radius,time,report);
}
function damageBuildings(p,radius,time,report){
  if(!town||p.y-radius>town.ceiling||!Number.isFinite(p.x+p.y+p.z+radius)||radius<0)return 0;
  const targets=new Set();
  for(let i=floor((p.x-radius)/64);i<=floor((p.x+radius)/64);i++)
    for(let j=floor((p.z-radius)/64);j<=floor((p.z+radius)/64);j++){
      const cell=town.cells.get(i*65536+j);
      if(cell)for(const b of cell)if(affected(b,p,radius))targets.add(b);
    }
  if(!targets.size)return 0;
  return breakLots([...targets],p,time,report);
}

// Visit occupied lots once. Band by the first wall or crown touched, using
// exactly the same oriented footprints as a small strike. A lot can belong
// to several cells and may be struck separately before the wave arrives.
export function planDistrictWave(p,radius,width){
  if(!town||p.y-radius>town.ceiling)return;
  const district=town,bands=[],seen=new Set();
  for(let i=floor((p.x-radius)/64);i<=floor((p.x+radius)/64);i++){
    const x=max(0,abs((i+.5)*64-p.x)-32);
    const span=Math.sqrt(max(0,radius*radius-x*x));
    for(let j=floor((p.z-span)/64);j<=floor((p.z+span)/64);j++){
      const cell=town.cells.get(i*65536+j);
      if(!cell)continue;
      for(const b of cell){
        if(!b.parts?.length||b.destroyed||seen.has(b))continue;
        seen.add(b);
        let d=rangeSquared(b,p);
        if(b.crown)for(const cap of b.crown)d=min(d,rangeSquared(cap,p));
        // Vary the outer edge by address. A repeated pass over the same
        // point leaves exactly the same surviving outlying properties.
        const seed=(Math.imul(Math.round(b.x*4),73856093)^Math.imul(Math.round(b.z*4),19349663))>>>0;
        const reach=radius*(.4+.6*seed/4294967296);
        if(d<=reach*reach)(bands[Math.ceil(Math.sqrt(d)/width)]??=[]).push(b);
      }
    }
  }
  const budget={indices:540000,plumes:24};
  return (ring,time,report)=>{
    if(town!==district||!bands[ring])return 0;
    const hits=bands[ring].filter(b=>!b.destroyed);
    bands[ring]=null;
    return hits.length?breakLots(hits,p,time,report,budget):0;
  };
}

function breakLots(hits,p,time,report,budget){
  const batch=town.batch(),chunks=[];
  const targetsInBlast=hits.map(b=>{
    let fall=b.kind==='car'||b.kind==='ship'||b.kind==='viaduct'||b.wreck?null:fallProfile(b,p,town.ground);
    if(budget){
      // Keep the real outer shell moving. Copying every window fitting
      // and garden prop would dwarf the distant skyline many times over.
      if(fall&&b.parts[0].count<=budget.indices){
        budget.indices-=b.parts[0].count;
        fall.delay=.08+.07*sin(b.x+b.z);
        fall.nx*=-1;fall.nz*=-1;
      }else fall=null;
      leveledLot(batch,b);
    }else wreck(batch,b,town.ground,p,chunks,fall);
    return {b,fall};
  });
  const rubble=new T.Mesh(batch.geometry(),town.mat);
  rubble.name='Scorched lots';
  const plumes=budget?targetsInBlast.filter(t=>t.fall?.height>40).slice(0,budget.plumes):targetsInBlast;
  if(budget)budget.plumes-=plumes.length;
  const ash=plumes.length?smoke(plumes,time):null;
  town.parent.add(rubble);
  if(ash){town.parent.add(ash);airborne(ash)}
  const event={hits,time,rubble,ash,applied:false,range:budget?12000:4200,tumble:tumblingSlabs(rubble.geometry,chunks)};
  event.collapse=collapse(rubble,targetsInBlast,town.mat,!!budget);
  const debris=districtGrid();
  debris.add(rubble.geometry,chunks);
  const {min:lo,max:hi}=rubble.geometry.boundingBox;
  event.removeSolid=registerSolids('wreck',(a,b,r)=>{
    if(!event.applied)return Infinity;
    if(!event.tumble&&boxHit(a,b,r,lo.x,lo.y,lo.z,hi.x,hi.y,hi.z)===Infinity)return Infinity;
    return debris.hit(a,b,r);
  });
  town.history.push(event);
  change(event,true);
  if(report)for(const b of hits)report(b.kind);
  return hits.length;
}

export function resetScenery(){
  resetTrees();
  if(!town)return;
  for(const event of town.history){
    change(event,false);
    town.parent.remove(event.rubble);
    event.removeSolid();
    event.collapse?.release();
    event.rubble.geometry.dispose();
    if(event.ash){
      town.parent.remove(event.ash);
      event.ash.geometry.dispose();
      event.ash.material.dispose();
    }
  }
  town.history.length=0;
}

export function connectDamage(cells,parent,ground,uniforms,common,batch,mat){
  resetScenery();
  let ceiling=0;
  for(const cell of cells.values())for(const b of cell){
    ceiling=max(ceiling,b.eaves+b.rise);
    if(b.crown)for(const cap of b.crown)ceiling=max(ceiling,cap.eaves);
  }
  const state=town={cells,parent,ground,uniforms,common,batch,mat,ceiling,history:[]};
  uniforms.street.value.onUpdate=()=>{state.uploaded=true};
  return (camera,time)=>{
    for(const event of state.history){
      const age=time-event.time;
      change(event,age>=-1e-4);
      const d=event.rubble.geometry.boundingBox.distanceToPoint(camera.position);
      event.rubble.visible=event.applied&&d<event.range;
      event.collapse?.update(event.rubble.visible?age:-1);
      if(event.rubble.visible&&event.tumble)event.tumble(max(0,age));
      if(event.ash){
        event.ash.visible=event.applied&&age<65&&d<7400;
        event.ash.material.uniforms.age.value=max(0,age);
      }
    }
  };
}

// One dark foundation and two folded slabs replace a shower of individual
// fragments. Their triangles share the normal rubble collision grid.
function leveledLot(batch,b){
  const {x,z,w,d,dx,dz}=b;
  const car=b.kind==='car',deck=b.kind==='viaduct',ship=b.kind==='ship';
  const floor=ship||deck?0:b.bottom;
  const peak=car?.49:min(5.6,.55+.11*(b.eaves-b.bottom));
  const phase=sin(x*12.35+z*4.79);
  const P=(u,h,v)=>{
    const a=x+dx*u*w-dz*v*d,c=z+dz*u*w+dx*v*d;
    const base=ship||b.facade?floor:max(floor,town.ground(a,c));
    return [a,base+h,c];
  };
  batch.face(0x272423,[P(-1.14,.1,-1.04),P(1.05,.1,-1.13),P(1.11,.1,1.06),P(-1.08,.1,1.12)]);
  const ridge=P(.34*phase,peak,-.2),lip=P(-.7,.64*peak,.11);
  const a=P(-1,.13,-.82),c=P(.88,.16,-.94),e=P(1,.12,.87),g=P(-.83,.12,.96);
  batch.face(0x393430,[a,c,ridge,lip]);
  batch.face(0x473f39,[ridge,c,e]);
  batch.face(phase>0?0x615850:0x514c49,[lip,ridge,e,g]);
  batch.face(0x322e2d,[a,lip,g]);
  if(car||ship)return;
  const split=.41*phase;
  batch.face(0x6e655c,[P(-.81,.8*peak,split-.09),P(.94,.42*peak,split+.19),
    P(.85,.59*peak,split+.38),P(-.75,peak,split+.14)]);
}

// Orient broken slabs and blackened structural members in the original
// lot frame. Scatter and tilt are seeded, including after a replay seek.
function wreck(batch,b,ground,origin,chunks,fall){
  if(b.wreck)return b.wreck(batch,b,ground,origin,chunks);
  let seed=(b.x*317+b.z*59)|0;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  if(b.kind==='ship'||b.kind==='viaduct'&&ground(b.x,b.z)<0){
    // The marina is at sea level. Leave low floating fragments between
    // the piers, without projecting a foundation onto the seabed.
    for(let i=0;i<12;i++){
      const x=b.x+(random()-.5)*2.2*b.w,z=b.z+(random()-.5)*2.1*b.d;
      const angle=random()*Math.PI,c=cos(angle),s=sin(angle);
      const tilt=(random()-.5)*.43;
      const plank=(a,h,v)=>[x+c*a-s*v,.13+h+tilt*v,z+s*a+c*v];
      batch.solid(plank,0,-.25,0,.15+random()*.61,.34,1+random()*2.3,i%3?0x48382e:0xa19680);
    }
    return;
  }
  const point=(u,y,v)=>{
    const x=b.x+b.dx*u-b.dz*v,z=b.z+b.dz*u+b.dx*v;
    return [x,(b.kind==='boathouse'||b.kind==='tower'?b.bottom:ground(x,z))+y,z];
  };
  const car=b.kind==='car',w=b.w,d=b.d;
  const peak=car?.55:min(4.2,1.02+.113*(b.eaves-b.bottom));
  const core=point(0,.31,0);
  // Broken perimeter and soot, conforming to the slope of each lot.
  const rim=[],edge=[];
  for(let i=0;i<24;i++){
    const a=Math.PI*i/12,f=1/max(.67,abs(sin(a)),abs(cos(a)));
    const u=(w+1)*cos(a)*f,v=(d+1)*sin(a)*f,r=1.05+.34*random();
    rim.push(point(u,.26,v));edge.push(point(r*u,.18,r*v));
  }
  for(let i=0;i<24;i++){
    const j=(i+1)%24;
    batch.face(0x211f1d,[core,rim[i],rim[j]]);
    batch.face(i%3?0x37332f:0x423c34,[rim[i],edge[i],edge[j],rim[j]]);
  }
  const colors=[0x4b4140,0x3e3933,0x242525,0x65584f,0x665552,0x85807b];
  const count=car?9:24+floor(w*d*.37);
  for(let i=0;i<count;i++){
    const u=(2*random()-1)*w,v=(2*random()-1)*d;
    const mound=peak*max(.14,1-.38*((u/w)**2+(v/d)**2));
    const a=i%4?(random()-.5)*1.32:Math.PI*.5;
    const c=cos(a),s=sin(a),pitch=(random()-.5)*.58;
    const P=(x,h,z)=>point(u+c*x-s*z,h+x*pitch,v+s*x+c*z);
    const beam=i%6===0;
    const length=car?.6+random():min(w,1.7+4.7*random());
    const start=batch.vertexCount;
    batch.solid(P,0,-.49,0,length,.53+mound*(.28+.92*random()),beam?.34:length*(.36+.51*random()),
      beam?0x302824:colors[floor(random()*colors.length)]);
    if(!car&&i%4===0){
      const [x,y,z]=P(0,mound*.33,0);
      const bearing=Math.atan2(z-origin.z,x-origin.x)+.57*sin(3.9*i+u);
      const reach=min(12,b.w+b.d)*(beam?.39:.67+.26*sin(v));
      // Tall facades shed chips at the strike, then kick out lower slabs
      // when the crown reaches the plinth. Keep their arcs below the roof.
      const startY=fall?min(b.eaves+.44*b.rise,origin.y,fall.base+38):b.eaves+.44*b.rise;
      const above=max(.8,startY-y)*(.65+.28*cos(u));
      const delay=fall?fall.delay+(i%12===0?fall.span*.69:.14*random()):0;
      const speed=beam?7.8:10+5*sin(1.7*v);
      const duration=(speed+Math.sqrt(speed*speed+19.62*above))/9.81;
      chunks.push({start:3*start,end:3*batch.vertexCount,x,y,z,above,speed,duration,delay,
        dx:reach*cos(bearing),dz:reach*sin(bearing),bearing,spin:(beam?3.4:7.2)*cos(u)});
    }
  }
  if(car){
    batch.solid(point,0,-.17,0,1.9,.73,4.2,0x232325);
    batch.solid(point,0,.45,-.27,1.66,.35,2.45,0x282725);
  }else{
    for(const side of [-1,1]){
      const u=w*side;
      batch.solid(point,u,-.35,0,.52,.8+peak*.34,d*2,0x514c46);
      batch.solid(point,u,-.31,d*.83,.58,peak*1.29,.69,0x433831);
    }
  }
}

// Reuse the final rubble's triangles for the airborne stage. Each slab
// starts near the original roof and rotates as a rigid body on its own
// ballistic arc. Once settled there are no CPU writes or extra draw calls.
function tumblingSlabs(geometry,chunks){
  if(!chunks.length)return null;
  const attr=geometry.attributes.position,array=attr.array;
  const matrix=new T.Matrix4(),euler=new T.Euler(),v=new T.Vector3();
  let last=-1;
  for(const c of chunks)c.rest=array.slice(c.start,c.end);
  geometry.boundingSphere.radius+=40;
  attr.setUsage(T.DynamicDrawUsage);
  return age=>{
    if(last===age)return;
    let dirty=false;
    for(const c of chunks){
      const t=age-(c.delay||0);
      if(t>=c.duration&&last-(c.delay||0)>=c.duration)continue;
      dirty=true;
      if(t<0||t>=c.duration){array.set(c.rest,c.start);continue}
      const remaining=1-t/c.duration;
      const lift=c.above+t*(c.speed-4.905*t);
      matrix.makeRotationFromEuler(euler.set(c.spin*remaining,c.bearing*remaining,4.12*remaining));
      matrix.setPosition(c.x-c.dx*remaining,c.y+lift,c.z-c.dz*remaining);
      for(let k=0;k<c.rest.length;k+=3){
        v.set(c.rest[k]-c.x,c.rest[k+1]-c.y,c.rest[k+2]-c.z);
        v.applyMatrix4(matrix).toArray(array,c.start+k);
      }
    }
    last=age;
    if(dirty)attr.needsUpdate=true;
  };
}

// One transparent draw per impact for all affected lots. The simulation
// clock drives both lingering plumes and the initial outward dust cloud.
function smoke(hits,time){
  const pos=[],motion=[],uv=[],index=[],timing=[];
  let seed=floor(time*1903);
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const {b,fall} of hits){
    const car=b.kind==='car',size=car?2:min(11,(b.w+b.d)*.63);
    const y=b.kind==='viaduct'?b.bottom:b.kind==='ship'?0:b.kind==='boathouse'||b.kind==='tower'?b.bottom:town.ground(b.x,b.z);
    // Three separate fronts: impact, progressive floor failure and a
    // heavier perimeter billow on landing. All use one particle draw.
    const count=car?7:fall?Math.min(94,34+floor(fall.height*.22)):19;
    for(let i=0;i<count;i++){
      const k=pos.length/3,s=(i+.34*rand())/(car?7:19),r=.64+.69*rand();
      let x=b.x+(rand()-.5)*b.w,z=b.z+(rand()-.5)*b.d;
      let h=y+size*.28,delay=0,dust=i<4?1:0;
      if(fall&&i>=19){
        const a=i*2.39996,f=(i-19)/(count-19);
        const w=b.w*cos(a),d=b.d*sin(a);
        x+=w*b.dx-d*b.dz;z+=d*b.dx+w*b.dz;
        const q=f<.68?f+.14:.9+.12*rand();
        h+=max(0,fall.height*(.62-q*q))*(f<.68?.46:0.);
        delay=fall.delay+fall.span*q;dust=1;
      }
      for(let j=0;j<4;j++){
        pos.push(x,h,z);timing.push(delay);
        motion.push(s,size,r,dust);
        uv.push(j%2,j>>1);
      }
      index.push(k,k+1,k+2,k+1,k+3,k+2);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('timing',new T.Float32BufferAttribute(timing,1));
  geo.setAttribute('motion',new T.Float32BufferAttribute(motion,4));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.computeBoundingSphere();geo.boundingSphere.radius+=193;
  const mat=new T.ShaderMaterial({
    uniforms:{...town.uniforms,age:{value:0}},transparent:true,depthWrite:false,
    vertexShader:town.common+`
      uniform float age;
      attribute vec4 motion;
      attribute float timing;
      varying vec2 q;
      varying vec4 plume;
      void main(){
        float dust=motion.w;
        float scale=motion.y;
        float t=fract(age*.067+motion.x);
        float phase=mix(t,min(1.,max(0.,age-timing)*.27),dust);
        float fade=smoothstep(0.,.12,phase)*(1.-smoothstep(.54,1.,phase));
        fade*=smoothstep(.0,.61,age)*(1.-smoothstep(26.,65.,age));
        if(dust<.5&&t>age*.067)fade=0.;
        float seed=motion.x*31.2+motion.z;
        vec3 p=position;
        p+=phase*vec3(-51.,39.+scale*6.,-16.)*motion.z*(1.-dust);
        p.xz+=phase*scale*(.73+1.1*dust)*vec2(cos(seed),sin(seed));
        p.y+=phase*scale*dust;
        vec4 center=modelViewMatrix*vec4(p,1.);
        center.xy+=(2.*uv-1.)*scale*motion.z*(.84+2.31*phase);
        q=uv*2.-1.;
        plume=vec4(seed,phase,dust,fade*(1.-smoothstep(5200.,7400.,-center.z)));
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:town.common+`
      varying vec2 q;
      varying vec4 plume;
      void main(){
        vec2 p=q*.17+vec2(plume.x,plume.y*.44);
        float n=texture2D(earth,p).r;
        float density=1.-smoothstep(.1,.87,dot(q,q)+.67*(n-.5));
        float a=density*plume.w*mix(.47,.39,plume.z);
        if(a<.008)discard;
        vec3 smoke=mix(vec3(.032,.032,.035),vec3(.342,.278,.224),plume.z);
        vec3 col=smoke*(.48+n+.26*q.y)*(ambient+.46*sunlight);
        col+=vec3(.78,.18,.035)*(1.-smoothstep(.02,.27,plume.y))*(1.-plume.z);
        gl_FragColor=vec4(col,a);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);mesh.name='Rising smoke';mesh.renderOrder=3;
  return mesh;
}
