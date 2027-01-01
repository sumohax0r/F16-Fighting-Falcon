import * as T from './three.module.js';
import {stationAt,upper} from './wing.js';

// Site pairs are port/starboard. The existing skin uses 24 cosine-spaced
// strips between the leading edge and flaperon hinge. Cut on those edges
// so an intact wing needs neither extra geometry nor an additional draw.
const layout=[
  [3,-1,2.82,3.74,10,20],[5,1,2.82,3.74,11,21],
  [6,-1,1.72,2.82,10,14],[5,1,1.72,2.82,10,15],
  [6,-1,1.72,2.82,15,21],[5,1,1.72,2.82,16,22]
];
// A torn tongue seldom unzips an entire inspection bay. The first pair
// open nearer the wing tips, then progressively larger strips peel away.
const limits=[
  [.36,.85,.17,.78,.13], [.09,.67,.275,.966,-.09],
  [.16,.88,.065,.851,-.17], [.225,.937,.168,.971,.097],
  [.04,.92,.065,.935,.058], [.094,.955,.044,.935,-.073]
];
const V=T.Vector3,mix=(a,b,t)=>a+(b-a)*t;
const oxide=0x625c45,edge=0xcdc7b7,bright=0xe0dee0,primer=0xa58e56;
const shell=0x48505a,well=0x171a20,soot=0x262729;
function seed(n){
  return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
}

