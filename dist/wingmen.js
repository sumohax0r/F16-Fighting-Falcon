import * as T from './three.module.js';
import {parkingReference,simplify} from './parking.js';
import {formationJet,retract} from './formation-jet.js';

// Nine other pilots plus 25 interceptors. Reuse the same batches
// across matches, even if the entire formation shares a detail level.
const capacity=9+25,passLimit=4;
function batch(scene,name,geometry,material,slots=capacity){
  const mesh=new T.InstancedMesh(geometry,material,slots);
  mesh.name=name;mesh.count=0;mesh.visible=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Updating an old aggregate bounding sphere can hide an entire flight
  // after a respawn. Keep the same instances visible to the sensor camera.
  mesh.frustumCulled=false;
  scene.add(mesh);
  return mesh;
}

function airframe(jet){
  const model=(parkingReference(jet)??jet.group).clone(true);
  model.position.set(0,0,0);model.quaternion.identity();model.visible=true;

  // Multiplayer uses the dogfight preset without the two drop tanks.
  model.traverse(o=>{
    if(o.name==='afterburner'||o.isSprite||o.name.endsWith('drop tank'))o.visible=false;
  });
  return model;
}

function build(scene,jet){
  const model=airframe(jet);
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.22,side:T.DoubleSide});
  const gear=batch(scene,'Remote aircraft · gear down',simplify(model,.18),paint);
  retract(model);
  const close=batch(scene,'Remote aircraft',simplify(model,.145),paint);
  const far=batch(scene,'Distant aircraft',simplify(model,.53),paint);
  // A tapered luminous core behind the nozzle, fading toward the tail.
  const flame=new T.CylinderGeometry(.04,.435,1,10,2);
  const colors=[];
  for(let i=0;i<flame.attributes.position.count;i++){
    const u=flame.attributes.position.getY(i)+.5;
    colors.push(1,.68-.49*u,.41-.31*u,.85*(1-u)**2);
  }
  flame.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  flame.rotateX(Math.PI/2).translate(0,0,.5);
  const heat=batch(scene,'Remote afterburners',flame,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  const all=[close,far,gear,heat],fine=[],passes=[];
  // Only the nearest aircraft gets the painted airframe and cockpit.
  // Other members of a tight formation keep the single-draw silhouette.
  function interceptor(down){
    const i=Number(down);
    if(!fine[i]){
      const title=down?'Interceptor · gear down':'Interceptor';
      fine[i]=formationJet(jet).map(({name,geometry,material,renderOrder})=>{
        const mesh=batch(scene,name==='hardware'?title:title+' · '+name,geometry[i],material,1);
        mesh.renderOrder=renderOrder??0;
        all.push(mesh);
        return mesh;
      });
    }
    return fine[i];
  }
  function passing(down){
    const i=Number(down);
    if(!passes[i]){
      const copy=airframe(jet);
      if(!down)retract(copy);
      passes[i]=batch(scene,down?'Formation · gear down':'Formation',simplify(copy,.05),paint,passLimit);
      all.push(passes[i]);
    }
    return passes[i];
  }
  return {close,far,gear,heat,all,interceptor,passing};
}

// Split the existing distant shell once at the wing roots and aft bulkhead.
// Every face belongs to exactly one fragment, including the tip stores.
function breakup(scene,fleet){
  const g=fleet.far.geometry,p=g.attributes.position,indices=g.index.array;
  const pieces=[[],[],[],[]],ash=g.attributes.color.clone();
  for(let i=0;i<p.count;i++){
    const edge=Math.min(Math.abs(Math.abs(p.getX(i))-1.35),Math.abs(p.getZ(i)-3.3));
    const hot=Math.max(0,1-edge*3);
    ash.setXYZ(i,.16*ash.getX(i)+hot*.65,.14*ash.getY(i)+hot*.14,.13*ash.getZ(i)+hot*.02);
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
    pieces[z>3.3?3:x< -1.35?1:x>1.35?2:0].push(a,b,c);
  }
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide});
  const parts=pieces.map((faces,i)=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',p);geo.setAttribute('normal',g.attributes.normal);
    geo.setAttribute('color',ash);geo.setIndex(faces);
    const box=new T.Box3(),point=new T.Vector3();
    for(const index of faces)box.expandByPoint(point.fromBufferAttribute(p,index));
    const mesh=batch(scene,'Interceptor debris '+i,geo,metal);
    fleet.all.push(mesh);
    return {mesh,center:box.getCenter(new T.Vector3())};
  });
  const impact=new T.Vector3(),origin=new T.Vector3(),attitude=new T.Quaternion(),offset=new T.Vector3();
  const tumble=new T.Euler(),spin=new T.Quaternion(),matrix=new T.Matrix4(),size=new T.Vector3();
  return (actor,event,t)=>{
    attitude.fromArray(actor.rot).normalize();
    const travel=event.type==='crash'?0:(actor.speed||0)*(1-Math.exp(-4*t))/4;
    origin.set(0,0,-travel).applyQuaternion(attitude).add(impact.fromArray(event.pos));
    const fade=Math.min(1,(1.6-t)*3),sign=event.id%2?1:-1;
    for(let i=0;i<parts.length;i++){
      const {mesh,center}=parts[i],side=i===1?-1:i===2?1:0;
      offset.set(side*13*t,(i===3?10:4+side*sign*3)*t,(i===3?14:side?5:-3)*t)
        .add(center).applyQuaternion(attitude).add(origin);
      offset.y-=4.905*t*t;
      tumble.set((i===3?5:1.5)*t,sign*(i+1)*t,side?side*7*t:sign*2*t);
      spin.setFromEuler(tumble).premultiply(attitude);
      matrix.compose(offset,spin,size.setScalar(fade));
      offset.copy(center).multiplyScalar(-fade).applyQuaternion(spin);
      matrix.elements[12]+=offset.x;matrix.elements[13]+=offset.y;matrix.elements[14]+=offset.z;
      mesh.setMatrixAt(mesh.count++,matrix);
    }
  };
}

