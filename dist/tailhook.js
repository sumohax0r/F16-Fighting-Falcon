import * as T from './three.module.js';
import {carrier} from './airfields.js';

// Aircraft local coordinates, nose along -Z. Build at full travel so
// the cable saddle matches the trailing contact point in Flight.catchWire.
const pivot=[0,-.955,3.4],stowed=-.413;
const pin=new T.Vector3(...pivot),up=new T.Vector3(0,1,0);
const clamp=x=>Math.min(1,Math.max(0,x));
export function tailhook(group,{part,rod,turn,loft,inspection,steel}){
  // Fixed keel fairing, fork cheeks and bearing caps batch into the hull.
  loft(steel,0x68737e,[
    [2.98,.02,-.839,.028],[3.16,.106,-.881,.08,.057,.65],
    [3.32,.145,-.895,.083,.07,.64],[3.435,.143,-.872,.072,.022],
    [3.557,.049,-.837,.052,.01]
  ],{n:16,k:2});
  for(const s of [-1,1]){
    const axle=x=>[s*x,pin.y,pin.z];
    rod(steel,0x55616c,axle(.076),axle(.134),.093,.086,16,true);
    turn(steel,0x222934,axle(.134),axle(.146),[[0,.069],[1,.065],[1,.042],[0,.04]],16);
    rod(steel,0xc3c5c1,axle(.134),axle(.155),.041,.035,8,true);
  }
  const arm=part('Arresting hook',pivot,()=>{
    rod(steel,0x282e34,[-.077,pin.y,pin.z],[.077,pin.y,pin.z],.076,.076,18,true);
    const axis=t=>[0,pin.y-.759*t,pin.z+2.018*t];
    turn(steel,0x889096,pivot,axis(.19),[[0,.075],[.42,.077],[.51,.066],[.9,.06],[1,.051]],14);
    // Contrasting wear bands remain readable in the chase camera.
    for(let i=0;i<9;i++){
      const t=i/12+.18;
      rod(steel,i%2?0x252a2e:0xd8d5c8,axis(t),axis(t+1/12),.055-.016*t,.055-.016*(t+1/12),14);
    }
    turn(steel,0x62696b,axis(.889),axis(1),[[0,.043],[.15,.056],[.67,.059],[1,.069]],16);
    inspection(()=>{
      for(const t of [.09,.152,.18,.91,.939])
        rod(steel,0xb7b6ac,axis(t),axis(t+.01),t<.2?.07:.06,t<.2?.069:.06,16,true);
    });
    // Two sweeps leave an open throat in the forging. The burnished
    // forward lip skims the deck underneath the transverse wire.
    loft(steel,0x46494a,[
      [5.268,.039,-1.66,.038],[5.384,.071,-1.709,.065,.057,.67],
      [5.429,.08,-1.737,.068,.044,.66],[5.456,.084,-1.78,.089,.095,.7],
      [5.501,.073,-1.8,.083,.081,.76],[5.537,.029,-1.812,.033]
    ],{n:16,k:2});
    loft(steel,0xa3a09a,[
      [5.223,.027,-1.894,.008],[5.275,.061,-1.888,.018,.018,.66],
      [5.383,.08,-1.88,.019,.028,.61],[5.433,.082,-1.865,.02,.038,.64],
      [5.484,.074,-1.846,.049,.041,.69],[5.525,.029,-1.829,.02]
    ],{n:16,k:2});
    for(const s of [-1,1])
      rod(steel,0xb7b5ad,[s*.065,-1.734,5.42],[s*.089,-1.734,5.42],.026,.023,10,true);
  });

  let wire;
  const vertical=new T.Vector3(),inverse=new T.Quaternion();
  return (travel,caught)=>{
    // Keep the shoe in the saddle even if a replay samples the wire
    // before the interpolated arm has reached its full extension.
    const engaged=caught!=null&&carrier.wires.includes(caught);
    const t=engaged?1:clamp(travel);
    arm.visible=t>0;
    let angle=stowed*(1-t*t*(3-2*t));
    // Limit rotation against the deck while the nose is up or the oleos
    // compress. Only the hook pivots, the fuselage and gear stay untouched.
    const height=group.position.y-carrier.y;
    if(arm.visible&&height<4&&Math.abs(group.position.z-carrier.z)<carrier.halfLength+9){
      vertical.copy(up).applyQuaternion(inverse.copy(group.quaternion).invert());
      const headroom=height+vertical.dot(pin)-.012-.09*Math.abs(vertical.x);
      // The forward toe becomes the lowest point under compression.
      const r=Math.hypot(.954,1.82)*Math.hypot(vertical.y,vertical.z);
      const limit=Math.asin(clamp(headroom/Math.max(.001,r)))+
        Math.atan2(vertical.z,vertical.y)-Math.atan2(.954,1.82);
      angle=Math.max(stowed,Math.min(angle,limit));
    }
    arm.rotation.x=angle;
    if(engaged){
      wire??=arrestingCable(group,steel);
      wire.draw(arm,caught);
    }else if(wire)wire.mesh.visible=false;
  };
}

