// The two forest LODs use different scatter grids. Keep sparse replacements
// for affected tiles, independent of the viewport, quality and camera cache.
import * as T from './three.module.js';
import {forestCeiling} from './biomes.js';
import {fractureTalus} from './rock-fracture.js';
import {registerSolids,boxHit} from './solids.js';
const {min,max,abs,sqrt,floor,cos,sin}=Math;
// Talus continues well above the treeline. Include the reach of a full
// rockfall and the chips it can scatter across a neighbouring tile.
const rockCeiling=3900,rockMargin=42;
let forest;
export function damageTrees(p,radius,time,ground){
  return forest?.strike(p,radius,time,ground)??0;
}
export function forestWave(p,time,reach,speed,width){
  if(p.y-reach<=forestCeiling&&p.y+reach>=0)return forest?.wave(p,time,reach,speed,width);
}
export function resetTrees(){forest?.reset()}
export function traceTrees(a,b){return forest?.trace(a,b)??null}

// Entry of a swept point into an ellipsoid of revolution. Scale Y before
// intersecting the sphere. Use the nearer root even for very short steps.
function entry(x,y,z,dx,dy,dz,r,h){
  y*=r/h;dy*=r/h;
  const c=x*x+y*y+z*z-r*r;
  if(c<=0)return 0;
  const b=x*dx+y*dy+z*dz;
  if(b>=0)return Infinity;
  const disc=b*b-c*(dx*dx+dy*dy+dz*dz);
  return disc<0?Infinity:c/(sqrt(disc)-b);
}
// The near tile also owns the talus. Undo the horizontal rotation
// and approximate the bedding shear of talusVertex before clipping against
// the slab and its four bevels. No GPU buffer or camera visibility needed.
const start=new T.Vector3(),end=new T.Vector3();
function slabHit(a,b,r,data,n){
  const x=data[n],y=data[n+1],z=data[n+2],w=data[n+3],h=data[n+4],d=data[n+5];
  const c=cos(data[n+6]),s=sin(data[n+6]),gx=.45*data[n+8],gz=.45*data[n+9];
  const ax=a.x-x,az=a.z-z,bx=b.x-x,bz=b.z-z;
  start.set(c*ax+s*az,a.y-y-gx*ax-gz*az,c*az-s*ax);
  end.set(c*bx+s*bz,b.y-y-gx*bx-gz*bz,c*bz-s*bx);
  const t=boxHit(start,end,r,-w,-1.85*h,-d,w,.86*h,d);
  if(t===Infinity)return t;
  const exit=1-boxHit(end,start,r,-w,-1.85*h,-d,w,.86*h,d);
  const u=start.x/w,v=start.z/d,q=end.x/w,k=end.z/d;
  const limit=1.55+r*Math.hypot(1/w,1/d);
  // Clip the diagonal planes within the slab's entry and exit times.
  start.set(u+v,0,u-v);
  end.set(q+k,1,q-k);
  return boxHit(start,end,0,-limit,t,-limit,limit,exit,limit);
}

function treeHit(a,b,pad,data,n){
  // Palm fronds only occupy the upper portion of the sprite.
  const u=a.x-data[n],v=a.y-data[n+1],s=a.z-data[n+2],h=data[n+3],w=data[n+4];
  const palm=data[n+5]>=8,stem=(palm?.38:.28)*h;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  return min(entry(u,v-(palm?.72:.56)*h,s,dx,dy,dz,(palm?.39:.305)*w+pad,(palm?.21:.405)*h+pad),
    entry(u,v-stem,s,dx,dy,dz,min(.36,(palm?.06:.025)*w)+pad,stem+pad));
}

