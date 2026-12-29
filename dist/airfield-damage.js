import * as T from './three.module.js';
import {disabledFixtures,fixtures} from './field.js';
import {airport} from './airfields.js';
import {onStrike} from './worldDamage.js';

// Bounds are in the same local frame as the airfield meshes and flight
// contacts. The control tower has separate base and shaft boxes.
function bounds([x,z,w,d,h]) {
  return new T.Box3(
    new T.Vector3(airport.x+x-w/2,airport.y,z-d/2),
    new T.Vector3(airport.x+x+w/2,airport.y+h,z+d/2)
  );
}
export function airfieldDamage() {
  const targets=[],hits=[],ray=new T.Ray(),point=new T.Vector3(),extent=new T.Box3();
  function add(x,z,kind,extra) {
    const shapes=fixtures.filter(f=>f[0]===x&&f[1]===z);
    if(!shapes.length) shapes.push([x,z,...extra]);
    const boxes=shapes.map(bounds);
    for(const box of boxes) extent.union(box);
    const target={kind,boxes,shapes,parts:[],lights:[],broken:false,phase:0};
    targets.push(target);
    return target;
  }
  function apply(t,phase) {
    if(t.phase===phase)return;
    t.phase=phase;
    const down=phase>0;
    if(down!==t.broken) {
      t.broken=down;
      for(const shape of t.shapes) {
        if(down)disabledFixtures.add(shape);
        else disabledFixtures.delete(shape);
      }
      for(const [attr,i,power] of t.lights) {
        attr.setX(i,down?0:power);
        attr.needsUpdate=true;
      }
    }
    for(const part of t.parts) collapse(part,phase,t);
  }
  function update(time) {
    for(const t of hits) {
      const age=time-t.when;
      apply(t,age<0?0:Math.min(1,.03+age/t.duration));
    }
  }
  function reset() {
    for(const t of hits)apply(t,0);
    hits.length=0;
  }
  const remove=onStrike({
    trace(a,b) {
      ray.origin.copy(a);
      const length=ray.direction.subVectors(b,a).length();
      if(!length)return null;
      ray.direction.multiplyScalar(1/length);
      if(!extent.containsPoint(a)&&(!ray.intersectBox(extent,point)||point.distanceToSquared(a)>length**2))return null;
      let best=length**2,hit=null;
      for(const t of targets)if(!t.broken)for(const box of t.boxes) {
        if(box.containsPoint(a))point.copy(a);
        else if(!ray.intersectBox(box,point))continue;
        const d=point.distanceToSquared(a);
        if(d<=best) {
          best=d;
          hit=point.clone();
          hit.kind=t.kind;
        }
      }
      return hit;
    },
    strike(p,radius,time,store,report) {
      if(extent.distanceToPoint(p)>radius)return 0;
      let count=0;
      for(const t of targets) {
        if(t.broken||!t.boxes.some(box=>box.distanceToPoint(p)<=radius))continue;
        t.when=time;
        // Store the contact in station coordinates, independent of the
        // caller's mutable impact point and subsequent replay seeks.
        t.x=p.x-airport.x;
        t.y=p.y-airport.y;
        t.z=p.z;
        t.duration=Math.min(1.8,.48+.048*t.shapes[0][4]);
        if(!hits.includes(t)){
          hits.push(t);
          report?.(t.kind);
        }
        apply(t,.03);
        count++;
      }
      return count;
    },
    reset
  });
  return {add,update,dispose(){reset();remove()}};
}

