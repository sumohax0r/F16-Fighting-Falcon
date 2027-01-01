// Property damage operates on the existing district meshes. Keep only
// index spans until impact, then save the affected triangles for replay.
import * as T from './three.module.js';
import {boxHit,registerSolids} from './solids.js';
import {districtGrid} from './district-solids.js';
import {damageTrees,resetTrees,traceTrees} from './blowdown.js';
import {collapse,fallProfile} from './collapse.js';
import {followGround,looseSlab,tumblingSlabs} from './rubble.js';
import {airborne} from './airborne.js';
import {urbanParticles,urbanVertex,urbanFragment} from './urban-blast.js';
import {craterOffset,craterUniforms} from './craters.js';
import {foundationSupport} from './foundation.js';
import {foundationFloor} from './foundation-floor.js';
import {atPort} from './port-site.js';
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
  if(b.crown)for(const cap of b.crown)if(inBlast(cap,p,radius))return true;
  return inBlast(b,p,radius);
}
function inBlast(b,p,radius){
  return rangeSquared(b,p)<=radius*radius+1e-6;
}
function rangeSquared(b,p,planar=false){
  const x=p.x-b.x,z=p.z-b.z;
  const u=abs(x*b.dx+z*b.dz),v=abs(z*b.dx-x*b.dz);
  const roof=b.eaves+b.rise*max(0,1-v/b.d);
  const h=planar?0:max(b.bottom-p.y,p.y-roof,0);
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

// Skyline office blocks stand on the terrain. The port sheds and the
// separately tracked towers, boatsheds and beacons stand on solid decks.
const terrainLots=new Set(['house','apartment','office','shop','barn','silo','commercial','tunnel','car']);
function isTerrainLot(b){
  if(!terrainLots.has(b.kind)||b.wreck||atPort(b.x,b.z))return false;
  // Old Quay's commercial buildings share a raised retaining wall.
  return b.kind!=='commercial'||b.bottom<=town.ground(b.x,b.z)-craterOffset(b.x,b.z)+.25;
}
function footing(b){
  // Reject intact districts before sampling (especially during a wide wave).
  const bounds=craterUniforms.craterBounds.value,r=b.w+b.d;
  if(bounds.x>bounds.z||b.x+r<bounds.x||b.x-r>bounds.z||b.z+r<bounds.y||b.z-r>bounds.w)return null;
  if(b.kind==='car'||!isTerrainLot(b))return null;
  const support=foundationSupport(b,craterOffset);
  if(!support)return null;
  support.floor=foundationFloor(b,town.ground);
  support.grade=support.floor(b.x,b.z)-craterOffset(b.x,b.z);
  return support;
}

export function damageScenery(p,radius=35,time=0,report,treesOnly=false,cutReach=0){
  // Sample the undamaged street mask before erasing any roof shadows.
  const trees=damageTrees(p,radius,time,town?.ground);
  if(trees)report?.('tree',trees);
  return treesOnly?trees:trees+damageBuildings(p,radius,time,report,cutReach);
}
function damageBuildings(p,radius,time,report,cutReach){
  if(!town||(!cutReach&&p.y-radius>town.ceiling)||!Number.isFinite(p.x+p.y+p.z+radius+cutReach)||radius<0)return 0;
  const reach=max(radius,cutReach),seen=new Set(),hits=[];
  let indirect;
  for(let i=floor((p.x-reach)/64);i<=floor((p.x+reach)/64);i++)
    for(let j=floor((p.z-reach)/64);j<=floor((p.z+reach)/64);j++){
      const cell=town.cells.get(i*65536+j);
      if(cell)for(const b of cell){
        if(!b.parts||b.destroyed||seen.has(b))continue;
        seen.add(b);
        if(!affected(b,p,radius)){
          // A strike deep in a cut can miss a nearby wall in 3D while
          // undermining its footing. Only a new excavation can trigger it.
          if(cutReach<=0||rangeSquared(b,p,true)>cutReach*cutReach)continue;
          const support=footing(b);
          if(!support?.failed)continue;
          (indirect??=new Map()).set(b,support);
        }
        hits.push(b);
      }
    }
  return hits.length?breakLots(hits,p,time,report,null,indirect):0;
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

function breakLots(hits,p,time,report,budget,indirect){
  const batch=town.batch(),chunks=[];
  const targetsInBlast=hits.map(b=>{
    const foundation=indirect?.get(b),support=foundation??footing(b);
    let fall=b.kind==='car'||b.kind==='ship'||b.kind==='viaduct'||b.wreck?null:fallProfile(b,p,town.ground,support);
    if(budget){
      // Keep the real outer shell moving. Copying every window fitting
      // and garden prop would dwarf the distant skyline many times over.
      if(fall&&b.parts[0].count<=budget.indices){
        budget.indices-=b.parts[0].count;
        fall.delay=.08+.07*sin(b.x+b.z);
        if(!support?.failed){fall.nx*=-1;fall.nz*=-1}
      }else fall=null;
      leveledLot(batch,b,fall);
    }else wreck(batch,b,town.ground,p,chunks,fall);
    return {b,fall,foundation:!!foundation};
  });
  const rubble=new T.Mesh(batch.geometry(),town.mat);
  rubble.name='Scorched lots';
  const plumes=budget?targetsInBlast.filter(t=>t.fall?.height>40).slice(0,budget.plumes):targetsInBlast;
  if(budget)budget.plumes-=plumes.length;
  const ash=plumes.length?smoke(plumes,time,p,!!budget):null;
  town.parent.add(rubble);
  if(ash){town.parent.add(ash);airborne(ash)}
  const event={hits,time,rubble,ash,applied:false,range:budget?12000:4200,
    tumble:tumblingSlabs(rubble.geometry,chunks,batch.beds)};
  event.collapse=collapse(rubble,targetsInBlast,town.mat,!!budget);
  const debris=districtGrid();
  debris.add(rubble.geometry,chunks);
  event.tumble?.(0);
  const {min:lo,max:hi}=rubble.geometry.boundingBox;
  event.removeSolid=registerSolids('wreck',(a,b,r)=>{
    if(!event.applied)return Infinity;
    const walls=event.collapse?.hit(a,b,r)??Infinity;
    if(!walls||boxHit(a,b,r,lo.x,lo.y,lo.z,hi.x,hi.y,hi.z)===Infinity)return walls;
    return min(walls,debris.hit(a,b,r));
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
      if(event.applied&&event.tumble)event.tumble(max(0,age));
      if(event.ash){
        event.ash.visible=event.applied&&age<65&&d<7400;
        event.ash.material.uniforms.age.value=max(0,age);
      }
    }
  };
}

// Farm cargo and the lighthouse plinth are removed with their shells.
function restsOnTerrain(b){
  if(b.kind==='warehouse')return abs(b.bottom-town.ground(b.x,b.z)+craterOffset(b.x,b.z))<.01;
  return isTerrainLot(b)||b.kind==='crate'||b.kind==='bale'||b.kind==='lighthouse';
}

// The slab, slopes and scorched footing share eight ground samples. A
// single ten-triangle surface lets a crater dip through the whole lot.
function leveledLot(batch,b,fall){
  const start=3*batch.vertexCount;
  const {x,z,w,d,dx,dz}=b;
  const car=b.kind==='car',deck=b.kind==='viaduct',ship=b.kind==='ship';
  const floor=ship||deck?0:b.bottom;
  const onGround=restsOnTerrain(b);
  const peak=car?.49:min(5.6,.55+.11*(b.eaves-b.bottom));
  const phase=sin(x*12.35+z*4.79);
  const P=(u,h,v)=>{
    const a=x+dx*u*w-dz*v*d,c=z+dz*u*w+dx*v*d;
    // City terraces are level before a strike. Skip the full relief
    // lookup on the thousands of addresses reached by a district wave.
    const base=ship?0:b.facade?floor+craterOffset(a,c):
      onGround?town.ground(a,c):max(floor,town.ground(a,c));
    return [a,base+h,c];
  };
  const a=P(-1.14,.1,-1.04),c=P(1.05,.1,-1.13),e=P(1.11,.1,1.06),g=P(-1.08,.1,1.12);
  const tint=phase>0?0x615850:0x514c49;
  if(car||ship){
    batch.face(0x272423,[a,c,e,g]);
    const ridge=P(.34*phase,peak,-.2),lip=P(-.7,.64*peak,.11);
    const l=P(-1,.13,-.82),r=P(.88,.16,-.94),s=P(1,.12,.87),t=P(-.83,.12,.96);
    batch.face(0x393430,[l,r,ridge,lip]);
    batch.face(0x473f39,[ridge,r,s]);
    batch.face(tint,[lip,ridge,s,t]);
    batch.face(0x322e2d,[l,lip,t]);
    if(onGround)followGround(batch,start);
    return;
  }
  // Pull the fold toward the unsupported side in the lot's local frame.
  const support=fall?.support;
  const shift=.16*(support?.bias??0);
  const u=shift?shift*(dx*support.nx+dz*support.nz):0;
  const v=.13*phase+(shift?shift*(dx*support.nz-dz*support.nx):0);
  const left=P(u-.74,.14,v-.21),ridge=P(u+.14,peak,v-.12);
  const right=P(u+.75,.15,v+.25),lip=P(u-.22,.69*peak,v+.18);
  batch.face(0x272423,[g,a,left]);
  batch.face(0x272423,[c,e,right]);
  batch.face(0x393430,[a,c,ridge,left]);
  batch.face(0x473f39,[c,right,ridge]);
  batch.face(tint,[e,g,lip,right]);
  batch.face(0x322e2d,[g,left,lip]);
  batch.face(0x6e655c,[ridge,right,lip,left]);
  if(onGround)followGround(batch,start);
}

// Orient broken slabs and blackened structural members in the original
// lot frame. Scatter and tilt are seeded, including after a replay seek.
function wreck(batch,b,ground,origin,chunks,fall){
  if(b.wreck)return b.wreck(batch,b,ground,origin,chunks);
  // Bound persistent debris for a packed city block. Keep a sealed
  // terrain-following pile even for lots past the detailed mesh budget.
  if(batch.vertexCount>=32000)return leveledLot(batch,b,fall);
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
  const start=3*batch.vertexCount,onGround=restsOnTerrain(b);
  const seat=onGround?ground:()=>b.bottom;
  const point=(u,y,v)=>{
    const x=b.x+b.dx*u-b.dz*v,z=b.z+b.dz*u+b.dx*v;
    return [x,seat(x,z)+y,z];
  };
  const car=b.kind==='car',w=b.w,d=b.d;
  const peak=car?.55:min(4.2,1.02+.113*(b.eaves-b.bottom));
  const core=point(0,.31,0);
  // Broken perimeter and soot, conforming to the slope of each lot.
  const bands=max(1,min(5,Math.ceil(max(w,d)/7.5)));
  const rings=Array.from({length:bands},()=>[]),rim=rings[bands-1],edge=[];
  for(let i=0;i<24;i++){
    const a=Math.PI*i/12,f=1/max(.67,abs(sin(a)),abs(cos(a)));
    const u=(w+1)*cos(a)*f,v=(d+1)*sin(a)*f,r=1.05+.34*random();
    for(let j=0;j<bands;j++){
      const t=(j+1)/bands;
      rings[j].push(point(t*u,.26,t*v));
    }
    edge.push(point(r*u,.18,r*v));
  }
  for(let i=0;i<24;i++){
    const j=(i+1)%24;
    batch.face(0x211f1d,[core,rings[0][i],rings[0][j]]);
    for(let k=1;k<bands;k++){
      const inner=rings[k-1],outer=rings[k];
      batch.face(0x211f1d,[inner[i],outer[i],outer[j],inner[j]]);
    }
    batch.face(i%3?0x37332f:0x423c34,[rim[i],edge[i],edge[j],rim[j]]);
  }
  const colors=[0x4b4140,0x3e3933,0x242525,0x65584f,0x665552,0x85807b];
  const count=car?9:min(104,24+floor(w*d*.37));
  const moving=min(22,Math.ceil(count/3),128-chunks.length);
  for(let i=0;i<count;i++){
    const u=(2*random()-1)*w,v=(2*random()-1)*d;
    const mound=peak*max(.14,1-.38*((u/w)**2+(v/d)**2));
    const a=i%4?(random()-.5)*1.32:Math.PI*.5;
    const c=cos(a),s=sin(a),pitch=(random()-.5)*.58;
    const P=(x,h,z)=>point(u+c*x-s*z,h+x*pitch,v+s*x+c*z);
    const beam=i%6===0;
    const length=car?.6+random():min(w,1.7+4.7*random());
    const height=.53+mound*(.28+.92*random()),width=beam?.34:length*(.36+.51*random());
    const color=beam?0x302824:colors[floor(random()*colors.length)];
    if(fall&&i<moving){
      looseSlab(batch,chunks,b,fall,seat,origin,random,
        {u,v,a,length,width,thickness:min(1.45,height*.65),color,roof:i%2===1});
    }else batch.solid(P,0,-.49,0,length,height,width,color);
  }
  if(car){
    batch.solid(point,0,-.17,0,1.9,.73,4.2,0x232325);
    batch.solid(point,0,.45,-.27,1.66,.35,2.45,0x282725);
  }else{
    for(const side of [-1,1]){
      const u=w*side;
      // Break long retaining walls across the same grade changes.
      const n=Math.ceil(d/3.75),length=2*d/n;
      for(let i=0;i<n;i++)batch.solid(point,u,-.35,(i+.5)*length-d,.52,.8+peak*.34,length*.94,0x514c46);
      batch.solid(point,u,-.31,d*.83,.58,peak*1.29,.69,0x433831);
    }
  }
  if(onGround)followGround(batch,start);
}

function smoke(hits,time,origin,wave){
  const geo=urbanParticles(hits,time,origin,wave,town.ground);
  const mat=new T.ShaderMaterial({
    uniforms:{...town.uniforms,age:{value:0}},transparent:true,depthWrite:false,
    vertexShader:town.common+urbanVertex,fragmentShader:town.common+urbanFragment
  });
  const mesh=new T.Mesh(geo,mat);mesh.name='Rising smoke';mesh.renderOrder=3;
  return mesh;
}
