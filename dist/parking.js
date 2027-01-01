import * as T from './three.module.js';
import {boxHit} from './solids.js';
import {attachFieldParts,parked,rampService} from './field.js';
import {airport,gearY} from './airfields.js';
import {airfieldDamage} from './airfield-damage.js';

// Keep the pristine local-space reference after the live jet starts moving,
// shedding panels or changing stores. The ramp itself only uses clones.
const references=new WeakMap();
export const parkingReference=jet=>references.get(jet);

// Collapse only sub-pixel detail, using a regular error bound. Distant
// silhouettes retain the same geometry, layout and colours as the live jet.
export function simplify(root,cell,variants=false){
  const points=[],colours=[],index=[],tips=[],tanks=[],p=new T.Vector3(),c=new T.Color();
  root.updateMatrixWorld(true);
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,m=mesh.material,attr=g.attributes;
    if(!g.index||!attr.color)return;
    const part=mesh.parent?.name||'';
    const faces=!variants?index:part.endsWith('drop tank')?tanks:part.endsWith('wingtip missile')?tips:index;
    const table=new Map(),remap=new Uint32Array(attr.position.count);
    const snap=x=>Math.round(x/cell);
    for(let i=0;i<remap.length;i++){
      p.fromBufferAttribute(attr.position,i).applyMatrix4(mesh.matrixWorld);
      const k=(snap(p.x)*512+snap(p.y))*512+snap(p.z);
      if(!table.has(k)){
        const id=points.length/3;
        table.set(k,id);points.push(p.x,p.y,p.z);
        c.fromBufferAttribute(attr.color,i);
        if(m.transparent)c.setRGB(.053,.084,.124);
        else c.multiply(m.color);
        colours.push(c.r,c.g,c.b);
      }
      remap[i]=table.get(k);
    }
    const indices=g.index.array;
    for(let i=0;i<indices.length;i+=3){
      const a=remap[indices[i]],b=remap[indices[i+1]],c=remap[indices[i+2]];
      if(a!==b&&b!==c&&a!==c)faces.push(a,b,c);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  g.setIndex(variants?index.concat(tips,tanks):index);g.computeVertexNormals();
  if(variants){
    // Share all GPU buffers. The stores are two optional trailing index
    // ranges, so a clean jet, trainer or long-range jet each costs one draw.
    function subset(n){
      const other=new T.BufferGeometry();
      for(const [key,attr] of Object.entries(g.attributes))other.setAttribute(key,attr);
      other.setIndex(g.index);other.setDrawRange(0,n);return other;
    }
    return [subset(index.length),subset(index.length+tips.length),g];
  }
  return g;
}
// One shared, scorched low-detail shell. Warp only the wreck, since
// formation LODs and fresh sorties rely on the undamaged reference jet.
function wreckage(g){
  const shell=g.clone(),{position:p,color:c}=shell.attributes;
  // Keep the settled shell as the collision reference. The blast first
  // crushes the belly, then folds the unsupported wing and tail skins.
  const crush=p.clone(),fold=p.clone(),tail=p.clone();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),wing=Math.max(0,Math.abs(x)-1.4);
    const bend=Math.max(0,z-3.1),t=Math.sin(3.1*x+2.9*z+6*y);
    const hinge=Math.max(0,-x-2.72),fin=Math.max(0,y-1)*Math.min(1,bend);
    const belly=Math.max(.96-gearY,y*.68+.1*t);
    const tip=Math.max(.96-gearY,belly+wing*(x<0?.15:-.26)+hinge*.21);
    const height=Math.max(.96-gearY,tip-.19*bend-.46*fin);
    crush.setXYZ(i,-.07*t,y-belly,0);
    fold.setXYZ(i,-.075*hinge,belly-tip,-wing*.18);
    tail.setXYZ(i,-.075*bend*bend-.63*fin,tip-height,.05*bend*bend);
    p.setXYZ(i,x+.07*t+.075*hinge+.075*bend*bend+.63*fin,height,z+wing*.18-.05*bend*bend);
    const ash=.028+.014*t+.01*Math.sin(z);
    const bare=Math.max(0,1-Math.abs(x+2.72)*3)+Math.max(0,1-Math.abs(z-3.1)*4);
    const paint=.24*Math.min(1,wing+Math.max(0,-z-4));
    c.setXYZ(i,ash*1.3+.13*bare+paint*c.getX(i),ash*.91+.095*bare+paint*c.getY(i),
      ash*.76+.067*bare+paint*c.getZ(i));
  }
  shell.morphTargetsRelative=true;
  shell.morphAttributes.position=[crush,fold,tail];
  shell.boundingSphere=shell.boundingBox=null;
  shell.computeVertexNormals();
  return new T.Mesh(shell,new T.MeshStandardMaterial({vertexColors:true,roughness:.94,side:T.DoubleSide}));
}
// Project a single continuous planform instead of flattening every opaque
// panel in the airframe onto itself. The vertical fin casts its own long
// wedge at dusk. All seventeen stands share one draw and the weather sun.
function standShadows(scene){
  const vertices=[],indices=[],opacity=[];
  const profile=[[-8.43,.028],[-7.24,.245],[-5.1,.531],[-3.67,.74],[-1.705,.838],
    [1.66,4.78],[2.82,4.78],[2.83,1.11],[4.07,1.07],[5.58,2.76],[6.61,2.68]];
  function row(z,w,y=0){
    const j=vertices.length/3;
    vertices.push(-w,y,z,w,y,z);opacity.push(.39,0,.39,0);
    if(j)indices.push(j-2,j-1,j,j,j-1,j+1);
  }
  for(const [z,w] of profile)row(z,w);
  const j=vertices.length/3;
  vertices.push(0,0,2.62,0,0,6.13,0,3.14,5.346,0,3.14,7.115);
  opacity.push(.16,0,.16,0,.31,0,.31,0);
  indices.push(j,j+1,j+2,j+2,j+1,j+3);
  // At low sun angles the airframe shadow reaches well beyond the tyres.
  // Anchor a soft occlusion patch to each axle, independent of direct light.
  function contact(x,z,width,length){
    const start=vertices.length/3;
    vertices.push(x,-gearY,z);opacity.push(0,.69);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      vertices.push(x+width*Math.cos(a),-gearY,z+length*Math.sin(a));
      opacity.push(0,0);
      indices.push(start,start+i+1,start+(i+1)%10+1);
    }
  }
  contact(0,-3.006,.27,.39);
  for(const s of [-1,1])contact(s*1.177,.506,.39,.68);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geom.setIndex(indices);
  geom.setAttribute('shade',new T.Float32BufferAttribute(opacity,2));
  const uniforms={sun:{value:new T.Vector3(-.82,.52,-.4)},light:{value:1},deck:{value:airport.y+.07}};
  const shadow=new T.InstancedMesh(geom,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    polygonOffset:true,polygonOffsetUnits:-4,
    vertexShader:`uniform vec3 sun;
    uniform float light,deck;
    attribute vec2 shade;
    varying float density;
    void main(){
      vec4 p=instanceMatrix*vec4(position,1.);
      float d=distance(cameraPosition,instanceMatrix[3].xyz);
      density=(shade.x*light+shade.y)*(1.-smoothstep(1650.,2100.,d));
      p.xz-=sun.xz*max(0.,p.y-deck)/max(.128,sun.y);
      p.y=deck+.018;gl_Position=projectionMatrix*viewMatrix*p;
    }`,
    fragmentShader:`varying float density;
    void main(){gl_FragColor=vec4(.022,.036,.077,density);}`
  }),parked.length);
  shadow.name='Apron flight line shadows';
  // The projection can move the silhouette outside the original geometry.
  shadow.frustumCulled=false;
  scene.add(shadow);
  let lastMask=-1;
  return (jets,weather,mask)=>{
    shadow.visible=mask!==0;
    if(!mask)return;
    if(weather?.sun)uniforms.sun.value.copy(weather.sun);
    uniforms.light.value=(1-.72*(weather?.storm||0))*(1-.62*(weather?.night||0));
    if(lastMask===mask)return;
    lastMask=mask;shadow.count=0;
    jets.forEach(({holder},i)=>{
      if(mask&(1<<i))shadow.setMatrixAt(shadow.count++,holder.matrix);
    });
    shadow.instanceMatrix.needsUpdate=true;
  };
}

