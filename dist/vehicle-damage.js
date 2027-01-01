// Traces use the latest frame. Blasts can arrive before the first frame
// or long after impact, so the renderers also supply their route samplers.
import * as T from './three.module.js';
import {onStrike} from './worldDamage.js';
import {registerSolids,boxHit} from './solids.js';

let unregister,detachTraffic;
const {min}=Math;
const V=(...p)=>new T.Vector3(...p);

// The main camera can see a different set of cars from the targeting pod.
// Pack the main-view instances first *before* Three uploads their matrices,
// keeping the rest in the same buffer for the pod. Only shorten the draw
// inside the render hooks. Replay and hit tests always see the full fleet.
export function vehicleView(mesh,radius,distance){
  const clip=new T.Matrix4(),primary=new T.Matrix4(),projection=new T.Matrix4(),view=new T.Frustum();
  const sphere=new T.Sphere(V(),radius),g=mesh.geometry,far=g.drawRange.count;
  const start=g.userData.closeStart??0;
  let prepared=false,visible=0,close=false,total=0;
  function swap(attribute,a,b){
    const {array,itemSize:n}=attribute;
    for(let i=a*n,j=b*n;i<(a+1)*n;i++,j++){
      const t=array[i];array[i]=array[j];array[j]=t;
    }
  }
  function scan(camera,pack){
    clip.copy(camera.projectionMatrix);
    // Temporal antialiasing shifts the main projection by a fraction of
    // a pixel after preparation. Pad the four edges to include every tap.
    if(pack){
      clip.elements[0]*=.994;clip.elements[5]*=.994;
    }
    view.setFromProjectionMatrix(clip.multiply(camera.matrixWorldInverse));
    const scale=camera.projectionMatrix.elements[5];
    const limit=camera.isOrthographicCamera?
      (distance*scale>1?Infinity:0):(distance*scale/Math.sqrt(3))**2;
    let count=0,fine=false;
    for(let i=0;i<mesh.count;i++){
      sphere.center.fromArray(mesh.instanceMatrix.array,16*i+12);
      if(!view.intersectsSphere(sphere))continue;
      if(!fine&&sphere.center.distanceToSquared(camera.position)<limit)fine=true;
      if(pack&&count!==i){
        swap(mesh.instanceMatrix,count,i);
        if(mesh.instanceColor)swap(mesh.instanceColor,count,i);
      }
      count++;
      if(!pack&&fine)break;
    }
    if(pack){visible=count;close=fine}
    else{mesh.count=count?total:0;range(fine)}
  }
  function range(fine){
    g.setDrawRange(fine?start:0,fine?g.index.count-start:far);
  }
  function sameView(camera){
    if(!prepared||!camera.matrixWorldInverse.equals(primary))return false;
    const p=projection.elements,q=camera.projectionMatrix.elements;
    for(let i=0;i<16;i++){
      if(i===8||i===9){if(Math.abs(p[i]-q[i])>.005)return false}
      else if(p[i]!==q[i])return false;
    }
    return true;
  }
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    total=mesh.count;
    if(sameView(camera)){
      mesh.count=visible;
      range(close);
    }else scan(camera,false);
  };
  mesh.onAfterRender=()=>{
    mesh.count=total;
    range(false);
  };
  return camera=>{
    prepared=!!camera.projectionMatrix&&mesh.count>0;
    if(!prepared)return;
    primary.copy(camera.matrixWorldInverse);projection.copy(camera.projectionMatrix);
    scan(camera,true);
  };
}