function trace(a,b,span,read,pad,stone=false,candidates){
  const lo=min(a.y,b.y)-pad,hi=max(a.y,b.y)+pad;
  const ceiling=stone?rockCeiling:forestCeiling;
  if(lo>ceiling||hi<0)return Infinity;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  if(!Number.isFinite(dx+dy+dz+pad))return Infinity;
  // Scattered fragments may cross the boundary of their source tile.
  const margin=stone?rockMargin+Math.SQRT2*pad:16+pad;
  const x0=min(a.x,b.x)-margin,z0=min(a.z,b.z)-margin,x1=max(a.x,b.x)+margin,z1=max(a.z,b.z)+margin;
  let nearest=Infinity;
  for(let i=floor(x0/span);i<=floor(x1/span);i++)for(let j=floor(z0/span);j<=floor(z1/span);j++){
    if(boxHit(a,b,margin,i*span,0,j*span,(i+1)*span,ceiling,(j+1)*span)>=(candidates?Infinity:nearest))continue;
    const tile=read(i,j,lo);
    if(!tile)continue;
    const {data,rocks,box}=tile;
    if(lo>box.max.y||hi<box.min.y)continue;
    if(stone){
      for(let n=0;n<rocks.length;n+=10){
        const x=rocks[n],y=rocks[n+1],z=rocks[n+2],h=rocks[n+4];
        // A narrow slab can become a wide chip after splitting. Include
        // both axes and the bedding incline before the exact bevel test.
        const extent=rocks[n+3]+rocks[n+5],inset=rockMargin-extent;
        if(x<x0+inset||x>x1-inset||z<z0+inset||z>z1-inset)continue;
        const tilt=.45*(abs(rocks[n+8])+abs(rocks[n+9]))*(extent+Math.SQRT2*pad);
        if(y-1.85*h-tilt>hi||y+.86*h+tilt<lo)continue;
        if(candidates)candidates.push(rocks,n);
        else nearest=min(nearest,slabHit(a,b,pad,rocks,n));
      }
      continue;
    }
    for(let n=0;n<data.length;n+=10){
      const x=data[n],y=data[n+1],z=data[n+2],h=data[n+3],w=data[n+4];
      if(y>hi||y+h<lo||x<x0||x>x1||z<z0||z>z1)continue;
      if(candidates){
        const d=16-.39*w;
        if(x<x0+d||x>x1-d||z<z0+d||z>z1-d)continue;
        candidates.push(data,n);
      }
      nearest=min(nearest,treeHit(a,b,pad,data,n));
    }
  }
  if(stone&&candidates)return candidates.length?0:Infinity;
  return nearest<=1?nearest:Infinity;
}

// Use the fracture shader's frame so a toppled tree leaves a short
// stump and a rotating log instead of an invisible standing obstacle.
function timberHit(a,b,r,mesh,elapsed){
  const {center:p,radius:d}=mesh.geometry.boundingSphere;
  if(boxHit(a,b,r,p.x-d,p.y-d,p.z-d,p.x+d,p.y+d,p.z+d)===Infinity)return Infinity;
  const {footing,fallen,fracture}=mesh.geometry.attributes;
  let nearest=Infinity;
  for(let i=0;i<footing.count;i++){
    const seed=fallen.getW(i),dx=fallen.getX(i),dy=fallen.getY(i),dz=fallen.getZ(i);
    const span=Math.hypot(dx,dz),length=Math.hypot(span,dy);
    const t=min(1,max(0,(elapsed-.19*seed)/(.85+.94*seed)));
    const angle=Math.atan2(span,dy)*(fracture.getX(i)?1:t*t*(2-t));
    const c=cos(angle),s=sin(angle),u=dx/span,v=dz/span,drift=fracture.getZ(i)*t;
    const x=footing.getX(i)+u*drift,z=footing.getZ(i)+v*drift;
    const y=footing.getY(i)+(1-t)*(fracture.getY(i)+drift*1.9);
    const ax=a.x-x,az=a.z-z,ay=a.y-y,bx=b.x-x,bz=b.z-z,by=b.y-y;
    const da=u*ax+v*az,db=u*bx+v*bz,w=footing.getW(i);
    start.set(u*az-v*ax,c*ay+s*da,c*da-s*ay);
    end.set(u*bz-v*bx,c*by+s*db,c*db-s*by);
    nearest=min(nearest,boxHit(start,end,r,-w,0,-w,w,length,w));
  }
  return nearest;
}