// All safety gear shares a single draw. Only cold stands have blanks and
// probe sleeves. Aircraft being refuelled retain just the wheel restraints.
function safetyKit(plug,close=false){
  const p=[],colors=[],index=[],color=new T.Color();
  function face(a,b,c,d,tint){
    const i=p.length/3;
    color.setHex(tint);
    for(const point of d?[a,b,c,d]:[a,b,c]){p.push(...point);colors.push(color.r,color.g,color.b)}
    index.push(i,i+1,i+2);
    if(d)index.push(i,i+2,i+3);
  }
  // Cross sections are ordered from one end of the fitting to the other.
  // Each interval has a colour and, for pleated fabric, an alternating inset.
  function turned(point,rows,n=10){
    for(let i=0;i<n;i++){
      const edge=(j,k)=>{
        const [d,r,,inset=0]=rows[j],a=2*Math.PI*k/n;
        return point(d-(k%2)*inset,r*Math.sin(a),r*Math.cos(a));
      };
      for(let j=1;j<rows.length;j++){
        const a=edge(j-1,i),b=edge(j,i),c=edge(j,i+1),d=edge(j-1,i+1);
        if(!rows[j-1][1])face(a,b,c,null,rows[j][2]);
        else if(!rows[j][1])face(a,b,d,null,rows[j][2]);
        else face(a,b,c,d,rows[j][2]);
      }
    }
  }
  for(const side of [-1,1])for(const end of [-1,1]){
    const x=1.177*side;
    const P=(u,h,d)=>[x+u,-gearY+h,.506+end*d];
    for(const k of [-.173,.173]){
      face(P(k,0,.188),P(k,.137,.312),P(k,.137,.408),P(k,0,.408),0x333635);
    }
    if(!close)face(P(-.173,0,.188),P(-.173,.137,.312),P(.173,.137,.312),P(.173,0,.188),0x323230);
    face(P(-.173,.137,.312),P(-.173,.137,.408),P(.173,.137,.408),P(.173,.137,.312),0xdba134);
    face(P(-.173,.137,.408),P(-.173,0,.408),P(.173,0,.408),P(.173,.137,.408),0xe5aa36);
    if(!close)continue;
    // Transverse grip ribs follow the sloping tread face. Warning slashes
    // wrap over the crown so they remain legible from the cockpit.
    const grip=(u,v,d=0)=>P(u,v,.188+.124*v/.137-d);
    let prev=0;
    for(const h of [.034,.069,.104]){
      face(grip(-.173,prev),grip(.173,prev),grip(.173,h),grip(-.173,h),0x323230);
      face(grip(-.173,h),grip(.173,h),grip(.173,h+.007,.008),grip(-.173,h+.007,.008),0x171917);
      face(grip(-.173,h+.007,.008),grip(.173,h+.007,.008),grip(.173,h+.014),grip(-.173,h+.014),0x484844);
      for(const k of [-.173,.173])face(grip(k,h),grip(k,h+.007,.008),grip(k,h+.014),null,0x30322f);
      prev=h+.014;
    }
    face(grip(-.173,prev),grip(.173,prev),grip(.173,.137),grip(-.173,.137),0x323230);
    for(const u of [-.157,-.052,.053]){
      face(P(u,.008,.41),P(u+.043,.008,.41),P(u+.114,.137,.41),P(u+.071,.137,.41),0x252728);
      face(P(u+.071,.139,.408),P(u+.114,.139,.408),P(u+.114,.139,.312),P(u+.071,.139,.312),0x252728);
    }
    // Flanged metal eyelet with a rubber inset and a flat retrieval strap.
    // The webbing twists from vertical at the fitting to flat on the apron.
    turned((d,u,v)=>P(side*d,.07+u,.36+v),[
      [.173,.038],[.18,.034,0x74726a],[.18,.021,0xcac1a8],
      [.176,.017,0x5b5042],[.176,0,0x191716]
    ]);
    const strap=[[.176,.07,.36,0],[.226,.067,.36,.16],[.278,.038,.332,.45],
      [.307,.017,.28,.76],[.323,.009,.2,.95],[.32,.008,0,1]];
    for(let j=1;j<strap.length;j++){
      const edge=(k,s)=>{
        const [u,h,d,t]=strap[k];
        return P(side*(u+s*.017*t),h+s*.013*(1-t),d+s*.008*(1-t));
      };
      face(edge(j-1,-1),edge(j-1,1),edge(j,1),edge(j,-1),j===2?0x695843:0xe6ae48);
    }
    for(const sign of [-1,1]){
      const u=sign*.175;
      face(P(u,.012,.23),P(u,.012,.39),P(u,.03,.39),P(u,.03,.246),0x202121);
    }
  }
  if(plug){
    // A sewn warning streamer twists around the anchor, with reflective
    // bands woven into the strip to avoid coplanar decals on either side.
    function streamer(x,y,z,length,yaw){
      const edge=(t,s)=>{
        const a=yaw+.52*Math.sin(t*5),w=s*(.025+.014*Math.min(t*7,1));
        return [x+w*Math.cos(a)+.045*Math.sin(t*4),y-length*t,z+w*Math.sin(a)+.085*t*t];
      };
      const bands=[[0],[.1,0x88271f],[.34,0xe4452e],[.58,0xc53325],
        [.65,0xffe4b9],[.72,0xe74532],[.79,0xffe4b9],[.94,0xe4452e],[1,0x9d2420]];
      for(let i=1;i<bands.length;i++){
        const a=bands[i-1][0],b=bands[i][0];
        face(edge(a,-1),edge(a,1),edge(b,1),edge(b,-1),bands[i][1]);
      }
    }
    // Snug pitot sock and two shorter angle-of-attack probe covers.
    if(close){
      turned((d,u,v)=>[u,-.275+v,d],[
        [-8.39,0],[-8.381,.028,0x9d281e],[-8.347,.033,0xd63824],[-8.31,.033,0xffddad],
        [-7.921,.042,0xd8402c],[-7.89,.042,0xffddad],[-7.802,.045,0xc83023],
        [-7.791,.054,0x752721],[-7.73,.055,0xed5236],[-7.701,.049,0x8e3023]
      ]);
      streamer(0,-.3,-8.15,.626,1.12);
      for(const s of [-1,1]){
        turned((d,u,v)=>[s*.586+u,-.111+v,d],[
          [-5.936,0],[-5.931,.031,0x9b2726],[-5.90,.036,0xeb502d],[-5.88,.036,0xffdcab],
          [-5.805,.036,0xd53c2c],[-5.8,0,0x8d2b24]
        ],8);
        streamer(s*.586,-.131,-5.863,.411,s*1.3);
      }
    }
    // Barrel blank seats inside the open nozzle. Keep the red disk at the
    // next level, where the pleats, pull loop and bindings are sub-pixel.
    turned((d,u,v)=>[u,v-.055,d],close?[
      [6.36,.598],[6.399,.59,0x722b25],[6.411,.568,0xe36843],[6.402,.54,0x8c2b21],
      [6.419,.382,0xb43d2a,.022],[6.433,.111,0xbc432d],[6.436,0,0x8f2c23]
    ]:[[6.39,.562],[6.41,0,0x9a3526]],32);
    if(close){
      // Two tension straps sewn to the rim and raised into a grab loop.
      for(const s of [-1,1]){
        const path=[[-.57,6.41],[-.375,6.426],[-.19,6.439],[-.115,6.508],
          [.048,6.508],[.12,6.439],[.265,6.426],[.46,6.41]];
        const at=(i,u)=>[.159*s+u,...path[i]];
        for(let i=1;i<path.length;i++){
          face(at(i-1,-.031),at(i-1,.031),at(i,.031),at(i,-.031),i===4?0xf98753:0x6a2820);
        }
      }
      streamer(.159,-.54,6.421,.654,.21);
    }
    const rim=i=>{
      const a=i*Math.PI/14,c=Math.cos(a),s=Math.sin(a);
      const v=Math.sign(c)*Math.abs(c)**.795;
      return [.591*Math.sign(s)*Math.abs(s)**.795,-.603+(c>0?.201:.408)*v,-3.955-.135*v];
    };
    const center=[0,-.685,-4.012];
    for(let i=0;i<28;i++){
      const a=rim(i),b=rim(i+1);
      const seam=q=>q.map((v,j)=>center[j]+(v-center[j])*.925);
      if(close){
        // Rolled piping, tucked seam and alternating tension folds.
        const ring=(q,r,d)=>q.map((v,j)=>center[j]+(v-center[j])*r-(j===2?d:0));
        const roll=q=>ring(q,.968,.018);
        const pleat=(q,k)=>ring(q,.64,k%2?.026:.009);
        face(a,b,roll(b),roll(a),0x832c21);
        face(roll(a),roll(b),seam(b),seam(a),0xda6341);
        face(seam(a),seam(b),pleat(b,i+1),pleat(a,i),0x9e3728);
        face(pleat(a,i),pleat(b,i+1),center,null,0xb84232);
      }else{
        face(a,b,seam(b),seam(a),0x682c25);
        face(seam(a),seam(b),center,null,i%3?0xb24231:0xa63d2e);
      }
    }
    for(const s of [-1,1]){
      const x=s*.21;
      face([x,-.675,-4.025],[x+.069,-.675,-4.025],[x+.093,-1.004,-4.071],[x+.023,-1.004,-4.071],0xe85435);
      face([x+.023,-1.004,-4.071],[x+.093,-1.004,-4.071],[x+.057,-1.357,-4.029],[x-.011,-1.325,-4.029],0xcc4433);
      if(close){
        // Sewn pull loop with a reinforced patch at each end.
        const loop=[[-.57,-4.051],[-.61,-4.113],[-.72,-4.113],[-.76,-4.053]];
        const handle=(k,u)=>[x+u,...loop[k]];
        for(let k=1;k<loop.length;k++)
          face(handle(k-1,.012),handle(k-1,.066),handle(k,.066),handle(k,.012),0xf27646);
        for(const k of [0,3]){
          const pad=(u,v,d=0)=>[x+u,loop[k][0]+v,loop[k][1]+d];
          face(pad(-.014,-.034,.003),pad(.091,-.034,.003),pad(.091,.034,.003),pad(-.014,.034,.003),0x762620);
          const end=k===0?.034:-.034;
          face(pad(-.014,end,.003),pad(.091,end,.003),pad(.091,end,.071),pad(-.014,end,.071),0x762620);
          face(pad(.012,-.021),pad(.066,-.021),pad(.066,.021),pad(.012,.021),0xf27646);
        }
        for(const h of [.08,.15,.22]){
          const tab=(u,v)=>[x+.023+u-.1*v,-1.004-v,-4.073+.12*v];
          face(tab(.006,h),tab(.063,h),tab(.063,h+.032),tab(.006,h+.032),0xffe9bf);
        }
      }
    }
  }
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(p,3));geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geom.setIndex(index);geom.computeVertexNormals();
  const kit=new T.Mesh(geom,new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide}));
  kit.name=plug?'Intake blank and wheel chocks':'Wheel chocks';
  return kit;
}
// Group nearby triangles into local boxes. Keep the space under the wings
// and beside the fin clear, and respect each loadout's index range.
function parkedHull(g){
  const cells=new Map(),p=new T.Vector3(),tri=new T.Box3();
  const ix=g.index.array,end=Math.min(g.drawRange.count,ix.length);
  for(let i=0;i<end;i+=3){
    tri.makeEmpty();
    for(let j=i;j<i+3;j++)tri.expandByPoint(p.fromBufferAttribute(g.attributes.position,ix[j]));
    tri.getCenter(p);
    const key=(Math.floor(p.x)*32+Math.floor(p.y))*32+Math.floor(p.z);
    if(!cells.has(key))cells.set(key,tri.clone());
    else cells.get(key).union(tri);
  }
  return [...cells.values()];
}
export function parking(scene,jet){
  jet.update(0,{time:0,gear:1,throttle:0,grounded:true});
  const empty=jet.group.clone(true);
  jet.separateParkingPaint?.(empty);
  jet.update(0,{time:0});
  empty.traverse(obj=>{
    if(obj.name==='afterburner'||obj.isSprite||/^pilot /.test(obj.name))obj.visible=false;
    if(obj.material?.name==='burner heat'){
      obj.material=obj.material.clone();obj.material.color.setRGB(.008,.007,.007);
    }
    if(['lamp','Navigation lenses'].includes(obj.material?.name)){
      obj.material=obj.material.clone();obj.material.color.setRGB(.087,.093,.103);
    }
    obj.castShadow=obj.receiveShadow=false;
  });
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.22,side:T.DoubleSide});
  const mid=simplify(empty,.107,true),far=simplify(empty,.34,true),horizon=simplify(empty,.54,true);
  references.set(jet,empty);
  const shadows=standShadows(scene),chocks=safetyKit(false),covered=safetyKit(true);
  const fineChocks=safetyKit(false,true),fineCover=safetyKit(true,true);
  const damage=airfieldDamage();
  const burnt=[],wreckHulls=[];
  // Keep a small pool of the actual, empty player models. Attaching a full
  // hierarchy to every distant stand would traverse thousands of hidden
  // objects per frame. Discard unused pilot and flame subtrees on each copy.
  const pool=[];
  function detailed(load,plug){
    let entry=pool.pop();
    if(!entry){
      const model=empty.clone(),tanks=[],tips=[],ducts=[],remove=[];
      model.traverse(o=>{
        if(!o.visible)remove.push(o);
        else if(o.name.endsWith('drop tank'))tanks.push(o);
        else if(o.name.endsWith('wingtip missile'))tips.push(o);
        else if(o.material?.name==='inlet duct'||o.material?.name==='burner heat')ducts.push(o);
        o.updateMatrix();o.matrixAutoUpdate=false;
      });
      for(const o of remove)o.removeFromParent();
      entry={model,tanks,tips,ducts};
    }
    for(const tank of entry.tanks)tank.visible=load===2;
    for(const tip of entry.tips)tip.visible=load!==0;
    // Reset both surfaces each time a covered model returns to active service.
    for(const duct of entry.ducts)duct.visible=!plug;
    return entry;
  }
  const jets=parked.map((z,i)=>{
    const role=rampService.find(s=>s.stand===z)?.role;
    const load=role==='fuel'?2:role==='tow'?0:[2,1,0,1,2][i%5];
    const holder=new T.Group();holder.position.set(airport.x+284,airport.y+.07+gearY,z);holder.rotation.y=Math.PI/2;
    holder.name='North Coast stand '+(i+1);
    const plug=!role&&i%3!==1;
    const kit=role==='tow'?new T.Group():(plug?covered:chocks).clone();
    const medium=new T.Mesh(mid[load],paint),low=new T.Mesh(far[load],paint);
    holder.add(kit,medium,low);scene.add(holder);
    holder.updateMatrixWorld(true);
    holder.traverse(o=>{o.matrixAutoUpdate=false});
    return {holder,kit,plug,medium,low,load,target:damage.add(284,z,'parked jet')};
  });
  const hulls=mid.map(parkedHull);
  // At long range each loadout shares one draw. The fixed stands only need
  // new instance transforms when a distance boundary or a strike changes
  // the membership. Keep a current bound for each batch for every camera.
  const distant=horizon.map((geometry,load)=>{
    const mesh=new T.InstancedMesh(geometry,paint,jets.filter(j=>j.load===load).length);
    mesh.name='Distant flight line';
    mesh.visible=false;mesh.count=0;mesh.matrixAutoUpdate=false;
    scene.add(mesh);
    return {mesh,mask:0,next:0};
  });
  const inverse=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3();
  const detach=attachFieldParts('parking',(start,end,r)=>{
    if(boxHit(start,end,r,2272,34,-710,2296,45,1050)===Infinity)return Infinity;
    let best=Infinity;
    for(const {holder,load,wreck,target} of jets){
      const z=holder.position.z;
      if(boxHit(start,end,r,2272,34,z-10,2296,45,z+10)===Infinity)continue;
      inverse.copy(holder.matrix);
      const broken=target.broken&&wreck;
      if(broken)inverse.multiply(wreck.matrix);
      inverse.invert();
      a.copy(start).applyMatrix4(inverse);b.copy(end).applyMatrix4(inverse);
      for(const {min,max} of broken?wreckHulls[load]:hulls[load]){
        best=Math.min(best,boxHit(a,b,r,min.x,min.y,min.z,max.x,max.y,max.z));
      }
    }
    return best;
  });
  function update(cam,quality,time=Infinity,weather){
    damage.update(time);
    const reach=(quality===0?79:quality===1?119:148)**2;
    let mask=0;
    for(let i=0;i<jets.length;i++){
      const jet=jets[i],{holder,kit,plug,medium,low,target}=jet;
      const d2=cam.position.distanceToSquared(holder.position);
      holder.visible=d2<(target.broken?6400**2:1400**2);
      const near=!target.broken&&d2<reach;
      if(near&&!jet.full){
        jet.full=detailed(jet.load,plug);holder.add(jet.full.model);
        jet.full.model.updateMatrixWorld(true);
      }else if(!near&&jet.full){
        holder.remove(jet.full.model);pool.push(jet.full);jet.full=null;
      }
      if(!target.broken){
        if(d2<2100**2)mask|=1<<i;
        if(!holder.visible){
          if(d2<6400**2)distant[jet.load].next|=1<<i;
          continue;
        }
      }
      kit.visible=!target.broken&&d2<255**2;
      if(kit.visible&&kit.isMesh){
        kit.geometry=(plug?(near?fineCover:covered):(near?fineChocks:chocks)).geometry;
      }
      if(target.broken){
        medium.visible=low.visible=false;
        if(!jet.wreck){
          const load=jet.load;
          burnt[load]??=wreckage(far[load]);
          wreckHulls[load]??=parkedHull(burnt[load].geometry);
          jet.wreck=burnt[load].clone();
          jet.wreck.name='Parked jet wreck';
          holder.add(jet.wreck);
        }
        const w=jet.wreck,a=target.phase,hop=Math.sin(Math.PI*a),sign=holder.position.z%2?-1:1;
        w.visible=true;
        w.morphTargetInfluences[0]=1-T.MathUtils.smoothstep(a,0,.32);
        w.morphTargetInfluences[1]=1-T.MathUtils.smoothstep(a,.12,.74);
        w.morphTargetInfluences[2]=1-T.MathUtils.smoothstep(a,.29,.94);
        w.position.set(.91*a*sign,-.96*a+1.22*hop,.72*a);
        w.rotation.set(.13*hop,sign*.23*a,.28*hop*sign);
        w.updateMatrix();
      }else{
        if(jet.wreck)jet.wreck.visible=false;
        medium.visible=!near&&d2<560**2;low.visible=d2>=560**2;
      }
    }
    for(const batch of distant){
      const {mesh,next}=batch;
      batch.next=0;
      if(batch.mask===next)continue;
      batch.mask=next;mesh.visible=next!==0;mesh.count=0;
      if(!next)continue;
      for(let i=0;i<jets.length;i++){
        if(next&(1<<i))mesh.setMatrixAt(mesh.count++,jets[i].holder.matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    shadows(jets,weather,mask);
  }
  update.dispose=()=>{detach();damage.dispose()};
  return update;
}
