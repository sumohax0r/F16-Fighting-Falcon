// Recovery is built on first use. Distances are metres from the pilot's feet.
// The pilot, fabric, straps and cords each take a single draw in flight.
import * as T from './three.module.js';
import {createRescueCamera} from './rescue-camera.js';
import {placeHarness} from './seat-release.js';
import {seatSeconds} from './rescue-limits.js';
import {createRescuePilot} from './rescue-pilot.js';
import {wing,sail} from './rescue-canopy.js';
import {ground} from './terrain.js';
import {onDeck,carrier} from './airfields.js';

const {sin,cos,exp,abs,max,min,PI,hypot}=Math;
const V=()=>new T.Vector3(), Y=V().set(0,1,0);
const sides=[-1,1];
const keepers=[.18,.84];
const sat=x=>max(0,min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x)}
const fabric=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.83,side:T.DoubleSide});
const canvas=0x626947,olive=0x414b35,strap=0x252c22,web=0x9f986d,parker=0x353c3b;
const trim=0xdcdccc,steel=0x767e7e,ebony=0x151b1e,amber=0xe99f36,orange=0xea4b13;

// A cord is often narrower than a pixel. Expand a camera-facing strip at
// the current render resolution and integrate that pixel's coverage. Thin
// cylinders would flicker as their highlights crossed the sample centers.
function cordMaterial(){
  const height={value:1080};
  const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide});
  material.forceSinglePass=true;
  material.onBeforeRender=renderer=>{
    height.value=renderer.getRenderTarget()?.height||renderer.domElement.height;
  };
  material.onBeforeCompile=shader=>{
    shader.uniforms.cordHeight=height;
    const decl='varying vec2 vEdge;\n';
    shader.vertexShader=decl+'uniform float cordHeight;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(0.,position.y,0.,1.);
      vec3 axis=(modelViewMatrix*instanceMatrix[1]).xyz;
      float z=max(-mvPosition.z,.01);
      axis.xy+=mvPosition.xy*axis.z/z;
      vec2 perpendicular=vec2(axis.y,-axis.x)/max(.00001,length(axis.xy));
      float pixels=max(.001,projectionMatrix[1][1]*cordHeight*.5/z);
      float width=max(.66,pixels*length(instanceMatrix[0].xyz));
      vEdge=vec2(position.x*(width+1.4),width*.5);
      mvPosition.xy+=perpendicular*vEdge.x/pixels;
      gl_Position=projectionMatrix*mvPosition;
    `);
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.a*=1.-smoothstep(vEdge.y-.66,vEdge.y+.66,abs(vEdge.x));
    `);
  };
  return material;
}

