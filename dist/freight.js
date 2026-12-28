// A harbour shunter works the siding under the container gantries. The
// track sits on the actual quay slab, above the submerged survey here.
import * as T from './three.module.js';
import {registerSolids,boxHit} from './solids.js';
let detachTrack;
const sides=[-1,1],x=1003,grade=3.82,spacing=13.8;
const P=(...p)=>p;

function track(batch){
  const trackBoxes=[];
  function member(u,h,z,w,height,d,...paint){
    g.solid(rail,u,h,z,w,height,d,...paint);
    trackBoxes.push([x+u-w/2,grade+h,z-d/2,x+u+w/2,grade+h+height,z+d/2]);
  }
  const g=batch(),rail=(u,h,z)=>[x+u,grade+h,z];
  member(0,-.68,1260,3.62,.45,351,0x554f49);
  const start=g.vertexCount;
  for(let z=1085;z<1435;z+=1.05){
    member(0,-.25,z,2.54,.11,.23,0x463e36);
    // Flush bearing plates are painted onto the sleepers, so they don't
    // add hundreds of extra collision tests along the quay.
    for(const s of sides){
      const u=s*.74;
      g.face(0x292929,[rail(u-.2,-.135,z-.1),rail(u+.2,-.135,z-.1),
        rail(u+.2,-.135,z+.1),rail(u-.2,-.135,z+.1)]);
    }
  }
  const end=g.vertexCount;
  for(const side of sides){
    const u=side*.74;
    member(u,-.14,1260,.17,.03,351,0x57392b);
    member(u,-.11,1260,.042,.07,351,0x744b36);
    member(u,-.04,1260,.088,.04,351,0x654433,0,0xadaca0);
    const z=1260+side*174;
    member(0,-.13,z,2.81,.86,.74,0x423e3b);
    member(0,.73,z,3.08,.25,.93,0xd79639);
    for(const k of sides){
      member(k*.91,.48,z-side*.48,.25,.24,.28,0x64625b);
      member(k*.91,.39,z-side*.64,.45,.41,.12,0x262424);
    }
    for(let j=-3;j<=3;j++){
      const a=j*.41,b=z-side*.47;
      g.face(0x302d28,[rail(a-.17,.73,b),rail(a+.02,.73,b),
        rail(a+.17,.98,b),rail(a-.02,.98,b)]);
    }
  }
  detachTrack?.();
  detachTrack=registerSolids('railway',(a,b,r)=>{
    if(boxHit(a,b,r,x-2,grade-1,1084,x+2,grade+1,1436)===Infinity)return Infinity;
    let first=Infinity;
    for(const box of trackBoxes)first=Math.min(first,boxHit(a,b,r,...box));
    return first;
  });
  const geometry=g.geometry(),{color,position}=geometry.attributes;
  const clean=color.array.slice(start*3,end*3);
  let previous=0,stoppedAt;
  // Char the sleepers beneath each wreck. Rebuild from the clean timber
  // only on hit or replay transitions, including a rewind to a new strike.
  function scorch(mask,z,count){
    if(mask===previous&&(!mask||stoppedAt===z))return;
    previous=mask;stoppedAt=z;
    color.array.set(clean,start*3);
    if(mask)for(let i=start;i<end;i++){
      const offset=position.getZ(i)-z,car=Math.round(offset/spacing);
      if(car<0||car>=count||!(mask&(1<<car)))continue;
      const distance=Math.abs(offset-car*spacing);
      const shade=Math.min(1,.12+.025*distance*distance);
      color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
    }
    color.needsUpdate=true;
  }
  return {geometry,scorch};
}
function chassis(batch,engine,close){
  const g=batch(),iron=0x302f30,grey=0x5a5c5f,orange=0xe18838,cream=0xe0dbbf;
  g.solid(P,0,.64,0,2.86,.48,13.16,iron,0,grey);
  g.solid(P,0,.38,0,2.41,.43,6,0x272728);
  for(const s of sides){
    g.solid(P,0,.24,s*4.47,2.58,.53,2.73,grey);
    g.solid(P,0,.64,s*6.61,.54,.24,.61,iron);
    for(const k of sides)for(const axle of [-1,1]){
      const z=s*4.47+axle*.83;
      if(close){
        // Wheel tread and recessed outer disc sit under the side frame.
        const rim=i=>[.33+.33*Math.cos(i*Math.PI/4),z+.33*Math.sin(i*Math.PI/4)];
        for(let i=0;i<8;i++){
          const a=rim(i),b=rim(i+1);
          g.face(0x646365,[[k*.65,...a],[k*.86,...a],[k*.86,...b],[k*.65,...b]]);
          g.face(iron,[[k*.86,...a],[k*.86,...b],[k*.86,.33,z]]);
        }
        g.solid(P,k*1.37,.36,z,.12,.2,.21,0x99958b);
        for(const edge of sides)g.solid(P,k*1.31,.27,z+.24*edge,.12,.37,.064,0x403f3d);
      }else g.solid(P,k*.78,0,z,.31,.65,.65,iron);
      g.solid(P,k*1.26,.32,z,.19,.31,.39,iron);
    }
    if(close)for(const k of sides){
      for(let i=0;i<3;i++)g.solid(P,k*1.31,.31+i*.09,s*4.47,.14,.055,.92-i*.16,iron);
      g.solid(P,k*1.36,.26,s*4.47,.09,.36,.15,grey);
      for(const edge of sides)g.solid(P,k*1.33,.75,s*4.47+edge*1.26,.21,.27,.15,0x666461);
      g.solid(P,k*.9,.69,s*6.61,.33,.28,.36,grey);
      g.solid(P,k*.9,.63,s*6.82,.49,.41,.08,iron);
    }
  }
  if(engine){
    g.solid(P,0,1.12,0,2.66,1.59,12.63,orange,0,grey);
    g.solid(P,0,2.71,-3.84,2.79,1.31,3.17,0x26353f);
    g.solid(P,0,4.02,-3.84,2.93,.18,3.32,cream);
    g.solid(P,0,2.71,1.25,.73,.94,1.22,iron);
    if(close){
      g.solid(P,0,3.61,1.25,.82,.08,1.31,grey);
      g.solid(P,0,3.69,1.25,.62,.012,1.09,0x131417);
      g.solid(P,0,2.71,4.18,2.12,.06,3.25,iron);
      for(let i=0;i<10;i++)g.solid(P,0,2.77,2.77+i*.31,2,.07,.12,grey);
      for(const s of sides){
        g.solid(P,s*.56,2.71,-.94,.98,.055,1.78,0x777879);
        g.solid(P,s*.94,2.765,-.94,.08,.035,.48,iron);
        g.solid(P,s*1.31,2.7,-3.84,.24,.22,3.18,orange);
        g.solid(P,s*1.31,3.87,-3.84,.24,.15,3.18,orange);
        g.solid(P,0,2.72,-3.84+s*1.59,.14,1.3,.12,orange);
        g.solid(P,s*1.39,1.19,-3.13,.07,1.42,.08,cream);
        for(const h of [1.21,2.52])g.solid(P,s*1.36,h,-3.13,.12,.075,.08,cream);
        g.solid(P,s*1.37,1.33,-4.46,.09,1.25,1,0xa85324);
        g.solid(P,s*1.42,2.2,-4.16,.06,.09,.22,cream);
        for(const k of sides)g.solid(P,s*1.37,.33,-4.46+k*.44,.12,.72,.08,iron);
        for(let i=0;i<3;i++)g.solid(P,s*1.39,.36+i*.25,-4.46,.12,.09,.89,grey);
      }
    }
    for(const s of sides){
      g.solid(P,0,1.72,s*6.34,2.65,.37,.12,cream);
      g.solid(P,s*1.34,1.13,0,.13,.19,12.59,cream);
      g.solid(P,s*1.15,2.09,-6.34,.31,.24,.13,cream,10);
      for(let j=0;j<8;j++)g.solid(P,s*1.33,1.62,2+j*.44,.07,.79,.26,grey);
      for(const z of [-5.33,-3.91,-2.37])g.solid(P,s*1.4,2.68,z,.11,1.4,.14,orange);
    }
  }else{
    g.solid(P,0,1.12,0,2.46,2.61,12.18,0xffffff,7,0xffffff,0,7);
    if(close){
      // Pressed roof, paired locking bars, hinge straps and cast corners.
      for(let i=-10;i<=10;i++)g.solid(P,0,3.73,i*.55,2.11,.048,.14,0xc8c5ba,7,0xf4f0e7,0,7);
      for(const s of sides){
        g.solid(P,0,1.16,s*6.1,.051,2.52,.06,iron);
        for(const k of sides){
          g.solid(P,k*1.18,1.14,s*6,.16,2.56,.19,0xc6c4bd,7);
          g.solid(P,k*.26,1.23,s*6.1,.074,2.42,.074,grey);
          for(const y of [1.24,2.45,3.54]){
            g.solid(P,k*1.06,y,s*6.11,.32,.105,.08,grey);
          }
          for(const y of [1.13,3.53])g.solid(P,k*1.16,y,s*6.01,.21,.19,.23,grey);
          for(const bar of [.26,.74]){
            g.solid(P,k*(bar+.09),1.92,s*6.15,.32,.085,.06,iron);
            for(const y of [1.16,3.59])g.solid(P,k*bar,y,s*6.12,.16,.12,.1,grey);
          }
        }
      }
    }
    for(const s of sides){
      for(let j=-10;j<=10;j++)g.solid(P,s*1.23,1.22,j*.55,.07,2.41,.094,0xb4afa1,7);
      g.solid(P,s*1.14,3.73,0,.08,.053,12.14,0xc8c5ba,7,0xc8c5ba,0,7);
      for(const k of sides)g.solid(P,k*.74,1.23,s*6.1,.086,2.42,.074,grey);
    }
  }
  return g.geometry();
}
export function harborTrain(scene,batch,material,damage){
  const {geometry,scorch}=track(batch);
  const rails=new T.Mesh(geometry,material);rails.name='Harbor siding';scene.add(rails);
  const paint=[0xffffff,0x9f4134,0x306271,0xc2bfac,0x315281,0xc8822e];
  const bodies=paint.map((color,i)=>({
    color:new T.Color(color),target:damage.body('train',2.9,i?3.78:4.2,13.2)
  }));
  const fleet=[true,false].map(engine=>{
    const far=chassis(batch,engine,false),near=chassis(batch,engine,true);
    const mesh=new T.InstancedMesh(far,material,engine?1:bodies.length-1);
    mesh.name=engine?'Harbor locomotive':'Container wagons';mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);return {mesh,near,far};
  });
  return (camera,time)=>{
    // If one wagon derails, the entire consist stops. The rest of the
    // train stays independently targetable, including after replay seeks.
    let clock=time;
    for(const {target} of bodies)clock=Math.min(clock,target.hit);
    const z=1260-(bodies.length-1)*spacing/2+118*Math.sin(clock*.056);
    const p=camera.position;
    rails.visible=(p.x-x)**2+(p.y-grade)**2+(p.z-1260)**2<4300**2;
    const detailed=(p.x-x)**2+(p.y-grade)**2+(p.z-z-(bodies.length-1)*spacing/2)**2<650**2;
    for(const {mesh,near,far} of fleet){
      mesh.count=0;
      mesh.geometry=detailed?near:far;
    }
    let mask=0;
    for(let i=0;i<bodies.length;i++){
      const {target,color}=bodies[i];
      target.ready=time<target.hit;
      if(!target.ready){mask|=1<<i;continue}
      target.matrix.makeTranslation(x,grade,z+i*spacing);
      if(!rails.visible)continue;
      const {mesh}=fleet[i?1:0];
      mesh.setMatrixAt(mesh.count,target.matrix);
      mesh.setColorAt(mesh.count++,color);
    }
    scorch(mask,z,bodies.length);
    for(const {mesh} of fleet){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  };
}