export function connectForestDamage(scene,uniforms,common,baseGround,span,prepare,readTile){
  resetTrees();
  forest?.disconnect();
  const near=new Map(),far=new Map(),events=[];
  let head=0,clock=0;
  // A district can contain hundreds of thousands of roots. Store the
  // wave, not a survey of every unloaded tile or a mesh per fallen tree.
  // Renderers, collision and later strikes all see the same survivors.
  const waves=[],empty=new Float32Array();
  let revision=0,masks=new WeakMap();
  function wave(p,time,reach,speed,width){
    const front={p,time,reach,speed,width,radius:-1};
    waves.push(front);
    return radius=>{
      front.radius=radius;
      revision++;
    };
  }
  function trees(tile){
    if(!waves.length||!tile?.data.length)return tile;
    let cached=masks.get(tile);
    if(cached?.revision===revision)return cached.result;
    const {box,data}=tile;
    let survivors=data;
    for(const {p,radius} of waves){
      if(radius<0||box.distanceToPoint(p)>radius)continue;
      const dx=max(abs(p.x-box.min.x),abs(p.x-box.max.x));
      const dy=max(abs(p.y-box.min.y),abs(p.y-box.max.y));
      const dz=max(abs(p.z-box.min.z),abs(p.z-box.max.z));
      if(dx*dx+dy*dy+dz*dz<=radius*radius){survivors=empty;break}
      let write=0;
      for(let i=0;i<survivors.length;i+=10){
        const x=survivors[i]-p.x,y=survivors[i+1]-p.y,z=survivors[i+2]-p.z;
        if(x*x+y*y+z*z<=radius*radius)continue;
        if(write!==i){
          if(survivors.buffer===data.buffer)survivors=survivors.slice();
          survivors.copyWithin(write,i,i+10);
        }
        write+=10;
      }
      if(write===0){survivors=empty;break}
      if(write<survivors.length)survivors=survivors.subarray(0,write);
    }
    if(!cached)masks.set(tile,cached={});
    cached.revision=revision;
    // Preserve object identity for the instanced renderer while the front
    // moves through other tiles. Once cleared, even a rewind is reversible.
    if(survivors===data)return cached.result=tile;
    if(survivors!==empty||cached.result?.data!==empty)cached.result={...tile,data:survivors};
    return cached.result;
  }
  // Don't generate full forest tiles for high flights over low ground.
  // The 25 m survey triangles peak at their vertices. Include the apron
  // around each tile and allow 70 m above it for relief detail, crowns,
  // inclined rock and debris. Only cache a local working set of maxima.
  const roofs=new Map();
  let survey;
  function read(i,j,lo){
    const field=uniforms.relief.value.image?.data;
    if(lo>70&&field?.length===4096*4096*4){
      if(survey!==field){roofs.clear();survey=field}
      const id=i*65536+j;
      let roof=roofs.get(id);
      if(roof===undefined){
        const x0=floor((i*span-rockMargin)/25)+1608,z0=floor((j*span-rockMargin)/25)+2448;
        const x1=Math.ceil(((i+1)*span+rockMargin)/25)+1608,z1=Math.ceil(((j+1)*span+rockMargin)/25)+2448;
        if(x0<0||z0<0||x1>=4096||z1>=4096)return null;
        roof=-Infinity;
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
          const k=4*(x+z*4096);
          roof=max(roof,(field[k]<<4)+(field[k+1]>>4)-224+70);
        }
        if(roofs.size>=512)roofs.clear();
        roofs.set(id,roof);
      }
      if(lo>roof)return null;
    }
    return readTile(i,j,false,near);
  }
  function apply(event,on){
    for(const swap of event.swaps)swap.map.set(swap.id,on?swap.after:swap.before);
    if(event.mesh)event.mesh.visible=on;
  }
  function seek(time,eye){
    clock=time;
    for(const front of waves){
      const {width,reach,speed}=front;
      const radius=time<front.time?-1:min(reach,width*floor((time-front.time)*speed/width+1e-7));
      if(front.radius!==radius){front.radius=radius;revision++}
    }
    // Reverse in impact order so overlapping blasts restore the survivor
    // list from immediately before each strike, including a replay seek.
    while(head>0&&events[head-1].time>time+.0001)apply(events[--head],false);
    while(head<events.length&&events[head].time<=time+.0001)apply(events[head++],true);
    for(let i=0;i<head;i++){
      const event=events[i],mesh=event.mesh;
      if(!mesh)continue;
      mesh.visible=mesh.geometry.boundingSphere.distanceToPoint(eye)<1900;
      if(mesh.visible)mesh.material.uniforms.elapsed.value=max(0,time-event.time);
    }
  }
  function reset(){
    for(const {mesh} of events){
      if(!mesh)continue;
      scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
    }
    events.length=head=0;near.clear();far.clear();
    waves.length=0;masks=new WeakMap();
  }
  function strike(p,radius,time,ground=baseGround){
    if(!uniforms.relief.value||p.y-radius>rockCeiling||p.y+radius<0||radius<0||
       !Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
    prepare();
    const swaps=[],fallen=[];
    function clear(map,distant){
      const side=distant?span*3:span,pad=radius+rockMargin;
      for(let i=floor((p.x-pad)/side);i<=floor((p.x+pad)/side);i++)
        for(let j=floor((p.z-pad)/side);j<=floor((p.z+pad)/side);j++){
          const tile=distant?readTile(i,j,true,map):read(i,j,p.y-radius);
          if(!tile||tile.box.distanceToPoint(p)>radius)continue;
          const src=trees(tile).data;
          const broken=!distant&&tile.rocks.length&&fractureTalus(tile,p,radius,ground,slabHit);
          let survivors,write=0;
          for(let n=0;n<src.length;n+=10){
            const dx=src[n]-p.x,dz=src[n+2]-p.z,dy=p.y-src[n+1],h=src[n+3],w=src[n+4];
            const horizontal=dx*dx+dz*dz;
            // The far strip represents a grove, not a single wide trunk.
            // Drop cards centered in the clearing without eating its rim.
            const r=distant?radius+.09*w:radius+.305*w;
            const vertical=max(0,-dy,dy-h);
            if(horizontal<=r*r&&vertical*vertical+max(0,sqrt(horizontal)-(r-radius))**2<=radius*radius){
              if(!survivors)survivors=src.slice();
              if(!distant)fallen.push(src.subarray(n,n+10));
              continue;
            }
            if(survivors)survivors.copyWithin(write,n,n+10);
            write+=10;
          }
          if(survivors||broken)swaps.push({map,id:i*65536+j,before:tile,
            after:{...tile,...broken,data:survivors?survivors.subarray(0,write):src}});
        }
    }
    clear(near,false);
    if(!swaps.length)return 0;
    if(fallen.length)clear(far,true);
    const mesh=fallen.length?timber(p,radius,fallen,ground,uniforms,common):null;
    if(mesh)scene.add(mesh);
    const event={mesh,swaps,time};
    events.push(event);apply(event,true);head++;
    return fallen.length;
  }
  function standingTile(i,j,lo){return trees(read(i,j,lo))}
  function standing(a,b,r,candidates){
    if(!uniforms.relief.value||min(a.y,b.y)>forestCeiling+r)return Infinity;
    prepare();
    return trace(a,b,span,standingTile,r,false,candidates);
  }
  // One tile scan per flight step. The nose, wings and tail sweep only
  // trees inside the padded path. Camera and weapon queries are independent.
  const candidates=[];
  const removeTrees=registerSolids('tree',(a,b,r,jet,broad)=>{
    let nearest=Infinity;
    if(broad){
      candidates.length=0;
      nearest=standing(a,b,r,candidates);
    }else if(jet){
      for(let n=0;n<candidates.length;n+=2)
        nearest=min(nearest,treeHit(a,b,r,candidates[n],candidates[n+1]));
    }else nearest=standing(a,b,r);
    for(let i=0;i<head;i++){
      const {mesh,time}=events[i];
      if(!mesh)continue;
      nearest=min(nearest,timberHit(a,b,r,mesh,clock-time));
    }
    return nearest;
  });
  const stones=[];
  const removeRocks=registerSolids('rock',(a,b,r,jet,broad)=>{
    if(broad)stones.length=0;
    else if(jet){
      let nearest=Infinity;
      for(let n=0;n<stones.length;n+=2)
        nearest=min(nearest,slabHit(a,b,r,stones[n],stones[n+1]));
      return nearest;
    }
    if(!uniforms.relief.value||min(a.y,b.y)>rockCeiling+r||max(a.y,b.y)<-r)return Infinity;
    prepare();
    return trace(a,b,span,read,r,true,broad?stones:null);
  });
  forest={strike,wave,reset,disconnect(){removeTrees();removeRocks()},trace(a,b){
    // Real projectiles use this path, not the camera/airframe providers.
    // Resolve the nearest object before the caller compares it to roofs.
    if(!uniforms.relief.value||min(a.y,b.y)>rockCeiling||max(a.y,b.y)<0)return null;
    prepare();
    const tree=trace(a,b,span,standingTile,0),rock=tree===0?Infinity:trace(a,b,span,read,0,true);
    const t=min(tree,rock);
    if(t===Infinity)return null;
    const point=new T.Vector3().lerpVectors(a,b,t);
    point.kind=rock<tree?'rock':'tree';
    return point;
  }};
  return {near,far,seek,trees};
}