// All riser webbing and cords share two instance buffers. No geometry is
// allocated while flying, and no scene traversal is needed per buckle.
function fittings(group){
  const material=new T.MeshStandardMaterial({roughness:.69,metalness:.11});
  const matrix=new T.Matrix4(),orientation=new T.Quaternion(),scale=V(),v=V(),p=V();
  const color=new T.Color(),euler=new T.Euler();
  function batch(geometry,capacity,label,mat=material){
    const mesh=new T.InstancedMesh(geometry,mat,capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.name=label;mesh.frustumCulled=false;
    mesh.palette=[];group.add(mesh);
    return mesh;
  }
  const square=batch(new T.BoxGeometry(),64,'Riser webbing');
  const rod=batch(new T.PlaneGeometry(),120,'Suspension lines',cordMaterial());
  const batches=[square,rod];
  function put(mesh,c,x,y,z,w,h,d){
    const i=mesh.count++;
    matrix.compose(p.set(x,y,z),orientation,scale.set(w,h,d));
    mesh.setMatrixAt(i,matrix);
    if(mesh.palette[i]!==c){
      mesh.setColorAt(i,color.setHex(c));mesh.palette[i]=c;
      mesh.instanceColor.needsUpdate=true;
    }
  }
  function box(c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    orientation.setFromEuler(euler.set(rx,ry,rz));
    put(square,c,x,y,z,w,h,d);
  }
  function join(mesh,c,x,y,z,a,b,d,width,depth=width){
    v.set(a-x,b-y,d-z);
    const length=v.length();
    orientation.setFromUnitVectors(Y,v.normalize());
    put(mesh,c,(a+x)*.5,(b+y)*.5,(d+z)*.5,width,length,depth);
  }
  const line=(c,x,y,z,a,b,d,w)=>join(rod,c,x,y,z,a,b,d,w);
  const band=(c,x,y,z,a,b,d,w,h)=>join(square,c,x,y,z,a,b,d,w,h);
  // Split at the end of each sewn sleeve so transparent coverage is
  // integrated only once along the last few centimetres of the line.
  function branch(c,x,y,z,pts,k,sleeve=web){
    const a=pts[k],b=pts[k+1],d=pts[k+2];
    const sx=a+.032*(x-a),sy=b+.032*(y-b),sz=d+.032*(z-d);
    line(c,x,y,z,sx,sy,sz,.013);
    line(sleeve,sx,sy,sz,a,b,d,.031);
  }
  return {box,line,band,branch,
    begin(w){
      if(w?.ambient&&w.sunlight)rod.material.color.copy(w.ambient).multiplyScalar(.65).add(color.copy(w.sunlight).multiplyScalar(.24));
      else rod.material.color.setScalar(.61);
      for(const mesh of batches)mesh.count=0;
    },
    end(){for(const mesh of batches){mesh.visible=!!mesh.count;mesh.instanceMatrix.needsUpdate=true}}
  };
}

// A/B and C/D lines fork at the cascades. The rear control fan runs
// through a fairlead to the pilot's animated hands. All attachment points
// on the cloth are read after deformation, including the collapsing tips.
function suspension(g,r,cloth,pose,fall,t){
  if(!cloth.mesh.visible)return;
  const {band,line,box,branch}=g,{stitches,pts}=cloth;
  const cut=r.status==='cut',loose=cut?ease(r.elapsed/.77):0;
  const tension=ease(r.deploy*2.24)*(1-fall);
  for(let side=0;side<2;side++){
    const sign=sides[side],hand=pose.grips[side],shoulder=pose.shoulders[side];
    const slip=loose*(.74+.26*sin(t*27+side));
    const rootX=shoulder.x+sign*slip*.77,rootY=shoulder.y+loose*5.6,rootZ=shoulder.z+.44*slip+.31*(1-ease(r.deploy*4.2));
    const x=rootX+sign*(.085+.082*tension)+.084*(r.bank||0);
    const y=rootY+.11+.56*tension;
    for(let rear=0;rear<2;rear++){
      const z=rootZ+(rear?.18:-.19)*tension+.086*slip;
      band(strap,rootX,rootY,rootZ,x,y,z,.052,.019);
      band(0x7e7857,rootX,rootY,rootZ,x,y,z,.033,.022);
      for(const p of keepers){
        const bx=rootX+(x-rootX)*p,by=rootY+(y-rootY)*p,bz=rootZ+(z-rootZ)*p;
        box(parker,bx,by,bz,.067,.075,.029,0,0,-sign*.19);
        box(web,bx,by,bz,.052,.046,.036,0,0,-sign*.19);
      }
      // The folded webbing loops through the lower bar of a trapezoidal
      // link. The outboard leg carries a darker threaded locking sleeve.
      const crown=y+.054;
      box(steel,x,y,z,.074,.012,.024);
      box(steel,x,crown,z,.052,.013,.022);
      for(const s of sides)band(steel,x+.031*s,y,z,x+.02*s,crown,z,.012,.018);
      band(parker,x+.028*sign,y+.012,z,x+.023*sign,y+.038,z,.019,.023);
      for(let j=0;j<4;j++){
        const rib=stitches[side?4+j:3-j];
        const a=3*rib[rear*2],b=3*rib[rear*2+1];
        const mx=x*.53+.235*(pts[a]+pts[b])+.11*slip*sin(t*18+j);
        const my=crown*.53+.235*(pts[a+1]+pts[b+1])-.32*fall;
        const mz=z*.53+.235*(pts[a+2]+pts[b+2])+.19*slip;
        line(0x585549,x+sign*(j-1.5)*.01,crown,z,mx,my,mz,.018);
        branch(0xc4bc9d,mx,my,mz,pts,a);
        branch(0xaaa389,mx,my,mz,pts,b);
      }
      if(!rear)continue;
      const gx=x+.034*sign,gy=y-.055,gz=z+.018;
      // The steering line changes direction through an open guide ring.
      for(const s of sides){
        box(steel,gx+s*.016,gy,gz,.009,.012,.042);
        box(steel,gx,gy,gz+s*.018,.032,.012,.009);
      }
      const stowed=cut||r.deploy<.08;
      line(amber,stowed?rootX:hand.x,stowed?rootY:hand.y,stowed?rootZ:hand.z,gx,gy,gz,.018);
      const central=stitches[side?6:1][4]*3;
      const mx=gx*.42+pts[central]*.58,my=gy*.42+pts[central+1]*.58-.26*fall;
      const mz=gz*.42+pts[central+2]*.58;
      line(amber,gx,gy,gz,mx,my,mz,.016);
      for(let j=1;j<=3;j++){
        const k=stitches[side?4+j:3-j][4]*3;
        branch(0xf4c886,mx,my,mz,pts,k,amber);
      }
    }
  }
}

function beacon(group){
  const data=new Uint8Array(64*64*4);
  for(let y=0,k=0;y<64;y++)for(let x=0;x<64;x++){
    const u=(x-31.5)/32,v=(y-31.5)/32,d=hypot(u,v);
    const halo=exp(-5*d)*.82+exp(-118*d*d)+.14*exp(-54*abs(v)-1.65*abs(u));
    data[k++]=255;data[k++]=150+105*exp(-112*d*d);data[k++]=66+189*exp(-90*d*d);
    data[k++]=Math.round(255*sat(halo)*(1-ease((d-.76)/.24)));
  }
  const tex=new T.DataTexture(data,64,64);
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  const glow=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,blending:T.AdditiveBlending,
    depthWrite:false,toneMapped:false}));
  glow.name='Beacon flash';glow.position.set(.224,1.464,.148);
  group.add(glow);
  return (r,g)=>{
    glow.visible=r.status==='safe';
    if(!glow.visible)return;
    g.box(ebony,.224,1.435,.14,.063,.109,.052);
    g.box(orange,.224,1.47,.162,.05,.067,.047);
    g.line(ebony,.217,1.476,.132,.27,1.859,.18,.009);
    const phase=r.elapsed%1.23;
    const flash=exp(-11*phase)+exp(-26*abs(phase-.25));
    glow.material.opacity=.15+.85*flash;
    glow.scale.setScalar(.52+1.85*flash);
  };
}