export function createTrafficLayer(scene,jet){
  const pos=new T.Vector3(),rot=new T.Quaternion(),scale=new T.Vector3(),matrix=new T.Matrix4();
  const blue=new T.Color(.82,.92,1),red=new T.Color(1,.85,.78);
  const visible=new Array(capacity),ranges=new Float64Array(capacity);
  const nearest=new Int8Array(passLimit);
  function pose(mesh,color){
    mesh.setColorAt(mesh.count,color);
    mesh.setMatrixAt(mesh.count++,matrix);
  }
  let fleet,frustum,bounds,sight;
  return (f,m,dt,camera)=>{
    if(fleet)for(const mesh of fleet.all){mesh.count=0;mesh.visible=false}
    const actors=m?.networkFrame?.actors;
    if(!actors?.length||m.playerId==null)return;
    let count=0,prepared=false,spread=0;
    nearest.fill(-1);
    // sample() already interpolates the shortest rotation and snaps across
    // life changes. No additional smoothing or per-pilot history is needed.
    for(const actor of actors){
      if(actor.id===m.playerId)continue;
      if(!actor.alive){
        if(actor.npc&&m.networkFrame.events){
          const event=m.networkFrame.events.findLast(e=>e.to===actor.id&&(e.type==='kill'||e.type==='crash'));
          const age=event&&m.networkFrame.time-event.time;
          if(event&&age>=0&&age<1.6&&pos.fromArray(event.pos).distanceToSquared(camera.position)<1200**2){
            fleet??=build(scene,jet);
            fleet.scatter??=breakup(scene,fleet);
            fleet.scatter(actor,event,age);
          }
        }
        continue;
      }
      pos.fromArray(actor.pos);
      const distance=pos.distanceToSquared(camera.position);
      if(distance>20000**2)continue;
      if(!prepared){
        // Include the full airframe and extended exhaust at the view edges.
        bounds??=new T.Sphere(pos,12);
        frustum??=new T.Frustum();
        frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        if(m.sensor){
          sight??=new T.Vector3();
          sight.subVectors(m.sensor,f.pos);
          // Allow the full zoomed-out diagonal of the 54 m air scope.
          spread=110/Math.max(1,sight.length());
          sight.normalize();
        }
        prepared=true;
      }
      if(!frustum.intersectsSphere(bounds)){
        // The targeting camera can look away from the main view. Keep
        // anything in its cone, including wingmen crossing the sightline.
        if(!m.sensor)continue;
        const along=scale.subVectors(pos,f.pos).dot(sight);
        if(along<0||scale.addScaledVector(sight,-along).lengthSq()>(15+spread*along)**2)continue;
      }
      if(count>=capacity)break;
      visible[count]=actor;
      ranges[count]=distance;
      // Select after both view tests. Network order must not steal detail
      // from a close pass, even with all 34 other aircraft in view.
      if(distance<(actor.npc?125:64)**2){
        let j=nearest.length;
        while(j>0&&(nearest[j-1]<0||distance<ranges[nearest[j-1]])){
          if(j<nearest.length)nearest[j]=nearest[j-1];
          j--;
        }
        if(j<nearest.length)nearest[j]=count;
      }
      count++;
    }
    for(let i=0;i<count;i++){
      const actor=visible[i],distance=ranges[i],down=actor.gear>.5;
      visible[i]=null;
      fleet??=build(scene,jet);
      rot.fromArray(actor.rot).normalize();
      matrix.compose(pos.fromArray(actor.pos),rot,scale.setScalar(1));
      const color=actor.team==='red'?red:blue;
      if(i===nearest[0]&&distance<96**2){
        for(const mesh of fleet.interceptor(down))pose(mesh,color);
      }else{
        const mesh=nearest.includes(i)?fleet.passing(down):distance>620**2?fleet.far:down?fleet.gear:fleet.close;
        pose(mesh,color);
      }
      if(actor.burner>.04&&distance<2600**2){
        const b=actor.burner;
        pos.set(0,-.055,6.365).applyMatrix4(matrix);
        matrix.compose(pos,rot,scale.set(.58+.42*b,.58+.42*b,b*(3.8+.24*Math.sin((f.time??0)*25))));
        fleet.heat.setMatrixAt(fleet.heat.count++,matrix);
      }
    }
    if(fleet)for(const mesh of fleet.all)if(mesh.count){
      mesh.visible=true;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  };
}