// Ring heights run from butt to crown. Fracture offsets are in radii so
// the same torn fibres fit a short stump and a long, slender trunk.
function timberShape(geometry){
  const positions=[],normals=[],grain=[],index=[];
  const split=[.68,-.16,.27,-.32,.84,.03,.45,-.21];
  function ring(level,radius,tear,face,shade){
    const base=positions.length/3;
    for(let i=0;i<8;i++){
      const u=cos(i*Math.PI/4),v=sin(i*Math.PI/4);
      const ridge=i%2?1:.87;
      positions.push(u*radius*ridge,level,v*radius*ridge);
      if(face)normals.push(0,face,0);
      else normals.push(u,0,v);
      grain.push(tear*split[i],shade*(face?1:ridge*ridge));
    }
    return base;
  }
  function band(a,b){
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      index.push(a+i,b+i,b+j,a+i,b+j,a+j);
    }
  }
  const butt=ring(0,1,1,0,.65),shaft=ring(.28,.81,0,0,1.14),tip=ring(1,.57,1,0,.84);
  band(butt,shaft);band(shaft,tip);
  for(const side of [-1,1]){
    const y=side>0?1:0,r=side>0?.57:1;
    const lip=ring(y,r,1,side,.52),sap=ring(y,.74*r,.17,side,1.32);
    if(side>0)band(lip,sap);else band(sap,lip);
    const core=positions.length/3;
    positions.push(.08*r,y,-.06*r);normals.push(0,side,0);grain.push(-.1*side,.46);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      if(side>0)index.push(core,sap+j,sap+i);
      else index.push(core,sap+i,sap+j);
    }
  }
  geometry.setIndex(index);
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('grain',new T.Float32BufferAttribute(grain,2));
}