// A small contact patch offers a final height cue as the boots approach
// the surface. Sample in world space so the falloff lies against the hill.
const floorAt=(x,z)=>onDeck(x,z)?carrier.y:max(0,ground(x,z));
function footprint(group){
  const geo=new T.PlaneGeometry(2,2,6,6).rotateX(-PI/2);
  const pos=geo.attributes.position.setUsage(T.DynamicDrawUsage),base=pos.array.slice();
  const rgb=[];
  for(let k=0;k<base.length;k+=3){
    const radius=base[k]*base[k]+base[k+2]*base[k+2];
    rgb.push(0,0,0,sat(1-radius)**3);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,4));
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const shadow=new T.Mesh(geo,mat);
  shadow.frustumCulled=false;shadow.name='Pilot contact';
  group.add(shadow);
  return r=>{
    shadow.visible=r.agl<5&&r.pos.y>0&&r.status!=='lost';
    if(!shadow.visible)return;
    const size=.61+.37*r.agl;
    const a=cos(r.heading),b=sin(r.heading);
    for(let k=0;k<base.length;k+=3){
      const x=base[k]*size,z=(base[k+2]*1.2-.24)*size;
      const y=floorAt(r.pos.x+a*x-b*z,r.pos.z+b*x+a*z);
      pos.setXYZ(k/3,x,y+.027-r.pos.y,z);
    }
    pos.needsUpdate=true;
    mat.opacity=.6*(1-ease(r.agl/5))**2;
  };
}