// Indexed batches with a separate normal on every fold in the sheet.
function sheet(){
  const p=[],rgb=[],uv=[],indices=[],color=new T.Color();
  function face(tint,a,b,c,d){
    color.setHex(tint);
    const i=p.length/3;
    for(const v of [a,b,c,d]){
      p.push(v.x,v.y,v.z);rgb.push(color.r,color.g,color.b);
      uv.push(v.paintU??(v.x+5.35)/10.7,v.paintV??1-(v.z+3.5)/10.7);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function finish(material,center){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.computeVertexNormals();
    if(center)g.translate(-center.x,-center.y,-center.z);
    const mesh=new T.Mesh(g,material);mesh.receiveShadow=true;return mesh;
  }
  return {face,finish};
}

function opening(spec,source,metal,index){
  const [,side,x0,x1,start,end]=spec,random=seed(917+index*14173);
  const depth=x0>2?.050:.085;
  const skin=sheet(),inside=sheet(),loose=sheet(),retained=sheet();
  function section(x,j){
    const row=stationAt(x),front=row[1],back=1.893+(x-1.071)*.167;
    const z=mix(front,back,.5-.5*Math.cos(Math.PI*j/24));
    return new V(x*side,upper(row,(z-front)/(row[2]-front)),z);
  }
  const A=[],B=[];
  for(let j=start;j<=end;j++){A.push(section(x0,j));B.push(section(x1,j))}
  const steps=end-start;
  function point(u,v,lift=0){
    const row=v*steps,j=Math.max(0,Math.min(steps-1,Math.floor(row)));
    const a=A[j].clone().lerp(A[j+1],row-j);
    const b=B[j].clone().lerp(B[j+1],row-j);
    a.lerp(b,u);a.y+=lift;return a;
  }
  const [u0,u1,v0,v1,tilt]=limits[index];
  function tear(u,v,h=0){
    const d=18*u+13*v+1.13*index;
    const x=mix(u0,u1,u)+tilt*(v-.5)+Math.sin(v*Math.PI)*(.047*Math.cos(d)+.021*Math.sin(3.68*d));
    const z=mix(v0,v1,v)-.59*tilt*(u-.5)+Math.sin(u*Math.PI)*(.033*Math.sin(d*1.2)+.028*Math.cos(2.44*d));
    return point(Math.min(.994,Math.max(.006,x)),Math.min(.994,Math.max(.006,z)),h);
  }
  const center=tear(.5,.5);
  // The tops of both span stations must be inside the same aperture.
  // This excludes the underside, end caps, hinge and moving slats.
  const p=source.attributes.position;
  function belongs(i){
    const x=p.getX(i)*side,z=p.getZ(i);
    const row=Math.abs(x-x0)<.0001?A:Math.abs(x-x1)<.0001?B:null;
    return row&&p.getY(i)>.058&&z>=row[0].z-.0001&&z<=row[steps].z+.0001;
  }
  const removed=new Set(),tris=source.index.array;
  for(let i=0;i<tris.length;i+=3){
    if(!belongs(tris[i])||!belongs(tris[i+1])||!belongs(tris[i+2]))continue;
    const xs=[p.getX(tris[i]),p.getX(tris[i+1]),p.getX(tris[i+2])];
    if(Math.max(...xs)-Math.min(...xs)>.1)removed.add(i);
  }
  const face=inside.face;
  // Recessed lower skin and curled, torn upper plate with matching UVs.
  function flap(u,v){
    const q=tear(u,v);
    q.y+=.192*(1-v)**3+.076*Math.sin(u*6.7+.74*v)*(.4+.6*v);
    q.z+=.108*(1-v)**3+.026*Math.sin(8*u);
    return q;
  }
  for(let j=0;j<steps;j++){
    const a=j/steps,b=(j+1)/steps;
    face(j%2?well:0x20242a,point(0,a,-depth),point(1,a,-depth),point(1,b,-depth),point(0,b,-depth));
    for(let k=0;k<8;k++){
      const x=k/8,y=(k+1)/8;
      skin.face(0x8090a0,flap(x,a),flap(x,b),flap(y,b),flap(y,a));
      const under=(u,v)=>{const p=flap(u,v);p.y-=.008;return p};
      loose.face(k%3?0x9f9c86:0x6e706b,under(x,a),under(y,a),under(y,b),under(x,b));
    }
  }
  // Flanged ribs, a spar web with lightening holes and a pair of
  // severed lines in the channel between adjacent stiffeners.
  for(const [across,t] of [[false,.24],[false,.56],[false,.82],[true,.4+index*.042]]){
    const P=(s,d,h)=>across?point(s,t+d,h):point(t+d,s,h);
    const top=across?-.014:-.006;
    for(let k=0;k<10;k++){
      const u=k*.1,v=u+.1;
      face(across?oxide:shell,P(u,0,-depth),P(v,0,-depth),P(v,0,top),P(u,0,top));
      face(across?0x806e4f:0x6f736c,P(u,-.019,top),P(u,.019,top),P(v,.019,top),P(v,-.019,top));
      face(0x939387,P(u,.015,top+.002),P(v,.015,top+.002),P(v,.019,top+.002),P(u,.019,top+.002));
      face(soot,P(u+.03,-.008,top+.002),P(u+.03,.008,top+.002),P(u+.057,.008,top+.002),P(u+.057,-.008,top+.002));
    }
  }
  for(const wire of [0,.048]){
    const P=(u,d)=>point(u,.596+wire+.041*Math.sin(6*u+wire)+d,-.022+.039*u**5);
    for(let i=0;i<12;i++){
      const a=.078+i*.071,b=a+.071;
      face(i===5?0x838179:wire?0x373e42:0x743f2a,P(a,0),P(a,.025),P(b,.025),P(b,0));
    }
  }
  // Each folded lip shares its root with the exact edges of the missing
  // triangles. Long tabs remain attached at irregular intervals.
  for(let e=0;e<4;e++){
    const P=(s,d,h,at=tear)=>e===0?at(s,d,h):e===1?at(1-d,s,h):e===2?at(1-s,1-d,h):at(d,1-s,h);
    const F=(s,d)=>e===0?flap(s,d):e===1?flap(1-d,s):e===2?flap(1-s,1-d):flap(d,1-s);
    const n=e%2?steps*3:21;
    let root=P(0,.037,.027);
    for(let i=0;i<n;i++){
      const a=i/n,b=(i+1)/n;
      const tab=random()>.78;
      const peel=.5+.5*Math.cos(13*b+e*2.86+index*1.58);
      const next=P(b,.014+random()*.065,.009+.059*peel**3+random()*(tab?.069:.021));
      const l=side>0?b:a,r=side>0?a:b;
      retained.face(0x8090a0,P(l,0,0,point),P(r,0,0,point),P(r,0,.004),P(l,0,.004));
      face(oxide,P(a,0,-depth),P(b,0,-depth),P(b,0,.004),P(a,0,.004));
      face(i%3?bright:0x9fa6ae,P(a,0,.004),P(b,0,.004),next,root);
      const curl=P(b,-.061,next.y-P(b,0,0).y+.012);
      if(peel>.63)face(edge,root,next,curl,curl.clone().lerp(root,.59));
      if(tab){
        const tip=next.clone().add(new V(side*(random()-.5)*.089,.039,random()*.117));
        face(bright,root,next,tip,tip.clone().lerp(root,.28));
      }
      const d=random()*.041;
      loose.face(i%4?edge:shell,F(a,.017),F(b,.017),F(b,-d),F(a,-.009));
      root=next;
    }
  }
  return {center,removed,skin,retained,inside:inside.finish(metal),trim:loose.finish(metal,center)};
}

// A grid on the actual moving surface supplies its points, texture and
// diagonal split. Keep the outer edge fixed, peel away the middle and
// reveal a channel with fractured ribs beneath the remaining skin.
function breach(spec,source,metal,index){
  const {first,stride,width,height,normal,depth,name}=spec;
  const random=seed(35719*index+417),removed=new Set(),tri=source.index.array;
  const {position,uv,color}=source.attributes;
  const paint=new T.Color().fromBufferAttribute(color,first).getHex();
  const skin=sheet(),inside=sheet(),loose=sheet(),retained=sheet();
  const belongs=i=>i>=first&&i<=first+stride*height+width&&(i-first)%stride<=width;
  for(let k=0;k<tri.length;k+=3)
    if(belongs(tri[k])&&belongs(tri[k+1])&&belongs(tri[k+2]))removed.add(k);
  function at(u,v,h=0){
    const x=Math.min(1,Math.max(0,u))*width,y=Math.min(1,Math.max(0,v))*height;
    const ix=Math.min(width-1,Math.floor(x)),iy=Math.min(height-1,Math.floor(y));
    const a=first+ix+iy*stride,du=x-ix,dv=y-iy;
    const sample=arr=>du+dv<=1?
      arr(a)*(1-du-dv)+arr(a+1)*du+arr(a+stride)*dv:
      arr(a+stride+1)*(du+dv-1)+arr(a+1)*(1-dv)+arr(a+stride)*(1-du);
    const p=new V(sample(i=>position.getX(i)),sample(i=>position.getY(i)),sample(i=>position.getZ(i)));
    p.paintU=sample(i=>uv.getX(i));p.paintV=sample(i=>uv.getY(i));
    return p.addScaledVector(normal,h);
  }
  const tall=height===1,brake=name==='airbrake',small=brake||name==='dorsal hatch';
  const dx=.703+.125*random(),dy=tall?(index>=16?.661:.354)+.08*random():.74+.064*random();
  const mx=.5+.041*(random()-.5),my=.5+(1.-dy)*.65*(random()-.5);
  const skew=.124*(random()-.5),scale=small?.56:1;
  function tear(u,v,h=0){
    const x=u-.5,y=v-.5,q=index*7+x*14.5+y*19;
    const du=dx*x*(1-.090*Math.abs(2*y)**3)+skew*y+.022*Math.sin(q*2.75)+.029*Math.sin(q);
    const dv=dy*(y*(1-.131*Math.abs(2*x)**2)-skew*x+.032*Math.cos(q*.85)+.023*Math.sin(2.28*q));
    return at(mx+du,my+dv,h);
  }
  function peeled(u,v,h=0){
    const lift=scale*(.099*(1-v)**2+.053*Math.sin(u*6.33+.86*v)+.018*Math.sin(v*8.71+index));
    return tear(u,v,h+lift);
  }
  const center=tear(.5,.5);
  function quad(s,c,fn,u,v,x,y,h){
    s.face(c,fn(u,v,h),fn(x,v,h),fn(x,y,h),fn(u,y,h));
  }
  for(let i=0;i<9;i++)for(let j=0;j<9;j++){
    const u=i/9,v=j/9,x=(i+1)/9,y=(j+1)/9;
    quad(skin,paint,peeled,u,v,x,y,0);
    quad(loose,j%3?0x9a998a:0x8a8376,peeled,u,v,x,y,-.005);
    quad(inside,j<3?0x2a2e32:0x303134,tear,u,v,x,y,-depth);
  }
  const lip=depth<.004?.003:-.19*depth;
  for(const y of [.29,.68]){
    for(let i=0;i<10;i++){
      const a=i/10,b=(i+1)/10;
      quad(inside,oxide,tear,a,y-.033,b,y+.018,lip);
      quad(inside,0x9b9d93,tear,a,y+.018,b,y+.032,lip);
      quad(inside,soot,tear,a+.026,y-.024,b-.024,y+.001,lip+.0008);
      const bend=x=>.28+.048*Math.sin(x*7.4+index)+.012*Math.sin(x*18.4)+y;
      const a0=bend(a),b0=bend(b);
      const cable=(u,v)=>tear(v,u,-depth*.43+.019*u**4);
      inside.face(y<.4?0x603f2e:0x191e23,cable(a,a0),cable(a,a0+.026),cable(b,b0+.026),cable(b,b0));
    }
  }
  for(let e=0;e<4;e++){
    const E=(fn,s,d,h)=>e===0?fn(s,d,h):e===1?fn(1-d,s,h):e===2?fn(1-s,1-d,h):fn(d,1-s,h);
    const n=Math.max(12,(e%2?height:width)*3);
    let prior=E(tear,0,.023,.024*scale);
    for(let i=0;i<n;i++){
      const a=i/n,b=(i+1)/n;
      const rootA=E(tear,a,0,0),rootB=E(tear,b,0,0);
      const last=E(at,a,0,0),next=E(at,b,0,0);
      retained.face(paint,last,next,rootB,rootA);
      inside.face(i%3?oxide:soot,rootA,rootB,E(tear,b,0,-depth),E(tear,a,0,-depth));
      const flap=.5+.5*Math.cos(b*13.74+e+index);
      const tip=E(tear,b,.013+.041*random(),(.018+.084*flap**3+.039*random())*scale);
      inside.face(i%4?edge:0x807970,rootA,rootB,tip,prior);
      if(flap>.54){
        const tongue=tip.clone().addScaledVector(normal,scale*.074*random());
        tongue.z+=scale*(.017+.098*random());
        inside.face(bright,prior,tip,tongue,tongue.clone().lerp(prior,.68));
      }
      loose.face(i%2?edge:primer,E(peeled,a,0,0),E(peeled,b,0,0),E(peeled,b,.012,-.016),E(peeled,a,.021,-.005));
      prior=tip;
    }
  }
  return {center,removed,skin,retained,inside:inside.finish(metal),trim:loose.finish(metal,center)};
}

export function wingPanels(scene,jet){
  let lost=0,metal,foil;
  const panels=[],wings=new Map(),flying=[];
  const dummy=new T.Object3D();
  function build(i){
    if(!metal){
      metal=new T.MeshStandardMaterial({name:'Torn alloy',vertexColors:true,side:T.DoubleSide,
        metalness:.46,roughness:.53,envMapIntensity:1.14});
      const chip=sheet();
      chip.face(bright,new V(-.54,0,-.19),new V(.21,0,-.25),new V(.49,0,.17),new V(-.33,0,.24));
      chip.face(primer,new V(-.33,0,.24),new V(.49,0,.17),new V(.3,.18,.26),new V(-.26,.25,.34));
      foil=chip.finish(metal);
    }
    const spec=layout[i]??jet.surfaces[i];
    const owner=spec.owner??jet.parts[spec[0]];
    const mesh=owner.children.find(o=>spec.material?o.material===spec.material:o.material?.name==='lifting surfaces');
    if(!wings.has(mesh)){
      const paint=mesh.material.clone();paint.side=T.DoubleSide;
      const source=jet.intact?.get(mesh)??mesh.geometry;
      wings.set(mesh,{source,states:new Map([[0,source]]),paint});
    }
    const {source,paint}=wings.get(mesh);
    const panel=(layout[i]?opening:breach)(spec,source,metal,i);
    const {inside,center,skin,trim,removed}=panel;
    inside.name='Exposed '+(spec.name??'wing')+' bay '+i;
    inside.visible=false;inside.add(panel.retained.finish(paint));
    inside.position.copy(mesh.position);owner.add(inside);
    const plate=new T.Group();
    plate.name='Separated skin '+i;plate.add(skin.finish(paint,center),trim);
    const flakes=new T.InstancedMesh(foil.geometry,metal,i>=18?12:21);
    flakes.name='Alloy fragments '+i;flakes.frustumCulled=false;
    panels[i]={owner,mesh,center,inside,plate,flakes,removed,side:i%2?1:-1,normal:spec.normal};
  }
  function anchor(d){
    d.mesh.updateWorldMatrix(true,false);
    d.plate.position.copy(d.center).applyMatrix4(d.mesh.matrixWorld);
    d.mesh.getWorldQuaternion(d.plate.quaternion);
  }
  function launch(p,i,f){
    const {plate,flakes,side}=p,random=seed((92583+127*i)^(f.skinSeed|0));
    anchor(p);
    const out=(p.normal??new V(0,1,0)).clone().applyQuaternion(plate.quaternion);
    const vel=f.forward.clone().multiplyScalar(f.speed*.982)
      .addScaledVector(out,5.4+random()*2).addScaledVector(f.right,side*(1.65+random()*2));
    const spin=new V(-1,random()*.68,side*(.45+random()*.48)).normalize();
    const chips=[];
    for(let k=0;k<flakes.count;k++){
      const pos=plate.position.clone().addScaledVector(f.right,.28*(random()-.5)).addScaledVector(f.forward,random()*.27-.135);
      const v=vel.clone().multiplyScalar(.971+.029*random()).addScaledVector(f.right,16*random()-8)
        .addScaledVector(out,12*random()-6);
      chips.push({pos,v,size:.013+.116*random()**3,spin:12+random()*27,drag:.0009+.003*random()});
    }
    scene.add(plate,flakes);
    flying.push({plate,flakes,vel,spin,chips,age:0,last:f.time,center:p.center,mesh:p.mesh});
  }
  function clear(i){
    const {plate,flakes}=flying[i];
    scene.remove(plate,flakes);flying.splice(i,1);
  }
  function move(pos,v,drag,dt){
    v.multiplyScalar(1/(1+drag*v.length()*dt));
    v.y-=9.81*dt;pos.addScaledVector(v,dt);
  }
  return (f,dt,snap)=>{
    // Older recordings store only a count. New ones identify every site,
    // so scrubbing to the same count can restore a different set of cuts.
    const count=Math.min(6,Math.max(0,f.panels|0));
    const mask=(f.skinMask||((1<<count)-1))|((f.brakeMask&15)<<18);
    if(snap||(lost&~mask))while(flying.length)clear(flying.length-1);
    if(mask!==lost){
      const added=mask&~lost;
      for(let i=0;i<22;i++)if(added&(1<<i)){
        if(!panels[i])build(i);
        if(!snap&&panels[i].owner.visible)launch(panels[i],i,f);
      }
      panels.forEach((p,i)=>p.inside.visible=!!(mask&(1<<i)));
      for(const [mesh,{source,states}] of wings){
        const open=[];
        let key=0;
        panels.forEach((p,i)=>{
          if(p.mesh===mesh&&p.inside.visible){open.push(p);key|=1<<i}
        });
        if(!states.has(key)){
          // Reuse immutable vertex streams. Only the index buffer changes.
          const g=new T.BufferGeometry(),ids=[],a=source.index.array;
          g.attributes={...source.attributes};g.morphAttributes={...source.morphAttributes};
          g.boundingSphere=source.boundingSphere;
          for(let i=0;i<a.length;i+=3)if(!open.some(p=>p.removed.has(i)))ids.push(a[i],a[i+1],a[i+2]);
          g.setIndex(ids);states.set(key,g);
        }
        mesh.geometry=states.get(key);
      }
      lost=mask;
    }
    for(let i=flying.length-1;i>=0;i--){
      const d=flying[i],{plate,vel,spin,flakes,chips}=d;
      // The airframe has already advanced this frame. Start on the skin,
      // then let the paint flakes precede the larger sheet in the wake.
      const step=Math.max(0,f.time-d.last);
      d.last=f.time;d.age+=step;
      if(d.age>2.1||plate.position.distanceToSquared(f.pos)>40000){clear(i);continue}
      plate.visible=d.age>=.036;
      if(!plate.visible)anchor(d);
      else{
        move(plate.position,vel,.00134,step);
        plate.rotateOnAxis(spin,(8.6+3.1*Math.sin(8*d.age))*step);
      }
      flakes.position.copy(plate.position);
      for(let j=0;j<chips.length;j++){
        const c=chips[j];
        move(c.pos,c.v,c.drag,step);
        dummy.position.copy(c.pos).sub(plate.position);
        dummy.rotation.set(c.spin*d.age,j+c.spin*d.age*.54,j*.761);
        dummy.scale.setScalar(c.size*Math.min(1,.32+d.age*16));dummy.updateMatrix();flakes.setMatrixAt(j,dummy.matrix);
      }
      flakes.instanceMatrix.needsUpdate=true;
    }
  };
}