// One instanced draw per clearing. Trunks break above their rooted stumps,
// swing away from the wave, then rest on the slope at their far endpoints.
// All motion is evaluated from impact age, including in the flight recorder.
function timber(p,radius,fallen,ground,uniforms,common){
  const feet=[],ends=[],motion=[];
  function piece(x,y,z,r,dx,dy,dz,seed,stump,lift,drift){
    feet.push(x,y,z,r);ends.push(dx,dy,dz,seed);motion.push(stump,lift,drift);
  }
  for(const tree of fallen){
    const [x,,z,height,width,,seed]=tree;
    const dx=x-p.x,dz=z-p.z,dist=sqrt(dx*dx+dz*dz);
    const force=1-min(1,dist/max(1,radius));
    const angle=Math.atan2(dz,dx)+(seed-.5)*1.05;
    const r=min(.42,.09+width*.032),y=ground(x,z);
    const stump=min(2.6,(.47+height*.08)*(.78+.67*seed)*(1-.67*force));
    piece(x,y-.35,z,r*1.18,.18*cos(angle),stump+.35,.18*sin(angle),seed,1,0,0);
    if(height<3.6)continue;
    if(force>.82){
      // At the blast centre only a split billet survives. Use the same
      // ballistic arc and swept solid as the longer, hinged outer trunks.
      const bearing=angle+(seed-.5)*1.6,u=cos(bearing),v=sin(bearing);
      const drift=force*(3+4*seed),length=min(2.4,height*.23),w=r*.53;
      const foot=ground(x+u*drift,z+v*drift)+w;
      const end=ground(x+u*(drift+length),z+v*(drift+length))+w*.65;
      piece(x,foot,z,w,u*length,end-foot,v,seed,0,y+stump-foot,drift);
      continue;
    }
    const length=height*(.42+.39*seed)*(1-.53*force);
    const drift=force*(1+seed*3);
    const u=cos(angle)*length,v=sin(angle)*length;
    const end=ground(x+u+cos(angle)*drift,z+v+sin(angle)*drift)+r*.8;
    const foot=ground(x+cos(angle)*drift,z+sin(angle)*drift)+r;
    piece(x,foot,z,r,u,end-foot,v,seed,0,y+stump-foot,drift);
  }
  const geometry=new T.InstancedBufferGeometry();
  timberShape(geometry);
  geometry.setAttribute('footing',new T.InstancedBufferAttribute(new Float32Array(feet),4));
  geometry.setAttribute('fallen',new T.InstancedBufferAttribute(new Float32Array(ends),4));
  geometry.setAttribute('fracture',new T.InstancedBufferAttribute(new Float32Array(motion),3));
  geometry.instanceCount=feet.length/4;
  geometry.boundingSphere=new T.Sphere(new T.Vector3(p.x,p.y,p.z),radius+62);
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,elapsed:{value:0}},
    vertexShader:common+`
      uniform float elapsed;
      attribute vec4 footing,fallen;
      attribute vec3 fracture;
      attribute vec2 grain;
      varying vec3 tint;
      void main(){
        float t=clamp((elapsed-.19*fallen.w)/(.85+.94*fallen.w),0.,1.);
        float a=mix(t*t*(2.-t),1.,fracture.x);
        vec2 dir=normalize(fallen.xz);
        float theta=atan(length(fallen.xz),fallen.y)*a;
        vec3 up=vec3(sin(theta)*dir.x,cos(theta),sin(theta)*dir.y);
        vec3 across=vec3(-dir.y,0.,dir.x);
        vec3 forward=cross(across,up);
        vec3 center=footing.xyz;
        center.xz+=dir*fracture.z*t;
        center.y+=(1.-t)*(fracture.y+fracture.z*1.9*t);
        float height=length(fallen.xyz);
        float tear=min(height*.24,footing.w*(.68+.46*fallen.w));
        float flare=1.+fracture.x*position.y*.42;
        vec3 v=center+up*(position.y*height+grain.x*tear)
          +footing.w*flare*(position.x*across+position.z*forward);
        vec3 n=normal.x*across+normal.y*up+normal.z*forward;
        vec3 wood=mix(vec3(.038,.025,.019),vec3(.14,.083,.042),fallen.w);
        wood=mix(wood,vec3(.35,.21,.115),abs(normal.y)*.83);
        tint=wood*grain.y*(ambient+sunlight*max(0.,dot(n,sun)));
        tint+=vec3(.64,.084,.009)*grain.y*abs(normal.y)*(1.-smoothstep(.6,5.,elapsed));
        tint=atmosphere(tint,v);
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Broken timber';
  return mesh;
}