// A soft shadow near touchdown gives the rider a cue for height and
// closure. Project the moving front and back edges along the actual sun.
function canopyShadow(rig){
  const nx=7,nz=4,geo=new T.PlaneGeometry(1,1,nx,nz),rgba=[];
  const pos=geo.attributes.position.setUsage(T.DynamicDrawUsage);
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)
    rgba.push(0,0,0,i&&i<nx&&j&&j<nz?1:0);
  geo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3});
  mat.forceSinglePass=true;
  const shadow=new T.Mesh(geo,mat);
  shadow.name='Canopy shadow';shadow.frustumCulled=false;
  rig.add(shadow);
  return (r,cloth,w,fall)=>{
    shadow.visible=!!w?.sun&&w.sun.y>.09&&r.agl<34&&r.status!=='cut'&&cloth.mesh.visible;
    if(!shadow.visible)return;
    const a=cos(r.heading),b=sin(r.heading),pts=cloth.pts;
    const sx=(a*w.sun.x+b*w.sun.z)/w.sun.y,sz=(a*w.sun.z-b*w.sun.x)/w.sun.y;
    for(let i=0;i<=nx;i++){
      const front=3*cloth.stitches[i][0],rear=3*cloth.stitches[i][4];
      for(let j=0;j<=nz;j++){
        const v=j/nz;
        const h=r.agl+pts[front+1]*(1-v)+pts[rear+1]*v;
        const x=pts[front]*(1-v)+pts[rear]*v-sx*h;
        const z=pts[front+2]*(1-v)+pts[rear+2]*v-sz*h;
        const y=floorAt(r.pos.x+a*x-b*z,r.pos.z+b*x+a*z);
        pos.setXYZ(j*(nx+1)+i,x,y+.046-r.pos.y,z);
      }
    }
    pos.needsUpdate=true;
    mat.opacity=.32*(1-ease(r.agl/34))*(1-fall)*r.deploy*(1-.8*(w.storm||0))*ease((w.sun.y-.09)/.24);
  };
}

function localRig(scene,close){
  const rig=new T.Group();
  rig.name='Ejected pilot';scene.add(rig);
  const g=fittings(rig),cloth=sail(rig),lamp=beacon(rig),shadow=footprint(rig);
  const cameraPath=createRescueCamera(floorAt),flyer=createRescuePilot(rig),shade=canopyShadow(rig);
  const update=(r,camera,w,f)=>{
    rig.visible=!!r;
    if(!r)return;
    const t=r.time+r.elapsed,cut=r.status==='cut';
    const landed=r.status!=='descending'&&!cut;
    const settle=landed?ease(r.elapsed/1.6):0;
    // Share the airframe depth buffer through the launch so the cockpit
    // sill, glass, exhaust and pilot occlude one another in the right order.
    const layer=t<2.85&&r.status==='descending'?close:scene;
    if(rig.parent!==layer)layer.add(rig);
    placeHarness(rig,r,f);
    // Water takes the harness below the surface. If a tree or structure
    // arrests the descent, leave the lines under partial tension.
    const fall=landed&&r.agl>4 ? .24*settle : settle;
    if(r.status==='lost'&&r.pos.y<=.01)rig.position.y-=1.58*settle;
    cloth.deform(r,fall,t);shadow(r);
    shade(r,cloth,w,fall);
    const pose=flyer(r,t,fall);
    g.begin(w);suspension(g,r,cloth,pose,fall,t);lamp(r,g);g.end();
    cameraPath(camera,r,rig,f);
  };
  return update;
}