// Sweep one continuous rope through the saddle. Short quadratic bends
// carry the load around both cheeks without exposing a cut cylinder end.
function arrestingCable(group,steel){
  const sides=10,bend=4,half=bend+2,rings=2*half;
  const tube=new T.BufferGeometry(),indices=[],tint=[];
  const attribute=()=>new T.BufferAttribute(new Float32Array(rings*sides*3),3)
    .setUsage(T.DynamicDrawUsage);
  const pos=attribute(),normal=attribute();
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
    const l=.37+.074*Math.cos(j*Math.PI-.3*i);
    tint.push(l,l+.025,l+.01);
    if(i===rings-1)continue;
    const p=i*sides+j,q=i*sides+(j+1)%sides;
    indices.push(p,q,p+sides,p+sides,q,q+sides);
  }
  tube.setAttribute('position',pos);tube.setAttribute('normal',normal);
  tube.setAttribute('color',new T.Float32BufferAttribute(tint,3));tube.setIndex(indices);
  const mesh=new T.Mesh(tube,steel);
  mesh.name='Tensioned arresting cable';
  mesh.frustumCulled=false;
  group.add(mesh);
  const path=Array.from({length:rings},()=>new T.Vector3());
  const inverse=new T.Quaternion(),tip=new T.Vector3(),elbow=new T.Vector3();
  const axis=new T.Vector3(),right=new T.Vector3(),above=new T.Vector3(),n=new T.Vector3();
  const unit=Array.from({length:sides},(_,i)=>[Math.cos(i*2*Math.PI/sides),Math.sin(i*2*Math.PI/sides)]);
  function draw(arm,z){
    inverse.copy(group.quaternion).invert();
    tip.set(0,-1.815,5.4).sub(pin).applyQuaternion(arm.quaternion).add(pin);
    for(const s of [-1,1]){
      const i=s<0?0:rings-1,step=-s;
      const anchor=path[i].set(carrier.x+s*carrier.wireHalfWidth,carrier.y+.09,carrier.z+z)
        .sub(group.position).applyQuaternion(inverse);
      const inside=path[i+step*(bend+1)].copy(tip);
      inside.x=.054*s;
      elbow.copy(tip).x=.134*s;
      const outside=path[i+step].subVectors(anchor,elbow).normalize().multiplyScalar(.08).add(elbow);
      for(let j=1;j<bend;j++){
        const t=j/bend;
        path[i+step*(j+1)].copy(outside).multiplyScalar((1-t)**2)
          .addScaledVector(elbow,2*t*(1-t)).addScaledVector(inside,t*t);
      }
    }
    for(let i=0;i<rings;i++){
      const p=path[i];
      axis.subVectors(path[i+1]||p,path[i-1]||p).normalize();
      right.crossVectors(up,axis).normalize();
      above.crossVectors(axis,right);
      for(let j=0;j<sides;j++){
        const k=i*sides+j,[x,y]=unit[j];
        n.copy(right).multiplyScalar(x).addScaledVector(above,y);
        normal.setXYZ(k,n.x,n.y,n.z);
        pos.setXYZ(k,p.x+.036*n.x,p.y+.036*n.y,p.z+.036*n.z);
      }
    }
    mesh.visible=true;
    normal.needsUpdate=pos.needsUpdate=true;
  }
  return {draw,mesh};
}