// Retain only contiguous instance ranges for intact scenery. Save the exact
// original buffers on the first hit so seeking backwards restores all LODs.
export function bindParts(mesh,items) {
  // Spatial batches can reorder the small parts. Keep their original
  // indices as the seeds for debris motion and the matching swept solids.
  const seeds=items[0]?.[4]===undefined?null:Uint32Array.from(items,item=>item[4]);
  for(let start=0;start<items.length;) {
    const target=items[start][3];
    let end=start+1;
    while(end<items.length&&items[end][3]===target)end++;
    target?.parts.push({mesh,start,end,seeds});
    start=end;
  }
}
function collapse(part,phase,impact) {
  const {mesh,start,end}=part,pose=mesh.instanceMatrix,tint=mesh.instanceColor;
  const finish=tint&&mesh.geometry.attributes.finish;
  part.initial??=pose.array.slice(start*16,end*16);
  if(tint) {
    part.colors??=tint.array.slice(start*3,end*3);
    part.types??=finish.array.slice(start,end);
  }
  pose.needsUpdate=true;
  if(tint)tint.needsUpdate=finish.needsUpdate=true;
  if(!phase) {
    pose.array.set(part.initial,start*16);
    if(tint) {
      tint.array.set(part.colors,start*3);
      finish.array.set(part.types,start);
    }
    return;
  }
  const m=pose.array,s=part.initial;
  const box=mesh.geometry.type==='BoxGeometry',sphere=mesh.geometry.type==='SphereGeometry';
  for(let i=start;i<end;i++) {
    const j=i-start,o=16*i,q=16*j,height=s[q+13];
    const dx=s[q+12]-impact.x,dz=s[q+14]-impact.z,dy=height-impact.y;
    const distance=Math.sqrt(dx*dx+dy*dy+dz*dz);
    const seed=part.seeds?.[i]??i;
    const wave=Math.sin(17*seed+3),skew=Math.cos(23*seed+1);
    // Propagate the failure across the footprint. Leave the apron and
    // floor markings in place even as their finish blackens.
    const delay=Math.min(.32,.004*distance);
    const u=Math.max(0,(phase-delay)/(1-delay));
    const r=box ? .5 : 1,h=sphere?1:.5;
    const span=r*(Math.abs(s[q+1])+Math.abs(s[q+9]))+h*Math.abs(s[q+5]);
    if(!u||height+span<.27){
      for(let k=0;k<16;k++)m[o+k]=s[q+k];
    }else{
      const width=r*(Math.abs(s[q])+Math.abs(s[q+8]))+h*Math.abs(s[q+4]);
      const depth=r*(Math.abs(s[q+2])+Math.abs(s[q+10]))+h*Math.abs(s[q+6]);
      const loose=Math.max(width,depth,span)<1.2;
      const inv=1/Math.sqrt(1+dx*dx+dz*dz);
      const pushX=.76*dx*inv+.24*wave,pushZ=.76*dz*inv+.24*skew;
      const fall=Math.min(1,u/.82),settle=Math.max(0,(u-.82)/.18);
      const drop=fall*fall,slide=fall*(2-fall);
      // Loose fittings tumble intact. Large members buckle downwind
      // and sheet edges pitch into the wreck. Limit lateral travel to
      // the four metres plus 10% height reserved by fieldParts.
      const crush=loose?1:1-drop*(.86+.07*wave);
      const shear=loose?0:.19*drop;
      const turn=loose?slide*(2.7+wave)*Math.sign(pushX):0;
      const c=Math.cos(turn),sn=Math.sin(turn);
      const pitch=loose?0:drop*Math.min(.12,.85/(1+width+depth));
      for(let k=0;k<12;k+=4){
        const x=s[q+k],y=s[q+k+1],z=s[q+k+2];
        m[o+k]=c*x-sn*y+shear*pushX*y;
        m[o+k+1]=sn*x+c*y*crush+pitch*(wave*x+skew*z);
        m[o+k+2]=z+shear*pushZ*y;
      }
      const scatter=slide*(loose?Math.min(2,.52*height):Math.min(4,.34*height));
      m[o+12]=s[q+12]+scatter*pushX;
      m[o+14]=s[q+14]+scatter*pushZ;
      // Project the deformed shape onto the ground normal. This keeps
      // overturned fittings grounded and gives the debris one short rebound.
      const a=m[o+1],b=m[o+5],d=m[o+9];
      const support=box ? .5*(Math.abs(a)+Math.abs(b)+Math.abs(d)):
        sphere?Math.sqrt(a*a+b*b+d*d):Math.sqrt(a*a+d*d)+.5*Math.abs(b);
      const lift=4*fall*(1-fall)*Math.min(loose?2.3:.46,height*.3);
      const bounce=4*settle*(1-settle)*Math.min(loose ? .32 : .08,height*.09);
      m[o+13]=Math.max(support,height*(1-drop)+support*drop)+lift+bounce;
    }
    if(tint) {
      const burn=Math.min(1,u*5)*(.73+.21/(1+.04*distance)+.05*wave);
      for(let k=0;k<3;k++)tint.array[3*i+k]=part.colors[3*j+k]*(1-burn)+burn*(.013+.006*skew);
      finish.array[i]=u?0:part.types[j];
    }
  }
}