// Simplified silhouette for remote players. Keep boots, helmet, backpack
// and both brake arms identifiable when flying past an ejected teammate.
function distantPilot(){
  const p=[],rgb=[],idx=[],color=new T.Color();
  const unit=new T.SphereGeometry(.5,7,5);
  const vertices=unit.attributes.position;
  function part(c,x,y,z,w,h,d,angle=0){
    const start=p.length/3;
    color.setHex(c);
    for(let i=0;i<vertices.count;i++){
      const dx=vertices.getX(i)*w,dy=vertices.getY(i)*h;
      p.push(x+cos(angle)*dx-sin(angle)*dy,y+cos(angle)*dy+sin(angle)*dx,z+vertices.getZ(i)*d);
      rgb.push(color.r,color.g,color.b);
    }
    for(const k of unit.index.array)idx.push(k+start);
  }
  part(olive,0,1.19,0,.49,.79,.37);
  part(trim,0,1.668,0,.302,.359,.338);
  part(ebony,0,1.682,-.09,.302,.218,.22);
  part(web,0,1.221,.132,.382,.482,.247);
  for(const s of sides){
    part(canvas,.145*s,.714,-.098,.207,.63,.3,.15*s);
    part(olive,.165*s,.351,-.125,.168,.42,.19);
    part(ebony,.163*s,.141,-.179,.173,.218,.28);
    part(canvas,.296*s,1.454,0,.161,.334,.164,-1.13*s);
    part(olive,.38*s,1.626,-.056,.14,.374,.169,.28*s);
    part(ebony,.335*s,1.784,-.083,.123,.132,.131);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

// Network actors share three draws for the entire room. Their camera and
// local controls are untouched.
function remoteRigs(scene){
  const {geo,stitches}=wing(3,6);
  // Use the same bottom-skin tie points as the full rig. Both ends must
  // stay attached even while the canopy and pilot bank independently.
  const ties=[0,2,5,7].map(i=>V().fromBufferAttribute(geo.attributes.position,stitches[i][1]));
  const mesh=new T.InstancedMesh(geo,fabric(),10);
  const bodies=new T.InstancedMesh(distantPilot(),mesh.material,10);
  const cords=new T.InstancedMesh(new T.CylinderGeometry(.012,.012,1,3),
    new T.MeshBasicMaterial({color:0x6c664c}),40);
  mesh.name='Remote recovery canopies';bodies.name='Remote pilots';cords.name='Remote risers';
  const parts=[mesh,bodies,cords];
  for(const p of parts){
    p.instanceMatrix.setUsage(T.DynamicDrawUsage);
    p.frustumCulled=false;scene.add(p);
  }
  const matrix=new T.Matrix4(),q=new T.Quaternion(),rotation=new T.Euler(),scale=V();
  const point=V(),shoulder=V(),end=V(),diff=V(),link=new T.Quaternion();
  const bodyPose=new T.Matrix4();
  function draw(r){
    const amount=r.deploy,brake=max(r.brake||0,r.flare||0);
    point.fromArray(r.pos);
    // Once clear of the chair a closed canopy means a prone skydiver.
    // Rotate the body about the harness, then swing under the opening wing.
    const prone=r.status==='descending'?ease(((r.time||0)-seatSeconds)/.63)*(1-ease(amount/.37)):0;
    const pitch=-(1.37+.47*(r.dive||0)-.26*brake)*prone;
    q.setFromEuler(rotation.set(pitch,-r.heading,-r.bank*.17,'YXZ'));
    point.y+=.94;
    point.addScaledVector(diff.copy(Y).applyQuaternion(q),-.94);
    bodyPose.compose(point,q,scale.setScalar(1));
    bodies.setMatrixAt(bodies.count++,bodyPose);
    if(amount<.08||r.status!=='descending')return;
    point.y+=(1-amount)*1.57;
    point.x-=sin(r.heading)*.51*brake;point.z+=cos(r.heading)*.51*brake;
    q.setFromEuler(rotation.set(.145*brake,-r.heading,-r.bank*.42,'YXZ'));
    matrix.compose(point,q,scale.set(max(.08,amount),amount,amount));
    mesh.setMatrixAt(mesh.count++,matrix);
    for(const tie of ties){
      end.copy(tie).applyMatrix4(matrix);
      shoulder.set(tie.x<0?-.17:.17,1.45,-.08).applyMatrix4(bodyPose);
      diff.subVectors(end,shoulder);
      const len=diff.length();
      link.setFromUnitVectors(Y,diff.normalize());
      cords.setMatrixAt(cords.count++,matrixForLink.compose(end.lerp(shoulder,.5),link,scale.set(1,len,1)));
    }
  }
  const matrixForLink=new T.Matrix4();
  return {draw,begin(){for(const p of parts)p.count=0},end(){
    for(const p of parts){p.visible=!!p.count;if(p.visible)p.instanceMatrix.needsUpdate=true}
  }};
}

export function createRescueRig(landscape,close=landscape){
  let local,remote;
  return (r,camera,dt,frame,playerId,w,f)=>{
    if(r&&!local)local=localRig(landscape,close);
    local?.(r,camera,w,f);
    remote?.begin();
    if(frame?.actors){
      let count=0;
      for(const actor of frame.actors){
        const pilot=actor.rescue;
        if(!pilot||actor.id===playerId||pilot.status==='lost'||pilot.status==='cut'||count===10)continue;
        if(!remote){remote=remoteRigs(landscape);remote.begin()}
        remote.draw(pilot);count++;
      }
    }
    remote?.end();
  };
}