export function vehicleDamage(scene,batch,material){
  const fleet=[],wrecks=[],bounds=new T.Box3();
  let debris,prepare,clock=0;
  const inverse=new T.Matrix4(),ray=new T.Ray(),end=V(),point=V();
  const area=new T.Box3(),origin=V(),spin=new T.Matrix4(),matrix=new T.Matrix4();
  const tilt=new T.Matrix4();
  function body(kind,w,h,d,pose,surface){
    const box=new T.Box3(V(-w/2,0,-d/2),V(w/2,h,d/2));
    const v={kind,box,matrix:new T.Matrix4(),ready:false,hit:Infinity,pose,surface};
    fleet.push(v);
    return v;
  }
  function nearby(v){
    return v.ready&&clock<v.hit&&area.containsPoint(origin.setFromMatrixPosition(v.matrix));
  }
  // Road traffic can bank, bridge trucks scale their chassis and wrecks
  // spin in a scaled local frame. Project world padding onto each box axis.
  function sweep(a,b,r){
    area.set(a,a).expandByPoint(b).expandByScalar(10+r);
    if(!bounds.intersectsBox(area))return Infinity;
    let first=Infinity;
    function check(pose,w,y,h,d){
      const e=inverse.copy(pose).invert().elements;
      ray.origin.copy(a).applyMatrix4(inverse);
      end.copy(b).applyMatrix4(inverse);
      const pad=r*Math.hypot(e[1],e[5],e[9]);
      w+=r*Math.hypot(e[0],e[4],e[8]);
      d+=r*Math.hypot(e[2],e[6],e[10]);
      first=min(first,boxHit(ray.origin,end,0,-w,y-pad,-d,w,h+pad,d));
    }
    for(const v of fleet)if(nearby(v)){
      const {x,y,z}=v.box.max;
      check(v.matrix,x,0,y,z);
    }
    for(const wreck of wrecks)if(wreck.active&&area.containsPoint(origin.setFromMatrixPosition(wreck.matrix)))
      check(wreck.matrix,1.36,-.09,.61,.97);
    return first;
  }
  function trace(a,b){
    // The longest half-length is a freight wagon, including its couplers.
    area.set(a,a).expandByPoint(b).expandByScalar(9);
    let distance=a.distanceToSquared(b),hit=null;
    for(const v of fleet){
      if(!nearby(v))continue;
      inverse.copy(v.matrix).invert();
      ray.origin.copy(a).applyMatrix4(inverse);
      end.copy(b).applyMatrix4(inverse);
      ray.direction.subVectors(end,ray.origin).normalize();
      if(v.box.containsPoint(ray.origin))point.copy(ray.origin);
      else if(!ray.intersectBox(v.box,point))continue;
      point.applyMatrix4(v.matrix);
      const d=point.distanceToSquared(a);
      if(d>distance+1e-8)continue;
      distance=d;hit=point.clone();hit.kind=v.kind;
    }
    return hit;
  }
  function strike(p,radius,time=clock,_store,report){
    if(radius<0||!Number.isFinite(p.x+p.y+p.z+radius+time))return 0;
    area.set(p,p).expandByScalar(radius+9);
    let count=0;
    for(const v of fleet){
      // Leave the rendered poses and bounds intact for other projectiles.
      if(Number.isFinite(v.hit)||!v.pose(time,matrix,area))continue;
      if(!area.containsPoint(origin.setFromMatrixPosition(matrix)))continue;
      point.copy(p).applyMatrix4(inverse.copy(matrix).invert());
      const side=point.x>0?-1:1;
      point.clamp(v.box.min,v.box.max).applyMatrix4(matrix);
      if(point.distanceToSquared(p)>radius*radius+1e-6)continue;
      v.hit=time;v.ready=false;
      report?.(v.kind);
      // The wreck is measured in half-widths and half-lengths.
      wrecks.push({v,matrix:new T.Matrix4(),pose:matrix.clone().scale(v.box.max),side});
      count++;
    }
    return count;
  }
  function reset(){
    for(const {v} of wrecks)v.hit=Infinity;
    wrecks.length=0;
    if(debris)debris.visible=false;
  }
  function update(camera,time){
    clock=time;
    bounds.makeEmpty();
    for(const v of fleet)if(v.ready)bounds.expandByPoint(origin.setFromMatrixPosition(v.matrix));
    if(!wrecks.length)return;
    if(!debris){
      debris=new T.InstancedMesh(wreckage(batch),material,fleet.length);
      debris.name='Burnt vehicles';debris.frustumCulled=false;
      debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
      prepare=vehicleView(debris,8,195);
      scene.add(debris);
    }
    debris.count=0;
    for(const wreck of wrecks){
      const {v,pose,side}=wreck;
      wreck.active=false;
      const age=time-v.hit;
      if(age<0)continue;
      origin.setFromMatrixPosition(pose);
      const floor=v.surface?v.surface(origin,time):origin.y;
      if(floor===null)continue;
      const rail=v.kind==='train',t=min(1,age/(rail?1.05:.76)),arc=t*(1-t);
      spin.makeRotationY(side*t*(rail?.052:.28));
      // Lift the struck side, then rock back before settling. Use the
      // same local rotation for rendering, replay and collision.
      spin.multiply(tilt.makeRotationZ(-side*arc*(rail?.27:1.45)*(1-1.4*t)));
      matrix.multiplyMatrices(pose,spin);
      matrix.elements[13]=floor+(rail?1.9:4.8)*arc;
      wreck.matrix.copy(matrix);wreck.active=true;
      bounds.expandByPoint(origin.setFromMatrixPosition(matrix));
      if(origin.distanceToSquared(camera.position)>3300**2)continue;
      debris.setMatrixAt(debris.count++,matrix);
    }
    debris.visible=debris.count>0;
    if(debris.visible){
      prepare(camera);
      debris.instanceMatrix.needsUpdate=true;
    }
  }
  detachTraffic?.();
  detachTraffic=registerSolids('vehicle',sweep);
  unregister?.();
  unregister=onStrike({trace,strike,reset});
  return {body,update};
}

// An open shell and a folded roof, all in the same instanced draw.
function wreckage(batch){
  const g=batch(),P=(...p)=>p;
  // Distant wheels share the same shell with the collapsed tyres below.
  for(const s of [-1,1])for(const end of [-1,1]){
    g.solid(P,s*.97,0,end*.64,.22,.23,.19,0x181716);
    g.solid(P,s*1.09,.055,end*.64,.055,.12,.095,0x534e48,0,0x776958);
  }
  const closeStart=g.cursor;
  g.solid(P,0,.06,0,1.8,.16,1.9,0x211f1d,0,0x171616);
  const crush=(x,y,z)=>[x+.36*(y-.22),y-(y-.22)*(.31*x+.18*z),z+.16*(y-.22)];
  g.solid(crush,0,.45,.07,1.48,.045,.88,0x352d27,0,0x51453d);
  g.solid(crush,0,.22,.49,1.54,.14,.08,0x2c2724,0,0x65554b);
  // Exposed block, cylinder banks and a radiator tipped into the nose.
  g.solid(P,0,.21,-.68,.83,.11,.37,0x302e2b);
  const radiator=(x,y,z)=>[x,y,z+.48*(y-.22)];
  g.solid(radiator,0,.21,-.92,1.37,.13,.065,0x3c3935,0,0x786957);
  for(const s of [-1,1]){
    g.solid(P,s*.23,.31,-.68,.26,.055,.32,0x47423e,0,0x685f54);
    g.solid(P,0,.03,s*.64,2.1,.13,.12,0x151616);
    g.solid(crush,s*.81,.21,.05,.13,.105,1.35,0x403631,0,0x66534a);
    // The peeled fender still meets its sill at the inboard edge.
    g.solid((x,y,z)=>[x,y-.45*(s*x-.86),z+s*.25*(s*x-.86)],
      s*1.1,.25,s*.38,.48,.04,.26,0x332d29,0,0x58473c);
    for(const end of [-1,1]){
      g.solid(crush,s*.705,.21,.07+end*.38,.096,.25,.075,0x292523,0,0x746254);
    }
  }
  const far=g.cursor;
  // The exposed fins follow the tipped radiator, with several bent
  // towards the engine. Roof seams and glass use the same crush field.
  for(let i=-7;i<=7;i++){
    const x=i*.085,k=x+.012*(i%4);
    g.face(0x221f1e,[radiator(x,.22,-.956),radiator(x+.033,.22,-.956),
      radiator(k+.033,.33,-.956),radiator(k,.33,-.956)]);
  }
  for(const s of [-1,1]){
    g.solid(crush,s*.63,.494,.07,.054,.012,.87,0x292624,0,0x706256);
    g.solid(crush,s*.72,.31,.07,.048,.16,.036,0x231f1c);
    g.solid(crush,s*.37,.22,.016,.47,.18,.068,0x242021,0,0x3a3230);
    g.solid(crush,s*.37,.396,.016,.268,.055,.079,0x191818);
    // Crimped boot lid and the dull red remains of each tail cluster.
    const fold=(x,y,z)=>[x,y+.085*Math.abs(x)-.18*(z-.56),z];
    g.solid(fold,s*.37,.261,.727,.74,.036,.383,0x312a26,0,0x50453d);
    g.solid(P,s*.59,.215,.933,.353,.062,.052,0x602b21,0,0x7c4934);
    for(let j=0;j<4;j++){
      const z=-.847+j*.089;
      g.solid(P,s*.23,.364,z+.034,.226,.013,.05,0x3c3530,0,0x524b43);
      const u=s*(.066+j*.138);
      g.face(j%2?0x3f5256:0x617477,[
        crush(u,.46,-.321),crush(u+s*.128,.46,-.321),crush(u+s*.099,.363+.019*j,-.321)
      ]);
    }
    for(const end of [-1,1]){
      // One axle has folded outwards. Flatten the tread at the contact
      // patch and leave the exposed bead and five scorched spokes.
      const lean=end===s?.49:.08;
      const point=(u,r,i)=>{
        const a=i*Math.PI/5,h=.133+r*.171*Math.sin(a);
        return [s*(u+lean*(.17-h)),Math.max(.006,h),end*.64+r*.121*Math.cos(a)];
      };
      for(let i=0;i<10;i++){
        const strip=(c,u,r,v,t)=>g.face(c,[point(u,r,i),point(u,r,i+1),point(v,t,i+1),point(v,t,i)]);
        strip(0x181716,.855,1,1.056,1);
        strip(0x252220,1.056,1,1.092,.81);
        strip(0x151515,1.092,.81,1.093,.585);
        strip(0x645a4c,1.093,.585,1.11,.492);
        g.face(i%2?0x443e39:0x211f1d,[point(1.11,.492,i),point(1.11,.492,i+1),point(1.124,0,0)]);
      }
    }
  }
  const geometry=g.geometry();
  geometry.userData.closeStart=closeStart;
  geometry.setDrawRange(0,far);
  return geometry;
}
