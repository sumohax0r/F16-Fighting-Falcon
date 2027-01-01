import * as T from './three.module.js';
import {shipSolid,radarSolid} from './vessels.js';
import {breakable} from './shipwreck.js';
import {airborne,lampBlend} from './airborne.js';

// North Coast's two unmanned signals ships. All dimensions are metres.
// A common hull, a close-detail pass, a rotating antenna and two effects
// batches keep draw calls independent of the number of fittings.
const tau = 2 * Math.PI, { sin, cos, max, min, exp } = Math;
const sides = [-1, 1], V = (...xyz) => new T.Vector3(...xyz), up = V(0, 1, 0);
const dark = 0x1e282d, boot = 0x14191c, hull = 0x485863, steel = 0x6c7e88;
const deck = 0x414c51, plate = 0x95a3a8, silver = 0xb3bfc0, white = 0xece8dd;
const orange = 0xfd631a, yellow = 0xffbf37, glass = 0x122d3b;
const unit = new T.BoxGeometry(), cylinders = new Map();

// One mipmapped coating for every steel surface, generated only on a sortie
// that needs a target. Staggered seams, burnished edges and oxide bleed
// break up the flat plate colour without another material or decal pass.
function coating() {
  const size=1024, pixels=new Uint8Array(size*size*4);
  let seed=447;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
  // Keep the physical plate spacing. The extra samples resolve the rolled
  // weld lip, fastener heads and narrow trails of oxide below each joint.
  const wave=Float32Array.from({length:size},(_,i)=>sin(i*tau/size)),mask=size-1;
  // Write in row order. The corrosion below bolt heads spreads into a
  // wider, pale salt halo before it dries at the lower edge of the plate.
  const streak=Float32Array.from({length:size},()=>rand()**4);
  const start=Uint16Array.from({length:size},()=>rand()*size);
  const fade=Float32Array.from({length:size},()=>1/(64+rand()*320));
  for(let y=0;y<size;y++){
    for(let x=0;x<size;x++){
      const dx=(x+(y>>8)*128)&511,dy=y&255;
      const seam=min(dx,dy),bolt=min(dx,512-dx)-12,rise=(dy&31)-16;
      const rim=bolt*bolt+rise*rise,grain=rand();
      const bleed=rise<0?max(0,1-Math.abs(bolt)/(4-rise*.24))*(1+rise/16):0;
      const rust=streak[x]*max(0,1-((y-start[x])&mask)*fade[x])*(9+38*grain)
        +bleed*bleed*58;
      const relief=seam<3?-49:seam<5?19:seam<8?-11:rim<6?7+rise*10:rim<12?-67:0;
      const stain=6*wave[(x*2+y)&mask]+3*wave[(x*7-y*3+256)&mask]+4*wave[(x*29+y)&mask];
      const v=min(255,217+stain+grain*31+relief+bleed*(1-bleed)*56);
      const i=4*(x+size*y);
      pixels[i]=v-rust*.42;pixels[i+1]=v-rust;pixels[i+2]=max(0,v-rust*1.43);pixels[i+3]=255;
    }
  }
  const map=new T.DataTexture(pixels,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// Project each flat triangle once. The same deck coordinates survive
// fracture, so its seams stay put when the two sections roll apart.
function projectPaint(g){
  if(g.attributes.uv)return g;
  const {position:p,normal:n}=g.attributes,uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i+=3){
    const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));
    const deck=y>max(x,z),broadside=!deck&&x>z;
    for(let k=i;k<i+3;k++){
      uv[2*k]=(broadside?p.getZ(k):p.getX(k))/16+.321;
      uv[2*k+1]=(deck?p.getZ(k):p.getY(k))/10+.12;
    }
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2));
  return g;
}

function batch() {
  const pos = [], rgb = [], p = V(), col = new T.Color();
  function vertex(point,shade=1) {
    pos.push(...point);
    rgb.push(col.r*shade, col.g*shade, col.b*shade);
  }
  function quad(a,b,c,d,color) {
    col.setHex(color);
    vertex(a); vertex(b); vertex(c);
    if (d) { vertex(c); vertex(d); vertex(a); }
  }
  // Interpolate contact shading across the narrow aprons of the decks.
  function apron(a,b,c,d,light) {
    col.setHex(boot);
    vertex(a); vertex(b);
    col.setHex(light);
    vertex(c); vertex(c); vertex(d);
    col.setHex(boot);
    vertex(a);
  }
  function add(shape, x,y,z, width,height,length, color, rot) {
    const attr = shape.attributes.position;
    col.setHex(color);
    for (let i = 0, n = shape.index?.count ?? attr.count; i < n; i++) {
      p.fromBufferAttribute(attr, shape.index?.getX(i) ?? i);
      p.set(p.x*width, p.y*height, p.z*length);
      if (rot) p.applyQuaternion(rot);
      pos.push(p.x+x,p.y+y,p.z+z);
      rgb.push(col.r, col.g, col.b);
    }
  }
  function box(x,y,z,w,h,d,c,rot) { add(unit,x,y,z,w,h,d,c,rot); }
  function pipe(x,y,z,r,h,c,r2=r,n=10) {
    const ratio = r2/r, key = n+'_'+ratio;
    if (!cylinders.has(key)) cylinders.set(key,new T.CylinderGeometry(ratio,1,1,n));
    add(cylinders.get(key),x,y+h*.5,z,r,h,r,c);
  }
  function beam(a,b,w,c,d=w) {
    const v = V(...b).sub(V(...a)), len = v.length();
    const q = new T.Quaternion().setFromUnitVectors(up,v.normalize());
    box((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,w,len,d,c,q);
  }
  // Chamfered deckhouses are lofted between parallel waterplanes.
  function stack(x,z,layers,cap) {
    let prev;
    for (const [y,w,d,k,c] of layers) {
      const ring = [[-w+k,-d],[w-k,-d],[w,-d+k],[w,d-k],[w-k,d],[-w+k,d],[-w,d-k],[-w,-d+k]]
        .map(([a,b]) => [a+x,y,b+z]);
      if (prev) for (let i=0; i<8; i++) {
        const j=(i+1)%8;
        col.setHex(c);
        const shade=y-prev[i][1]>.65?.67:.91;
        vertex(prev[i],shade);vertex(prev[j],shade);vertex(ring[j]);
        vertex(ring[j]);vertex(ring[i]);vertex(prev[i],shade);
      }
      prev = ring;
    }
    for (let i=1; i<7; ++i) quad(prev[0],prev[i],prev[i+1],null,cap);
  }
  function ring(x,y,z,r,thick,c,n=40) {
    const p = (radius,i) => [x + radius*cos(i*tau/n),y,z + radius*sin(i*tau/n)];
    for (let i=0; i<n; ++i) quad(p(r,i),p(r,i+1),p(r-thick,i+1),p(r-thick,i),c);
  }
  // Turn a section about its local y axis. Return lips and internal walls
  // share vertices with the rim, so open exhausts retain their depth.
  function lathe(x,y,z,profile,n=12,rotation) {
    let last;
    for(const [h,r,color] of profile){
      const loop=[];
      for(let j=0;j<n;j++){
        p.set(r*cos(j*tau/n),h,r*sin(j*tau/n));
        if(rotation)p.applyQuaternion(rotation);
        loop.push([x+p.x,y+p.y,z+p.z]);
      }
      if(last)for(let j=0;j<n;j++){
        const k=(j+1)%n;
        quad(last[j],loop[j],loop[k],last[k],color);
      }
      last=loop;
    }
  }
  function finish(detail,fracturable=false) {
    const g = new T.BufferGeometry();
    function attribute(a,b){
      const data=new Float32Array(a.length+(b?.length??0));
      data.set(a);
      if(b)data.set(b,a.length);
      return new T.BufferAttribute(data,3);
    }
    g.setAttribute('position',attribute(pos,detail?.pos));
    // Only the hull needs floating point colours for the fracture cut.
    // Fittings and rotating arrays travel in a much smaller vertex stream.
    if(detail&&!fracturable){
      const color=new Uint16Array(rgb.length+detail.rgb.length);
      for(let i=0;i<rgb.length;i++)color[i]=rgb[i]*65535+.5;
      for(let i=0;i<detail.rgb.length;i++)color[i+rgb.length]=detail.rgb[i]*65535+.5;
      g.setAttribute('color',new T.BufferAttribute(color,3,true));
    }else g.setAttribute('color',attribute(rgb,detail?.rgb));
    if(detail)g.userData.outerCount=pos.length/3;
    g.computeVertexNormals();
    // Choose projection axes at full precision, as for the cut surfaces.
    projectPaint(g);
    const normal=g.attributes.normal.array,packed=new Int8Array(normal.length);
    for(let i=0;i<packed.length;i++)packed[i]=Math.round(normal[i]*127);
    g.setAttribute('normal',new T.BufferAttribute(packed,3,true));
    g.computeBoundingSphere();
    return g;
  }
  return { box, add, pipe, beam, quad, apron, stack, ring, lathe, finish, pos, rgb };
}

// Both vessels use the same buffers. Select the range immediately before
// each visible draw so a distant sister ship or a second camera cannot
// override it. The actual viewport accounts for optics and render scaling.
function layeredMesh(geometry,material,pixelsPerMetre){
  const mesh=new T.Mesh(geometry,material),view=new T.Vector4(),eye=V(),origin=V();
  mesh.onBeforeRender=function(renderer,scene,camera){
    const height=renderer?.getCurrentViewport(view).w??1080;
    eye.setFromMatrixPosition(camera.matrixWorld);
    origin.setFromMatrixPosition(this.matrixWorld);
    const reach=.5*height*camera.projectionMatrix.elements[5]*this.scale.x/pixelsPerMetre;
    const detailed=camera.isOrthographicCamera?reach>1:eye.distanceToSquared(origin)<reach*reach;
    geometry.setDrawRange(0,detailed?geometry.attributes.position.count:geometry.userData.outerCount);
  };
  return mesh;
}

function shipyard() {
  const main = batch(), equipment = batch(), fine = batch();
  const { box, pipe, beam, quad, stack, ring } = main;
  const {lathe}=fine;
  const axial=new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI/2);
  function railing(a,b){
    const steps=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/2.4);
    const post=(t,h)=>[a[0]+t*(b[0]-a[0]),a[1]+h,a[2]+t*(b[2]-a[2])];
    for(let i=0;i<=steps;i++)fine.beam(post(i/steps,0),post(i/steps,1.04),.077,plate);
    for(const y of [.49,1.04])fine.beam(post(0,y),post(1,y),.075,y===.49?steel:silver);
  }
  const frames = [[-91,.09,11.8],[-84,3,11],[-73,7.7,10],[-57,11.8,9.2],[-43,13.1,9.2],
                  [-31,13.6,9.2],[48,13.6,9.2],[70,12.9,9.2],[79,11,9.2],[82,9.5,9.2]];
  const rim = (f,s) => [s*f[1],f[2],f[0]];
  // Flared bow, hard chine, boot stripe, antifouling paint and coaming.
  function section([z,w,y],s) {
    const flare = max(0,(-z-28)/63);
    return [[-7,.68,7,0x722e20],[-.32,.89,4,0x75382c],[.9,.92,3.5,boot],
            [3.3,.973,2.2,0x333f49],[y-.53,1,.11,hull],[y-.31,1,0,silver],[y,1,0,dark]]
      .map(([h,k,r,c]) => [[s*w*k,h,z+r*flare],c]);
  }
  // Wash line and painted draft scales follow the changing rake of the
  // lower strake, including the overhang at the bow.
  function waterline(left,right,s,station){
    const a=left[2][0],b=left[3][0],c=right[2][0],d=right[3][0];
    const span=c[2]-a[2];
    const point=(z,y,out=.026)=>{
      const t=z/span,v=(y-.9)/2.4;
      const axis=k=>(1-t)*(a[k]+v*(b[k]-a[k]))+t*(c[k]+v*(d[k]-c[k]));
      return [axis(0)+s*out,y,axis(2)];
    };
    const steps=Math.ceil(span/2);
    const foam=k=>point(span*k/steps,1.09+.073*sin((a[2]+k*span/steps)*1.4+s));
    for(let i=0;i<steps;i++){
      const z=span*i/steps,z1=span*(i+1)/steps;
      equipment.quad(point(z,.9),point(z1,.9),foam(i+1),foam(i),0x506160);
      if(i%3===1)fine.quad(foam(i),foam(i+1),point(z1,1.26),null,0x475953);
    }
    if(station===3||station===7){
      const base=span*.64;
      for(let i=0;i<11;i++){
        const y=1.18+i*.2,z=base+(i%5?.28:.55);
        fine.quad(point(base,y),point(z,y),point(z,y+.068),point(base,y+.068),white);
      }
    }
    if(station!==6)return;
    const load=(i,r)=>point(31+r*cos(i*tau/20),2.08+r*sin(i*tau/20));
    for(let i=0;i<20;i++)equipment.quad(load(i,.55),load(i+1,.55),load(i+1,.44),load(i,.44),white);
    const bar=(z,y,w,h)=>equipment.quad(point(z,y,.04),point(z+w,y,.04),
      point(z+w,y+h,.04),point(z,y+h,.04),white);
    bar(30.11,2.03,1.78,.1);
    bar(29.49,1.34,.09,1.51);
    for(let i=0;i<5;i++)bar(28.95,1.34+.35*i,.54,.1);
  }
  // Broadside plating follows the actual chine, including the flare at the
  // bows. A half plate offsets alternate courses. Keep the small weld beads
  // and rain streaks in the close batch, the steel tones in the common hull.
  function plates(a,b,c,d,s) {
    const point=(t,v,offset=0)=>a.map((n,k)=>{
      const left=n+v*(b[k]-n),right=d[k]+v*(c[k]-d[k]);
      return left+(right-left)*t+(k===0?s*offset:0);
    });
    const length=d[2]-a[2],count=Math.ceil(length/8.8);
    const paint=[0x485863,0x465661,0x4a5964,0x455561,0x4c5c66];
    for(let j=0;j<2;j++){
      const bottom=j*.5,top=bottom+.5;
      for(let k=0;k<count+j;k++){
        const u=max(0,(k-j*.5)/count),v=min(1,(k+1-j*.5)/count);
        const n=Math.floor(a[2]+97)*3+11*k+13*j+s;
        quad(point(u,bottom),point(u,top),point(v,top),point(v,bottom),paint[n%paint.length]);
        if(length<5)continue;
        const end=u+.042/length;
        fine.quad(point(u,bottom,.018),point(u,top,.018),point(end,top,.018),point(end,bottom,.018),0x354652);
        if(j&&n%3===1){
          const t=(u+v)*.5;
          fine.quad(point(t-.11/length,1,.02),point(t+.16/length,1,.02),
            point(t, .64+.14*sin(n),.02),null,0x533f36);
        }
      }
    }
    fine.quad(point(0,.5,.018),point(0,.511,.018),point(1,.511,.018),point(1,.5,.018),0x5d6a70);
  }
  for (const s of sides) {
    for (let i=1; i<frames.length; i++) {
      const a=frames[i-1], b=frames[i], l=section(a,s), r=section(b,s);
      waterline(l,r,s,i);
      for (let j=1; j<l.length; j++) {
        if(j===4)plates(l[j-1][0],l[j][0],r[j][0],r[j-1][0],s);
        else quad(l[j-1][0],l[j][0],r[j][0],r[j-1][0],r[j][1]);
      }
      quad([0,a[2],a[0]],rim(a,s),rim(b,s),[0,b[2],b[0]],i%3===0?0x444f54:deck);
      // Expose a closed, red keel when a broken section rolls over.
      const keel=l[0][0],next=r[0][0];
      quad(keel,[0,-8.05,keel[2]],[0,-8.05,next[2]],next,0x54251c);
      const at = (d,h) => [(a[1]+(b[1]-a[1])*d)*s,a[2]+(b[2]-a[2])*d+h,a[0]+(b[0]-a[0])*d];
      equipment.beam(at(0,.09),at(1,.09),.16,steel);
      equipment.beam(at(0,1.08),at(1,1.08),.074,silver);
      fine.beam(at(0,.58),at(1,.58),.049,steel);
      const count = Math.ceil((b[0]-a[0])/3.6);
      for (let j=0; j<count; j++){
        fine.beam(at(j/count,0),at(j/count,1.08),.084,plate);
        fine.box(...at(j/count,.19),.15,.22,.083,dark);
        if(j%3===1)fine.beam(at(j/count,.96),at((j+.26)/count,.14),.061,steel);
      }
    }
  }
  for (const f of [frames[0],frames.at(-1)]) {
    const a=section(f,-1), b=section(f,1);
    for (let j=1; j<a.length; j++) quad(a[j-1][0],a[j][0],b[j][0],b[j-1][0],a[j][1]);
    quad(a[0][0],[0,-8.05,a[0][0][2]],b[0][0],null,0x54251c);
  }
  // The shafts and screws only roll into view after fracture. Append them
  // to the shell for the wreck builder, outside the intact draw range.
  const submerged=batch();
  for(const s of sides){
    for(const z of [-26,-10,6,22]){
      const p=[s*11.64,-1.35,z],q=[s*11.64,-1.35,z+16];
      const a=[s*12.57,-2.19,z+(z===-26?3:0)],b=[s*12.57,-2.19,z+(z===22? -3:0)+16];
      quad(p,q,b,a,0x6e3329);
      beam(a,b,.13,0x44241e);
      for(let i=0;i<4;i++){
        const k=a[2]+i*(b[2]-a[2])/4;
        submerged.quad([s*11.57,-1.34,k-.31],[s*11.57,-1.34,k+.31],[s*12.43,-2.04,k],null,0x4e291f);
      }
    }
    const x=s*5.5;
    submerged.beam([x,-7,65],[x,-8.85,78.9],.46,0x52453a);
    for(const t of sides)submerged.beam([x+t*1.37,-6.9,75.4],[x,-8.6,76.2],.29,0x622d23,.83);
    submerged.lathe(x,-8.85,78.85,[[-.64,.23],[-.37,.43,0x735238],[.39,.39,0xb0844f],[.78,.03,0x866036]],10,axial);
    for(let j=0;j<5;j++){
      const blade=(r,sweep,pitch)=>{
        const a=j*tau/5+s*sweep;
        return [x+r*cos(a),-8.85+r*sin(a),78.85+pitch];
      };
      const a=blade(.33,-.32,-.19),b=blade(.33,.33,.18),c=blade(1.16,.59,.19),d=blade(1.21,-.16,-.13);
      submerged.quad(a,b,c,d,0x977343);
      submerged.quad(d,c,blade(1.53,.51,.13),blade(1.54,.13,-.05),0xb68d57);
    }
    submerged.box(x,-8.55,81.07,.32,3.34,1.74,0x6b3027);
    submerged.pipe(x,-10.07,80.28,.24,3.19,0x45231f,.24,8);
  }
  // A stockless anchor seats against a raised hawse collar on each bow.
  // Interpolate the flared plate itself so both palms meet the steel.
  for(const s of sides){
    const left=section(frames[2],s),right=section(frames[3],s);
    function seat(u,h,out){
      const t=.32+u/16, v=(h-3.3)/(6.17-.8*t);
      return left[3][0].map((n,k)=>{
        const base=n+t*(right[3][0][k]-n),top=left[4][0][k]+t*(right[4][0][k]-left[4][0][k]);
        return base+v*(top-base)+(k===0?s*out:0);
      });
    }
    const lip=(i,r,d)=>seat(r*cos(i*tau/12),7.64+r*sin(i*tau/12),d);
    for(let i=0;i<12;i++){
      quad(lip(i,.89,0),lip(i+1,.89,0),lip(i+1,.75,.25),lip(i,.75,.25),steel);
      quad(lip(i,.75,.25),lip(i+1,.75,.25),seat(0,7.64,.23),null,boot);
      fine.quad(lip(i,.75,.26),lip(i+1,.75,.26),lip(i+1,.54,.27),lip(i,.54,.27),plate);
    }
    beam(seat(0,7.7,.29),seat(0,4.43,.47),.45,dark);
    beam(seat(-1.05,4.46,.43),seat(1.05,4.46,.43),.63,boot);
    for(const t of sides){
      const a=seat(t*.62,4.46,.45),b=seat(t*1.45,4.96,.36),c=seat(t*1.26,6.22,.04);
      beam(a,b,.41,dark);
      quad(a,b,c,null,boot);
      quad(b,seat(t*1.68,5.33,.08),c,null,dark);
      fine.beam(b,c,.084,steel);
    }
  }
  for (const s of sides) {
    // Survey livery on the sloping hull plates.
    const stripe=(start,w,c) => {
      const p=(y,z) => [s*(13.265+.068*(y-3.3)),y,z+start];
      quad(p(3.22,0),p(8.68,-4),p(8.68,w-4),p(3.22,w),c);
    };
    stripe(-26,1,white); stripe(-24.15,5.75,orange); stripe(-17.52,.97,white);
    stripe(38,.95,white); stripe(39.84,2.2,orange);
    for (const z of [-21,-8,0,8,32,44,53,63]) {
      const x = z>48?13.69-(z-48)*.032:13.66;
      equipment.box(x*s,7.7,z,.15,.42,1.55,boot);
      fine.box(x*s,7.98,z,.19,.1,1.66,plate);
      fine.box(x*s,7.46,z,.19,.076,1.64,steel);
      for(const t of sides)fine.box((x+.06)*s,7.71,z+t*.73,.09,.43,.091,hull);
      for(const t of [-1,0,1])fine.box((x+.073)*s,7.71,z+t*.39,.06,.39,.068,steel);
    }
    for (const z of [-54,-46,44,51,72]) {
      const x = (z===-54 ? 10.1 : z===72 ? 10.8 : 11.4)*s;
      equipment.box(x,9.34,z,1.04,.28,1.88,boot);
      for (const a of sides){
        equipment.pipe(x,9.45,z+a*.53,.28,.59,steel,.36,10);
        lathe(x,10.04,z+a*.53,[[-.17,.34],[-.07,.415,dark],[0,.41,plate],[.025,.28,steel],[0,.17,dark]],10);
      }
    }
    // Long recessed service bays, with grilles at each end.
    box(13.53*s,5.8,19,.27,3.6,12,boot);
    box(13.68*s,5.7,19,.12,2.78,10.9,0x30404a);
    for (let j=0; j<8; j++) equipment.box(13.77*s,4.51+j*.34,19,.14,.11,10.78,steel);
    for (const z of [13.6,17.2,20.8,24.4]) equipment.box(13.85*s,5.71,z,.16,2.94,.17,dark);
    for(const t of sides)equipment.box(13.76*s,5.74+t*1.54,19,.31,.15,11.68,plate);
    // High-vis chevrons run along the lintel. Paint them onto one side
    // instead of wrapping each stripe on a separate block.
    const bay=(y,z,depth)=>[depth*s,y,z];
    for(let j=0;j<12;j++){
      const a=13.35+j*.98,b=a+.51,lean=j<6?.22:-.22;
      fine.quad(bay(7.39,a,13.87),bay(7.39,b,13.87),bay(7.64,b+lean,13.87),bay(7.64,a+lean,13.87),j%2?dark:yellow);
    }
    for(const z of [15.4,19,22.6])for(let i=0;i<8;i++){
      const y=4.57+i*.34;
      fine.quad(bay(y,z-1.69,13.87),bay(y,z+1.69,13.87),bay(y+.055,z+1.69,13.84),bay(y+.055,z-1.69,13.84),plate);
      // Angled return blades reveal the dark gaps when viewed from above.
      fine.quad(bay(y+.055,z-1.69,13.84),bay(y+.055,z+1.69,13.84),
        bay(y+.17,z+1.69,13.75),bay(y+.17,z-1.69,13.75),hull);
    }
    for(const [z0,z1,x] of [[-35,-5,12.2],[-2,12,10.6],[17,43,11.8]]) {
      main.apron([s*x,9.24,z0],[s*x,9.24,z1],[s*13.53,9.24,z1],[s*13.53,9.24,z0],deck);
    }
    // Narrow nonskid escape route outboard of the life raft cradles.
    const walk=(x,z,h=0)=>[s*x,9.262+h,z];
    for(let j=0;j<15;j++){
      const z=-31+j*5;
      equipment.quad(walk(12.79,z),walk(13.47,z),walk(13.47,z+4.91),walk(12.79,z+4.91),0x28343b);
      for(const x of [12.81,13.38])
        fine.quad(walk(x,z,.01),walk(x+.063,z,.01),walk(x+.063,z+4.88,.01),walk(x,z+4.88,.01),0xc4c1aa);
      for(const t of sides){
        const x=13.13+.22*t;
        fine.quad(walk(x,z+1.9,.012),walk(13.13,z+2.19,.012),
          walk(13.13,z+2.39,.012),walk(x,z+2.1,.012),yellow);
      }
    }
  }
  box(0,5.22,82.04,13.6,5.9,.26,dark);
  box(0,5.18,82.22,12.5,4.7,.16,hull);
  for (let j=0; j<11; j++) equipment.box(0,3.18+j*.4,82.3,12.42,.11,.14,dark);
  railing([-9.4,9.2,81.89],[9.4,9.2,81.89]);
  for(const s of sides){
    // Hydraulic dogs lock both leaves of the stern ramp. The pintles
    // span its lower sill, leaving clear space for the outboard ladders.
    equipment.box(.075*s,5.18,82.42,.14,4.71,.16,steel);
    equipment.beam([.18*s,3.02,82.42],[6*s,7.39,82.42],.17,hull);
    for(const z of [3.64,5.17,6.69]){
      fine.box(6.17*s,z,82.4,.44,.75,.27,boot);
      fine.box(6.42*s,z,82.6,1.01,.21,.17,steel);
      fine.box(6.82*s,z,82.63,.19,.36,.26,yellow);
    }
    for(const x of [1.55,4.87]){
      fine.box(s*x,2.71,82.29,1.45,.82,.38,hull);
      fine.box(s*x,2.71,82.51,1.68,.39,.36,dark);
      for(const t of sides)fine.box(s*x+t*.59,2.71,82.51,.23,.51,.45,plate);
    }
    for(let i=0;i<5;i++)equipment.box(6.5*s,3.22+i*.96,82.22,.32,.54,.25,orange);
    for(let i=0;i<8;i++)fine.box(8*s,4.3+i*.61,82.15,1.02,.095,.29,silver);
    for(const t of sides)fine.box(8*s+t*.5,6.52,82.21,.1,5.6,.15,steel);
  }
  // Anchor windlass, chains and forward fairlead.
  pipe(0,10.69,-82,.94,1.2,dark);
  for (const s of sides) {
    pipe(s*3.45,9.7,-73,1.33,.31,dark);
    pipe(s*3.45,9.86,-73,.89,1.25,steel,1);
    const x=s*3.45;
    lathe(x,11.11,-73,[[-.93,.96],[-.84,1.21,dark],[-.7,1.22,steel],[-.66,1,plate],
      [-.27,1,boot],[-.24,1.22,steel],[-.07,1.24,hull],[.03,1.1,silver],[.03,.55,hull],[.18,.44,steel]],18);
    fine.pipe(x,11.12,-73,.45,.21,dark,.4);
    for(let i=0;i<8;i++)fine.pipe(x+.86*cos(i*tau/8),11.14,-73+.86*sin(i*tau/8),.072,.07,silver,.07,6);
    for(const end of [[s*.83,11.22,-82],[s*3.4,9.68,-66]]){
      const start=V(x,10.68,-73),delta=V(...end).sub(start);
      equipment.beam(start.toArray(),end,.16,boot);
      const links=Math.ceil(delta.length()/.32);
      const rotation=new T.Quaternion().setFromUnitVectors(V(0,0,1),delta.normalize());
      for(let i=3;i<links;i++){
        const center=start.clone().lerp(V(...end),i/links);
        fine.box(...center.toArray(),i%2?.32:.125,i%2?.14:.31,.19,i%5===0?steel:deck,rotation);
      }
    }
  }
  box(0,9.92,-61,10,1.51,8,dark);
  for (const s of sides) {
    box(2.42*s,10.75,-61,4.48,.24,7.37,plate);
    for (let i=0; i<5; ++i) fine.box(2.42*s,10.93,-64+i*1.5,4.2,.12,.18,steel);
    for(let j=0;j<6;j++){
      const z=-64.25+j*1.29;
      fine.box(4.81*s,10.69,z,.35,.29,.51,hull);
      fine.box(4.71*s,10.86,z,.54,.08,.18,yellow);
      fine.box(.31*s,10.91,z,.24,.16,.34,dark);
    }
    // Mooring reels on the forecastle, carried in two saddle plates.
    const x=s*6.9;
    equipment.box(x,9.68,-60,2.54,.37,2.87,dark);
    for(const t of sides){
      equipment.box(x,10.13,-60+t*1.28,1.13,1.4,.16,steel);
      fine.box(x,10.81,-60+t*1.28,.49,.26,.24,plate);
    }
    equipment.lathe(x,10.89,-60,[[-1.36,.19],[-1.1,.19,steel],[-1.1,1,hull],[-1,1,silver],
      [-1,.79,boot],[1,.79,0x766855],[1,1,dark],[1.1,1,silver],[1.1,.19,hull],[1.36,.19,steel]],16,axial);
    for(let j=0;j<12;j++)lathe(x,10.89,-60.92+j/6,[[-.066,.78],[0,.84,0xb1a38a],[.066,.78,0x907d67]],12,axial);
  }
  const dome = new T.IcosahedronGeometry(1,3);
  function radome(x,y,z,r) {
    const color=y===23?steel:deck;
    const shadow=(i,k)=>[x+k*r*sin(i*tau/18),y+.056,z+k*r*cos(i*tau/18)];
    for(let i=0;i<18;i++) main.apron(shadow(i,1.085),shadow(i+1,1.085),
          shadow(i+1,1.27),shadow(i,1.27),color);
    pipe(x,y,z,1.1*r,.29*r,dark,r,16);
    pipe(x,y+.26*r,z,.97*r,.37*r,silver,.93*r,16);
    // Individual composite panels with a rebated seam. Contract the face
    // about its centroid before lifting it off the common geodesic shell.
    const vertices=dome.attributes.position;
    const shades=[white,0xecebe5,0xe3e4df,0xeeeae1,0xe8e8e2];
    for(let i=0;i<vertices.count;i+=3){
      const points=[0,1,2].map(j=>V().fromBufferAttribute(vertices,i+j));
      // Omit the lower shell hidden inside the plinth.
      if(points.every(p=>p.y<-.44))continue;
      main.quad(...points.map(p=>[x+r*p.x,y+r*(.99+1.04*p.y),z+r*p.z]),null,0xd8dcd9);
      const center=V().add(points[0]).add(points[1]).add(points[2]).multiplyScalar(1/3);
      if(center.y<-.19)continue;
      const facet=(inset,scale)=>points.map(p=>{
        const q=p.clone().lerp(center,inset).multiplyScalar(scale*r);
        return [x+q.x,y+.99*r+q.y*1.04,z+q.z];
      });
      const lower=facet(.016,1.001),upper=facet(.052,1.007);
      fine.quad(...upper,null,shades[(i/3)%shades.length]);
      for(let j=0;j<3;j++){
        const k=(j+1)%3;
        fine.quad(lower[j],lower[k],upper[k],upper[j],j===1?0xced3ce:0xdedfd7);
      }
    }
    pipe(x,y+.71*r,z,.994*r,.13*r,steel,1.01*r,18);
    fine.pipe(x,y+r,z,1.019*r,.022*r,silver,1.019*r,24);
    equipment.pipe(x,y+.46*r,z,.98*r,.069*r,orange,.98*r,16);
    lathe(x,y,z,[[.09*r,1.08*r],[.15*r,1.11*r,hull],[.22*r,1.1*r,plate],[.27*r,r,steel]],24);
    for(let j=0;j<16;j++){
      const a=tau*j/16;
      fine.box(x+r*1.029*sin(a),y+.315*r,z+r*1.029*cos(a),r*.073,r*.24,r*.071,steel,
        new T.Quaternion().setFromAxisAngle(up,a));
      // Pressure equalisation vents sit between alternate retaining feet.
      if(j%2)continue;
      const angle=a+tau/32,turn=new T.Quaternion().setFromAxisAngle(up,angle);
      const port=(h,d,w,b,l,c)=>fine.box(x+r*d*sin(angle),y+r*h,z+r*d*cos(angle),
        r*w,r*b,r*l,c,turn);
      port(.36,.96,.226,.156,.065,dark);
      for(let k=-1;k<=1;k++)port(.36+.046*k,1,.206,.016,.03,plate);
      port(.443,.983,.25,.021,.107,hull);
    }
  }
  radome(0,9.2,-48,5.78);
  // Survey launches sit on chocks beside the forward radome. Keep the
  // hulls, orange flotation collars and main davits legible from above.
  for(const s of sides){
    const x=9.08*s,z=-48.6;
    box(x,9.32,z,3.62,.2,9.5,0x232b30);
    for(const t of sides){
      const aft=z+t*2.83;
      box(x,9.59,aft,2.93,.55,.44,steel);
      const heel=[s*7.3,9.36,aft],elbow=[s*7.19,12.88,aft],head=[x,13.45,aft];
      beam(heel,elbow,.27,hull);
      beam(elbow,head,.25,silver);
      fine.beam([s*7.22,12.04,aft],head,.12,steel);
      fine.beam(head,[x,11.87,aft],.056,boot);
      for(const u of sides)fine.beam([x,11.87,aft],[x+1.27*u,11.13,aft],.047,dark);
    }
    stack(x,z,[[9.74,.72,3.46,.46],[10.45,1.49,4.12,.91,boot],
               [10.96,1.55,4.18,.96,0xce4316],[11.13,1.41,4.07,.97,orange]],orange);
    stack(x,z,[[11.13,1.12,3.56,.72],[11.15,1.12,3.56,.72,hull]],dark);
    equipment.box(x,11.55,z-.9,1.18,.79,1.44,plate);
    equipment.box(x,12.07,z-1.47,1.28,.42,.25,glass);
    equipment.box(x,11.53,z+3.97,.94,.91,.92,boot);
    for(let j=0;j<3;j++)equipment.box(x,11.3,z+.46+1.02*j,2.11,.26,.42,steel);
    for(const t of sides){
      const rail=x+t*1.46;
      fine.beam([rail,11.18,z-2.79],[rail,11.18,z+2.79],.056,dark);
      for(let j=-2;j<=2;j++){
        fine.box(rail,11.085,z+j*1.23,.26,.25,.19,j===0?white:dark);
        if(j>=0)fine.box(x+t*.78,11.43,z+.46+j*1.02,.11,.13,.41,silver);
      }
      fine.box(x+t*.39,11.96,z+3.91,.12,.073,.68,hull);
      fine.beam([x+t*.63,11.15,z-1.78],[x+t*.63,12.3,z-1.49],.067,silver);
      for(const j of [-1,1])fine.box(x+t*.41,11.98,z-.9+j*.11,.24,.12,.16,dark);
    }
    fine.box(x,12.31,z-1.47,1.37,.062,.31,silver);
    fine.box(x,12,z+3.99,.5,.06,.36,orange);
  }
  // Bridge, side lookout galleries and a canted glazed strip.
  stack(0,-20,[[9.2,12.3,18,3],[10.1,11.87,17.62,3,dark],[16.34,10,15.5,3,steel],
               [16.72,10.14,15.65,3,plate],[17,9.85,15.37,3,dark]],deck);
  stack(0,-23,[[17,9.6,11.7,2.6],[19.5,9,11,2.6,plate],[19.93,9.1,11.06,2.6,hull],
               [22.46,9.94,11.87,2.6,glass],[23.02,10.38,12.31,2.6,silver]],steel);
  // Bronze seals, sky reflection and a low wiper on each sloping pane.
  function glazing(point,n){
    for(let j=0;j<n;j++){
      const p=(u,v)=>point((j+u)/n,v);
      const stripe=(a,b,c,d,color)=>equipment.quad(p(a,c),p(b,c),p(b,d),p(a,d),color);
      stripe(.038,.962,.053,.34,0x173443);
      stripe(.038,.962,.34,.83,j%3===1?0x305365:0x2a4b5b);
      stripe(.038,.962,.83,.89,0x426570);
      stripe(.038,.962,.89,.965,0x182e37);
      // The roof visor shades the top seal. A slim triangular glint
      // interrupts the reflected horizon where the glass is laminated.
      const glassPoint=(u,v)=>{
        const [x,y,z]=p(u,v);
        return [x,y-.054,z];
      };
      fine.quad(glassPoint(.06,.37),glassPoint(.72,.78),glassPoint(.86,.78),null,0x395e6e);
      equipment.beam(p(0,-.01),p(0,1.02),.125,steel);
      fine.beam(p(.022,.03),p(.98,.03),.096,plate);
      fine.beam(p(.02,.98),p(.98,.98),.12,dark);
      fine.beam(p(.17,.03),p(.57,.48),.05,boot);
      fine.beam(p(.57,.19),p(.57,.76),.064,boot);
    }
    equipment.beam(point(1,-.01),point(1,1.02),.125,steel);
  }
  for(const t of sides){
    glazing((u,v)=>[(2*u-1)*(6.5+.84*v),19.93+2.53*v,-23+t*(11.09+.81*v)],9);
    for(const s of sides)glazing((u,v)=>[s*(6.52+.84*v+2.6*u),19.93+2.53*v,-23+t*(11.08+.81*v-2.6*u)],2);
  }
  for (const s of sides) {
    glazing((u,v)=>[s*(9.13+.84*v),19.93+2.53*v,-23+(2*u-1)*(8.46+.81*v)],9);
    box(s*10.47,18.18,-27,3.69,1.34,7.85,hull);
    box(s*10.47,18.94,-27,3.78,.23,8.06,silver);
    equipment.box(s*11.17,19.07,-27,2.19,.045,7.81,deck);
    railing([s*12.26,19.05,-30.92],[s*12.26,19.05,-23.08]);
    // Outboard coloured lens with an inboard screen and aft cutoff.
    fine.box(s*12.04,19.36,-27,.12,.65,.73,dark);
    fine.box(s*12.21,19.36,-26.68,.45,.65,.09,hull);
    fine.box(s*12.21,19.34,-27,.29,.38,.46,s<0?0xe6351f:0x1ca077);
    fine.box(s*12.23,19.6,-27,.51,.084,.72,plate);
    for(const z of [-30.92,-23.08])railing([s*10,19.05,z],[s*12.19,19.05,z]);
    // Stabilized searchlight on each bridge wing.
    const lamp=s*11.08;
    fine.pipe(lamp,19.08,-29,.66,.72,hull,.31);
    fine.pipe(lamp,19.8,-29,.56,.14,plate);
    for(const t of sides)fine.box(lamp+t*.54,20.24,-29,.12,.85,.29,steel);
    lathe(lamp,20.62,-29,[[-.56,.29],[-.58,.49,silver],[-.44,.53,steel],[-.39,.54,dark],
      [-.3,.49,silver],[.28,.48,plate],[.46,.24,hull]],16,axial);
    fine.box(lamp,20.62,-29.53,.64,.64,.04,0xacc5c3);
    fine.box(lamp,20.62,-28.55,.36,.36,.095,dark);
    radome(s*6.3,23,-28.5,2.22);
    equipment.pipe(s*8.12,23,-22,.28,1,white);
    equipment.pipe(s*8.12,24,-22,.108,7.63,dark,.038,6);
    railing([s*10.04,23.02,-32.61],[s*10.04,23.02,-13.4]);
    railing([s*7.52,23.02,-35.05],[s*.12,23.02,-35.05]);
    for(const t of sides){
      const z=-22+t*2.1;
      equipment.stack(s*7.58,z,[[23,1.17,1.13,.23],[23.2,1.09,1.05,.23,dark],
        [23.72,1,1,.23,steel],[23.8,.95,.95,.22,silver]],hull);
      for(let j=-3;j<=3;j++)fine.box(s*7.58,23.86,z+j*.25,1.66,.14,.105,plate);
    }
    for (let j=0; j<8; j++) {
      const z=-31.1+j*3.15;
      equipment.box(s*10.95,14.09,z,.45,1.35,2.12,glass);
      equipment.box(s*10.8,14.86,z,.51,.18,2.28,silver);
      fine.box(s*11.22,13.46,z,.17,.1,2.22,steel);
      for(const a of [-1,0,1])fine.box(s*11.18,14.09,z+a, .1,1.27,.084,hull);
      fine.box(s*11.18,14.48,z,.06,.25,1.92,0x315666);
    }
    // Access doors and a narrow service ladder to the bridge roof.
    const doorRot=new T.Quaternion().setFromAxisAngle(V(0,0,1),.293*s);
    for(const z of [-28,-10]){
      equipment.box(s*11.63,11.72,z,.15,2.79,1.66,dark,doorRot);
      equipment.box(s*11.74,11.75,z,.13,2.49,1.39,plate,doorRot);
      fine.box(s*11.71,12.39,z,.12,.5,.79,glass,doorRot);
      for(const a of sides){
        fine.box(s*(11.84-.226*a),11.75+.75*a,z-.68,.16,.28,.18,steel,doorRot);
        fine.box(s*(11.84-.226*a),11.75+.75*a,z+.58,.16,.12,.35,dark,doorRot);
      }
      fine.box(s*11.91,11.55,z,.13,.15,.45,yellow,doorRot);
    }
    for(const a of sides) fine.beam([s*12.47,9.39,-15+a*.51],[s*10.1,17.96,-15+a*.51],.127,silver);
    for(let i=0; i<17; ++i) fine.box(s*(12.31-i*.124),10+i*.455,-15,.12,.11,.99,steel);
    for (const z of [-31,-19,-6,28,40]) {
      const x=s*12.1;
      equipment.box(x,9.54,z,1.18,.67,5.05,dark);
      for (let j=-1; j<=1; j++){
        const mid=z+j*1.64;
        equipment.pipe(x,9.84,mid,.56,1.04,plate,.56,7);
        lathe(x,9.83,mid,[[0,.54],[.09,.65,hull],[.24,.67,silver],[.47,.67,white],
          [.48,.693,steel],[.56,.693,dark],[.57,.67,silver],[.88,.67,white],
          [1,.59,silver],[1.07,.42,white],[1.07,.21,plate]],12);
        fine.pipe(x,10.89,mid,.224,.04,orange,.18,8);
        for(const a of sides){
          fine.box(x+.55*a,9.85,mid,.13,.42,1.35,steel);
          fine.box(x,10.92,mid+.36*a,1.08,.085,.085,hull);
        }
      }
    }
  }
  // Raised inspection hatches with sloped coamings, split grates and
  // recessed lifting bars. The same castings fit both instrument rooms.
  function hatch(x,y,z){
    equipment.stack(x,z,[[y-.03,1.46,1.31,.26],[y+.16,1.32,1.17,.22,dark],
      [y+.26,1.31,1.16,.22,silver]],hull);
    for(const s of sides){
      const a=x+s*.61;
      equipment.box(a,y+.267,z,1.08,.033,1.87,boot);
      for(let j=-4;j<=4;j++){
        const b=z+j*.2;
        fine.quad([a-.49,y+.29,b-.077],[a+.49,y+.29,b-.077],
          [a+.49,y+.39,b+.078],[a-.49,y+.39,b+.078],steel);
      }
      for(const t of sides){
        fine.box(x+s*1.31,y+.23,z+t*.63,.27,.19,.31,plate);
        fine.box(x+s*1.31,y+.32,z+t*.63,.09,.08,.38,dark);
        fine.box(a,y+.29,z+t*1.05,.62,.053,.12,yellow);
      }
    }
  }
  for(const s of sides){
    hatch(s*1.86,23.02,-31.36);
    hatch(s*6.17,15.52,40.45);
    // Covered cable tray from the aft receivers to the mast foot.
    equipment.box(s*8.54,15.63,40.11,1.98,.22,.72,dark);
    for(let j=-1;j<=1;j++)fine.box(s*8.54,15.76,40.11+.205*j,1.97,.09,.15,steel);
    for(const k of [7.82,8.55,9.16])fine.box(s*k,15.8,40.11,.093,.17,.78,plate);
  }
  // Faceted signal mast, banded array faces, side lobes and aerials.
  stack(0,-18,[[23,5.77,6.5,1.64],[24,5.49,6.2,1.64,dark],[30.8,4.29,5.1,1.64,plate],
               [31.75,4.15,4.94,1.64,orange],[35.2,3.7,4.4,1.64,steel],[35.7,4.03,4.73,1.64,silver]],hull);
  for (const s of sides) {
    const q = new T.Quaternion().setFromAxisAngle(V(0,0,1),s*.17);
    box(s*4.99,27.43,-18,.49,5.18,6.94,dark,q);
    box(s*5.24,27.48,-18,.16,4.58,6.39,0x546a70,q);
    for (let j=0; j<6; j++) fine.box(s*5.36,27.5,-18+(j-2.5)*.914,.05,4.45,.084,dark,q);
    for(let j=-3;j<=3;j++){
      const z=-18+j*.914;
      for(let k=-2;k<=2;k++){
        const y=k*.864;
        // Flush receiver tiles. Resolve the stepped surrounds, contacts
        // and latch slots on the exposed plane only.
        const face=(u,v,d)=>[s*(5.38+d-.17166*(y+v)),27.5+y+v,z+u];
        const tile=(u,v,w,h,d,c)=>fine.quad(face(u-w,v-h,d),face(u+w,v-h,d),
          face(u+w,v+h,d),face(u-w,v+h,d),c);
        tile(0,0,.383,.4,0,(j+k)%3?0x405661:0x485d65);
        tile(0,-.03,.322,.284,.012,0x263c47);
        tile(0,-.035,.28,.234,.021,0x384f59);
        tile(0,.313,.31,.033,.026,0x758b8e);
        for(const t of sides){
          tile(t*.157,-.03,.087,.149,.034,0x526b74);
          tile(t*.314,-.332,.034,.026,.021,silver);
        }
      }
    }
    for(const t of sides){
      fine.box(s*5.31,27.48,-18+t*3.27,.25,4.79,.15,plate,q);
      fine.box(s*(5.31-t*.395),27.48+t*2.31,-18,.26,.11,6.45,steel,q);
    }
    beam([s*3,32,-17],[s*9.4,35.27,-17],.25,hull);
    box(s*6.02,35.27,-17,7.62,.54,1.29,plate);
    pipe(s*8.36,35.52,-17,.56,2.3,silver,.39,8);
    equipment.pipe(s*8.36,37.82,-17,.11,5.29,boot,.06,6);
    for(let j=0;j<5;j++){
      const x=s*(4.68+j*.88);
      fine.box(x,35.58,-17,.22,.21,1.42,hull);
      fine.beam([x,35.09,-17],[x,32+(Math.abs(x)-3)*3.27/6.4,-17],.087,steel);
    }
    equipment.pipe(s*6.66,35.5,-17,.36,1.1,hull,.24);
    equipment.pipe(s*6.66,36.6,-17,.29,1.46,white,.22);
    fine.pipe(s*6.66,37.64,-17,.268,.14,orange);
    fine.beam([s*9.42,35.6,-17],[s*9.35,18.95,-27],.053,dark);
    fine.beam([s*9.42,35.6,-17],[s*10,15,35],.059,dark);
  }
  const inset=new T.Quaternion().setFromAxisAngle(V(1),.166);
  box(0,27.32,-23.88,5.91,5.09,.53,dark,inset);
  // Bond the forward receivers and their horizontal slots to the same
  // rake as the weather shield, including the top and bottom seals.
  for(let j=0;j<6;j++){
    const x=(j-2.5)*.9;
    equipment.box(x,27.32,-24.19,.78,4.48,.12,0x46575e,inset);
    const face=(u,v,d)=>[x+u,27.32+v*cos(.166)+d*sin(.166),-24.19+v*sin(.166)-d*cos(.166)];
    for(let k=-3;k<=3;k++){
      const stripe=(a,b,w,d,c)=>fine.quad(face(-w,a,d),face(w,a,d),face(w,b,d),face(-w,b,d),c);
      const y=k*.63;
      stripe(y-.28,y+.28,.35,.073,0x293d47);
      for(const t of sides)stripe(y+.12*t-.05,y+.12*t+.05,.27,.082,0x657f86);
      stripe(y+.25,y+.28,.35,.084,silver);
    }
  }
  pipe(0,35.67,-18,2.4,2.73,dark,1.43);
  // The array conceals a hollow coupling. Its broken rim and copper
  // contacts stay with the bow when the scanner is lost.
  main.lathe(0,37.8,-18,[[0,1.23],[.84,1.23,plate],[.84,.86,hull],
    [.64,.86,dark],[.64,.035,boot]],16);
  for(let i=0;i<16;i++){
    const rim=(j,r,h)=>[r*cos(j*tau/16),h,-18+r*sin(j*tau/16)];
    const lip=j=>rim(j,.83,38.88+.16*sin(j*tau*5/16));
    quad(rim(i,.85,38.61),rim(i+1,.85,38.61),lip(i+1),lip(i),i%3?steel:dark);
    if(i%2===0)beam(rim(i,.57,38.42),rim(i+.52,.49,39.06+.1*sin(i)),.105,0xb27447);
  }
  lathe(0,38,-18,[[-.42,1.57],[-.29,1.88,steel],[.21,1.87,hull],[.35,1.51,plate],
    [.35,1.28,dark],[.65,1.28,steel],[.72,1.62,plate],[.96,1.62,dark],[.99,1.22,steel]],24);
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    fine.beam([2.43*cos(a),35.72,-18+2.43*sin(a)],[1.65*cos(a),37.79,-18+1.65*sin(a)],.13,steel);
  }
  // Raked engine cowls, recessed louvers and soot-black pipes.
  stack(0,5,[[9.2,10.68,9,2.1],[10.24,10.26,8.65,2.1,boot],
             [15.37,8.96,7.57,2.1,hull],[15.97,9.03,7.6,2.1,plate]],deck);
  for (const s of sides) {
    stack(s*4.4,5,[[15.96,3.58,5.8,.86],[22.03,2.82,4,.8,plate],
                   [23.47,2.71,3.78,.68,orange],[25,2.5,3.58,.68,boot]],dark);
    for (const k of sides) {
      const x=s*4.4,z=5+k*1.64;
      main.lathe(x,25,z,[[0,1.54],[.21,1.46,hull],[.79,1.46,steel],[.92,1.41,plate],[.92,1.24,dark],
        [.65,1.24,0x282828],[.01,1.16,0x0f1113]],20);
      fine.ring(x,25.025,z,1.2,1.18,0x101316,20);
      lathe(x,25,z,[[.16,1.45],[.25,1.55,steel],[.42,1.55,dark],[.46,1.44,plate]],20);
      for(let i=0;i<12;i++){
        const a=tau*i/12;
        fine.box(x+1.481*sin(a),25.48,z+1.481*cos(a),.13,.24,.125,hull,
          new T.Quaternion().setFromAxisAngle(up,a));
      }
      for(let i=-3;i<=3;i++){
        const span=Math.sqrt(1.23**2-(.31*i)**2);
        fine.box(x+.31*i,25.36,z,.066,.16,2*span,dark);
        fine.box(x,25.49,z+.31*i,2*span,.14,.067,0x393737);
      }
      fine.beam([s*7.84,16.37,5+3.09*k],[s*7.06,22,5+3.09*k],.18,steel);
      fine.beam([s*9.98,11.52,5+5.24*k],[s*9.14,15,5+5.24*k],.21,plate);
    }
    for (const [x,y,step,span,count] of [[9.99,11.72,.147,10.19,6],[7.89,17.02,.073,6.72,4]]){
      for(let i=0;i<count;i++){
        equipment.box(s*(x-step*i),y+i*.58,5,.27,.39,span,dark);
        fine.box(s*(x+.131-step*i),y+i*.58+.18,5,.21,.093,span,steel);
        fine.box(s*(x+.125-step*i),y+i*.58-.15,5,.13,.058,span,hull);
      }
      for(let i=-2;i<=2;i++){
        const z=5+i*span/5;
        fine.beam([s*(x+.21),y-.21,z],[s*(x+.21-step*(count-1)),y+.21+.58*(count-1),z],.13,hull);
      }
    }
  }
  // Aft tracking station with twin white geodesic covers.
  stack(0,30,[[9.2,11.91,14.6,2],[12,11,14,2,hull],[15.1,10.62,13.7,2,steel],
              [15.52,10.82,13.88,2,plate]],deck);
  for (const s of sides) {
    radome(s*5.46,15.48,33,4.76);
    stack(s*6.51,21,[[15.49,3,3.35,.5],[18.7,2.68,3.03,.5,hull]],plate);
    // Two ducted fans beneath the cooling grid.
    for(const t of sides){
      const x=s*6.51,z=21+t*1.45;
      equipment.pipe(x,18.7,z,1.29,.085,boot,1.29,20);
      lathe(x,18.76,z,[[0,1.31],[.15,1.35,hull],[.25,1.27,silver],[.25,1.16,steel],[.02,1.16,dark]],20);
      fine.pipe(x,18.77,z,.34,.19,plate,.27);
      for(let j=0;j<9;j++){
        const a=tau*j/9;
        const vane=(r,u,h)=>[x+r*cos(a+u),18.81+h,z+r*sin(a+u)];
        fine.quad(vane(.3,0,0),vane(1.14,.17,.02),vane(1.14,.51,.11),vane(.3,.53,.08),steel);
      }
      for(let j=1;j<=4;j++)fine.ring(x,19.017,z,.238*j,.037,hull,20);
      for(let j=0;j<3;j++){
        const a=tau*j/6;
        fine.beam([x+1.23*cos(a),19.044,z+1.23*sin(a)],[x-1.23*cos(a),19.044,z-1.23*sin(a)],.07,steel);
      }
    }
    for(const t of sides)fine.box(s*6.51+t*1.89,18.78,21,.36,.24,5.24,hull);
    railing([s*10.63,15.51,17.81],[s*10.63,15.51,41.39]);
    beam([s*9.47,15.2,40],[s*9.47,23.05,40],.28,plate);
    equipment.pipe(s*9.47,23.05,40,.135,6.2,boot,.045,6);
    for (let i=0; i<4; i++){
      const z=21+i*4;
      equipment.box(s*10.99,13.88,z,.41,.9,2.65,dark);
      for(let j=-2;j<=2;j++)fine.box(s*11.212,13.88+.16*j,z,.11,.062,2.54,steel);
      for(const t of sides)fine.box(s*11.2,13.88,z+t*1.31,.17,.98,.09,plate);
    }
  }
  pipe(0,15.41,21,2.1,10.9,plate,.86);
  box(0,24.75,21,7.3,.41,1.25,dark);
  pipe(0,26.3,21,.46,6.65,dark,.25);
  // Roller door and work lights on the recovery-deck bulkhead.
  const tilt=new T.Quaternion().setFromAxisAngle(V(1),-.134);
  box(0,12.08,44.34,13.1,5.56,.5,dark,tilt);
  box(0,11.98,44.63,11.73,4.93,.18,steel,tilt);
  for(let j=0;j<11;j++)fine.box(0,9.81+j*.418,45-j*.057,11.68,.079,.097,hull);
  for(const s of sides) {
    box(s*6.24,12.12,44.63,.27,5.29,.16,orange,tilt);
    equipment.box(s*4.71,15.22,44.16,2.87,.42,.72,dark);
    equipment.box(s*4.71,15.21,44.58,2.44,.21,.22,white);
  }
  for (const s of sides) {
    fine.pipe(s*3.34,24.91,21,.11,4.4,silver,.07,6);
    fine.beam([s*3.47,24.85,21],[0,30,21],.12,steel);
  }
  for (let i=0; i<3; i++) equipment.box(0,29.43+i*1.03,21,4.6-i,.14,.17,silver);
  // Recovery deck, contrasting centreline and hold-down grid.
  box(0,9.28,62.5,22.5,.17,30.6,0x354147);
  // Individual nonskid panels. Narrow gaps reveal the steel underneath.
  for(let i=0;i<8;i++)for(let j=0;j<12;j++){
    const x=-11.21+2.8*i,z=47.3+2.53*j;
    const p=(u,v)=>[x+u,9.376,z+v];
    equipment.quad(p(0,0),p(2.76,0),p(2.76,2.49),p(0,2.49),
      [0x3d484e,0x404a50,0x3b464d,0x424d53][(j*7+i*5+i*j)%4]);
  }
  ring(0,9.393,62,9.78,.44,white);
  ring(0,9.407,62,6.77,.17,yellow);
  for (const s of sides) {
    box(s*10.75,9.405,62,.28,.07,29,white);
    box(s*7.91,9.414,48.18,5.62,.09,.39,orange);
    box(s*4.13,9.417,77.06,7.8,.09,.39,white);
    for (let i=0; i<6; i++){
      const x=s*10.13,z=49+i*5;
      fine.pipe(x,9.37,z,.27,.052,dark,.23,12);
      lathe(x,9.41,z,[[0,.24],[.08,.21,steel],[.085,.154,plate],[.14,.126,yellow]],12);
      fine.pipe(x,9.46,z,.145,.11,white,.112,8);
      for(const a of sides)fine.box(x,9.46,z+a*.25,.39,.13,.071,hull);
    }
    // Scupper gutters and deck-edge netting folded inside the rail.
    for(let i=0;i<16;i++){
      const z=46.96+i*1.86;
      fine.box(s*11.47,9.284,z,.36,.135,1.83,boot);
      for(let j=-3;j<=3;j++){
        const k=z+j*.26;
        fine.quad([s*11.295,9.4,k],[s*11.645,9.4,k],[s*11.645,9.4,k+.093],[s*11.295,9.4,k+.093],steel);
        fine.quad([s*11.295,9.4,k],[s*11.645,9.4,k],[s*11.645,9.34,k],[s*11.295,9.34,k],hull);
      }
      fine.box(s*11.74,9.29,z,.12,.18,1.85,hull);
      fine.beam([s*11.8,9.26,z-.77],[s*12.43,9.9,z-.77],.086,plate);
      if(i<15){
        fine.beam([s*12.43,9.9,z-.77],[s*12.43,9.9,z+1.09],.069,hull);
        // Cross-laced safety nets between the folding arms.
        const cord=(u,v)=>[s*(11.8+.63*u),9.26+.64*u,z-.77+v];
        for(let k=0;k<4;k++)for(const t of sides){
          const v=(k+.5)*.465,lo=v-t*.2325,hi=v+t*.2325;
          fine.quad(cord(0,lo-.019),cord(0,lo+.019),cord(1,hi+.019),cord(1,hi-.019),steel);
        }
      }
    }
    // Recessed sockets and striped safety zones around the recovery grid.
    for(let row=-3;row<=3;row++)for(let col=0;col<4;col++){
      const x=s*(1.22+col*2.34),z=62+row*3.56;
      if(Math.abs(Math.hypot(x,z-62)-9.6)<.51||Math.abs(Math.hypot(x,z-62)-6.68)<.32||
         (col<2&&row===0))continue;
      // The steel socket encloses the recess. Only its floor is visible.
      const floor=i=>[x+.13*cos(i*tau/8),9.387,z+.13*sin(i*tau/8)];
      for(let i=0;i<8;i++)fine.quad(floor(i),floor(i+1),[x,9.387,z],null,boot);
      lathe(x,9.389,z,[[0,.202],[.032,.181,hull],[.032,.13,plate],[0,.117,dark]],8);
      for(const a of sides)fine.beam([x-.11,9.406,z+a*.11],[x+.11,9.406,z-a*.11],.038,steel);
    }
    for(let j=0;j<6;j++){
      const x=s*(3.34+j*1.2);
      equipment.quad([x,9.39,48.58],[x+.52*s,9.39,48.58],[x+1.68*s,9.39,50.26],[x+1.16*s,9.39,50.26],yellow);
    }
  }
  for (let i=0; i<4; i++) box(0,9.4,72.86+i*1.31,.31,.08,.9,yellow);
  // Retractable towing eye and flush split covers behind the touchdown circle.
  for(const s of sides){
    const x=s*6.14;
    equipment.box(x,9.399,74.61,3.61,.04,2.41,boot);
    for(const t of sides){
      equipment.box(x+t*.885,9.426,74.61,1.7,.04,2.29,hull);
      for(const a of sides){
        fine.box(x+t*1.73,9.467,74.61+a*.77,.25,.094,.41,dark);
        fine.box(x+t*1.73,9.515,74.61+a*.77,.12,.06,.46,steel);
      }
      fine.box(x+t*.31,9.464,74.61,.24,.05,.72,boot);
      fine.box(x+t*.31,9.495,74.61,.07,.04,.66,silver);
    }
    fine.ring(x,9.46,75.31,.31,.07,yellow,16);
    fine.beam([x-.19,9.46,75.31],[x+.19,9.46,75.31],.095,steel);
  }
  for(const s of sides){
    for(let i=0;i<6;i++){
      const a=(i+.5)*tau/12;
      equipment.beam([s*8.41*sin(a),9.412,62+8.41*cos(a)],[s*9.27*sin(a),9.412,62+9.27*cos(a)],.093,white,.241);
    }
    for(let i=0;i<3;i++){
      const z=51.05-i*1.43;
      equipment.beam([s*1.29,9.433,z+.68],[0,9.433,z],.095,yellow,.25);
    }
  }
  const shape=main.finish(submerged,true);
  shape.setDrawRange(0,shape.userData.outerCount);
  return { shape, close: equipment.finish(fine) };
}

// Identification numbers are physical stencils. Local axes are chosen so
// the markings read correctly from either broadside and from astern.
function pennant(id) {
  const g = batch();
  function digits(point) {
    function bar(x1,z1,x2,z2) {
      // Leave a stencil bridge across each stroke, with bevelled ends.
      const horizontal=x2-x1>z2-z1, length=horizontal?x2-x1:z2-z1;
      const width=horizontal?z2-z1:x2-x1;
      const p=(u,v)=>horizontal?point(x1+u,z1+v):point(x1+v,z1+u);
      for(const t of sides){
        const edge=t<0?0:length,mid=(length+.086*t)/2,bevel=edge-t*.12;
        g.quad(p(mid,0),p(bevel,0),p(bevel,width),p(mid,width),white);
        g.quad(p(bevel,0),p(edge,.12),p(edge,width-.12),p(bevel,width),white);
      }
    }
    for (const [x,mask] of [[-1.94,'abcdef'],[1.94,id ? 'abdeg' : 'bc']]) {
      const l=x-1.53,r=x+1.53;
      if(mask.includes('a')) bar(l,-3.13,r,-2.46);
      if(mask.includes('d')) bar(l,2.46,r,3.13);
      if(mask.includes('e')) bar(l,-.335,r,.335);
      if(mask.includes('f')) bar(l,-2.45,l+.66,-.34);
      if(mask.includes('b')) bar(r-.66,-2.45,r,-.34);
      if(mask.includes('c')) bar(r-.66,.34,r,2.45);
      if(mask.includes('g')) bar(l,.34,l+.66,2.45);
    }
  }
  digits((x,z)=>[x,9.43,62+z]);
  for (const s of sides) digits((x,z)=>{
    const station=-36-s*x*.8, h=6-.68*z;
    const width=(13.1+(station+43)/24)*(.973+.027*(h-3.3)/5.37);
    return [s*(width+.055),h,station];
  });
  return g.finish();
}

function antenna() {
  const g=batch(),fine=batch();
  g.box(0,0,0,16.45,3.93,1.14,steel);
  for (const s of sides) {
    g.box(s*8.08,0,0,.41,4.1,1.36,orange);
    g.box(0,0,s*.62,15.4,3.53,.15,dark);
    for (let j=0; j<9; j++){
      const x=(j-4)*1.68;
      g.box(x,0,s*.706,1.53,3.08,.054,0x40545d);
      for(let k=-2;k<=2;k++){
        const y=k*.58;
        // Printed radiators share one dielectric face per bank. Flat
        // metalwork leaves triangle room for the actual patch layout.
        const foil=(u,v,w,h,d,c)=>{
          const p=(a,b)=>[x+u+a*w,y+v+b*h,s*d];
          fine.quad(p(-1,-1),p(1,-1),p(1,1),p(-1,1),c);
        };
        foil(0,0,.705,.26,.785,(j+k)%3?0x354952:0x41565e);
        foil(0,.211,.64,.018,.799,steel);
        for(const t of sides)foil(t*.639,0,.032,.061,.8,plate);
        for(let bank=-1;bank<=1;bank++){
          const u=bank*.39;
          foil(u,0,.177,.173,.797,0x1c3038);
          for(const a of sides)for(const b of sides)
            foil(u+a*.081,b*.079,.058,.054,.806,b===s?0x58737c:0x49626a);
        }
      }
      for(const t of sides)fine.box(x+t*.746,0,s*.759,.038,3.06,.064,steel);
    }
    g.box(0,-1.75,s*.72,15.31,.18,.15,silver);
  }
  g.pipe(0,1.96,0,.32,4.21,silver,.17,6);
  g.box(0,5.05,0,3.38,.14,.32,dark);
  // The return face carries the drive, two spars and an open truss.
  g.box(0,.06,1.01,2.4,2.69,.65,hull);
  for(let i=-4;i<=4;i++)fine.box(i*.225,.04,1.41,.085,2.37,.17,steel);
  for(const s of sides)fine.box(s*1.08,.04,1.42,.1,2.54,.19,silver);
  for (const s of sides){
    g.beam([0,-1.62,1.72],[s*7.98,-1.62,.92],.19,plate);
    g.beam([0,1.52,1.72],[s*7.98,1.52,.92],.19,plate);
    // Ribbed end caps and two armoured cable runs on the return face.
    for(const y of [-1.36,0,1.36]){
      fine.box(s*8.09,y,0,.42,.14,1.39,dark);
      for(const t of sides)fine.box(s*8.08,y,t*.707,.22,.07,.046,silver);
    }
    for(const t of sides){
      const y=t*1.08;
      fine.beam([s*1.12,y,1.28],[s*2.2,y,.97],.096,boot);
      fine.beam([s*2.2,y,.97],[s*7.62,y,.87],.096,boot);
      for(let k=0;k<4;k++){
        const x=2.45+k*1.56;
        fine.box(s*x,y,1-.018*x,.092,.25,.19,plate);
      }
    }
    for(const y of [-1.62,1.52]){
      for(const x of [.92,4,7.98]){
        fine.box(s*x,y,1.12-.05*x,.23,.24,1.22-.1*x,hull);
      }
    }
    for(let j=0;j<4;j++){
      const y=j%2?1.5:-1.5;
      fine.beam([2*j*s,y,1.72-.2*j],[2*(j+1)*s,-y,1.52-.2*j],.16,steel);
    }
    g.beam([s*1.7,1.93,0],[0,4.82,0],.076,steel);
  }
  return g.finish(fine);
}

function navigation() {
  const xyz=[], rgb=[], spec=[];
  function light(x,y,z,r,g,b,radius,flashes=0) {
    xyz.push(x,y,z); rgb.push(r,g,b); spec.push(radius,flashes);
  }
  light(-12.39,19.34,-27,1,.018,.008,1.06);
  light(12.39,19.34,-27,.018,1,.31,1.06);
  light(0,46.86,-18,1,.027,.01,1.43,1);
  light(0,33.39,21,1,.038,.015,.97,1);
  light(0,10.69,82,1,.87,.69,.82);
  light(0,12.03,-90,1,.87,.69,.75);
  for(const s of sides) for(let i=0;i<6;i++)light(s*10.69,9.61,49+i*5,.15,.64,1,.39);
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('tint',new T.Float32BufferAttribute(rgb,3));
  g.setAttribute('sizeBlink',new T.Float32BufferAttribute(spec,2));
  const uniforms = {flash:{value:0},brightness:{value:1},fog:{value:0}};
  const mat = new T.ShaderMaterial({uniforms,...lampBlend,
    vertexShader:`
      uniform float flash,brightness,fog;
      attribute vec3 tint;
      attribute vec2 sizeBlink;
      varying vec3 hue;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float d=length(mv.xyz);
        float strength=mix(1.,flash,sizeBlink.y)*brightness;
        hue=tint*strength*exp(-d*d*fog*fog)*min(1.,sizeBlink.x*1450./d);
        gl_PointSize=clamp(sizeBlink.x*1650./max(1.,-mv.z),3.8,37.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        float r=distance(gl_PointCoord,vec2(.5));
        gl_FragColor=vec4(hue*(1.33*exp(-170.*r*r)+.44*exp(-18.*r*r)),1.-smoothstep(.4,.5,r));
        #include <colorspace_fragment>
      }`});
  return new T.Points(g,mat);
}

// Spray, exhaust and the burning wreck share one instanced call. Advection
// is evaluated from mission time so a seek cannot leave a stale trail.
function exhaust(volume) {
  const n=34, spray=32, g = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(2,2);
  g.index = quad.index;
  g.setAttribute('position',quad.attributes.position);
  g.setAttribute('phase',new T.InstancedBufferAttribute(Float32Array.from({length:n+spray},(_,i)=>i<n?i/n:n-i-1),1));
  g.instanceCount=n+spray;
  const uniforms = {
    clock:{value:0}, age:{value:-1}, submerged:{value:0}, wind:{value:0}, fog:{value:0},
    smoke:{value:volume}, sunlight:{value:new T.Color()}, haze:{value:new T.Color()},
    sun:{value:V()}, origin:{value:V()}, aft:{value:V()},center:{value:V()},speed:{value:0}
  };
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute float phase;
      uniform float clock,age,wind,submerged,speed;
      uniform vec3 origin,aft,sun,center;
      varying vec3 local,light;
      varying float density,drift,range,heat;
      void main(){
        light=mat3(viewMatrix)*sun;
        vec3 side=vec3(aft.z,0.,-aft.x);
        if(phase<0.){
          // Staggered sheets curl away from the bow and churn the twin
          // screw streams. They stay at sea level while the hull rolls.
          float k=-phase-1.;
          bool bow=k<20.;
          float s=mod(k,2.)*2.-1.;
          float seed=k*7.761;
          float power=clamp(speed/6.,0.,1.5)*(1.-smoothstep(.02,.29,submerged));
          float leap=power*(.83+.28*sin(seed+clock*2.4)+.52*wind);
          float u=fract(clock*(bow?.54:.41)*(1.+.15*cos(seed))+k*.386);
          float height=u*(1.-u)*4.;
          float port=bow?3.4+u*(5.7+2.1*leap):5.+sin(seed)*(2.1+3.*u);
          float trail=bow?-84.+u*12.:81.+u*19.;
          vec3 p=center+side*(s*port)+aft*trail;
          p.y+=(bow?1.12:.67)*leap*height-.08;
          vec4 v=viewMatrix*vec4(p,1.);
          range=length(v.xyz);
          v.xy+=position.xy*(bow?vec2(2.38,1.64):vec2(3.2,1.25))*(.47+u)*(.55+.5*leap);
          local=vec3(position.xy,-1.);
          density=.58*power*height;
          drift=seed*.51+u*.34;
          heat=0.;
          gl_Position=projectionMatrix*v;
          return;
        }
        bool fire=age>=0.;
        float life=fire?11.2:5.1;
        float now=fire?age:clock;
        float u=fract(now/life+phase);
        float seconds=u*life;
        float seed=phase*211.;
        vec3 flow=vec3(-6.1,0.,-2.46)*(1.+wind*.78);
        vec3 p=origin+flow*seconds;
        // Integrate the same five-and-a-half-second coast as the hull.
        float end=min(5.5,age),start=clamp(age-seconds,0.,5.5);
        p+=aft*speed*(fire?(end-start)*(1.-(end+start)/11.):seconds);
        p.y+=(fire?10.3:3.4)*seconds;
        p+=vec3(sin(seed),sin(seed*3.1),cos(seed*2.3))*seconds*(fire?1.62:.82);
        if(!fire) p+=side*(sin(seed)>0.?4.3:-4.3);
        float radius=fire?(5.1+33.*pow(u,.83)):(2.3+11.6*u);
        vec4 v=viewMatrix*vec4(p,1.);
        range=length(v.xyz);
        v.xy+=position.xy*radius;
        float spin=sin(seed)*1.9+seconds*.37;
        local=vec3(mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*position.xy,phase);
        density=(fire?.68:.129)*(1.-smoothstep(.4,1.,u))*smoothstep(0.,.04,u);
        if(fire&&seconds>age)density=0.;
        if(fire)density*=smoothstep(0.,.44,age)*(1.-smoothstep(.52,1.,submerged));
        heat=fire?(1.-smoothstep(.14,1.64,seconds))*(1.-smoothstep(.15,.58,submerged)):0.;
        drift=seconds*.049+phase*4.31;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D smoke;
      uniform vec3 sunlight,haze;
      uniform float fog,age;
      varying vec3 local,light;
      varying float density,drift,range,heat;
      void main(){
        float r=dot(local.xy,local.xy);
        if(r>=1.||density<.001)discard;
        vec3 uvw=vec3(local.xy*.27,drift);
        vec3 e=texture(smoke,uvw).rgb;
        vec3 q=texture(smoke,uvw*2.84+.12*e).rgb;
        float lump=.66*e.r+.32*q.g+.21*e.b;
        bool spray=local.z<0.;
        float alpha=density*smoothstep(.12,.72,lump-r*.65)*(1.-smoothstep(.61,1.,r));
        if(alpha<.002)discard;
        float lit=.5+.5*dot(light,vec3(local.xy,sqrt(max(0.,1.-r))));
        vec3 base=age>=0.?vec3(.029,.027,.025):vec3(.092,.108,.121);
        vec3 color=base+sunlight*(.014+.19*r+.052*q.g)*lit;
        if(spray) color=haze*.27+sunlight*(.36+.31*lit+.12*q.g);
        else color+=vec3(4.,.64,.056)*heat*smoothstep(.21,.86,lump+.15*q.r-.38*r);
        float vis=exp(-range*range*fog*fog);
        gl_FragColor=vec4(mix(haze,color,vis),alpha*vis);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const effect=new T.Mesh(g,material);
  effect.frustumCulled=false;
  effect.name='Funnel exhaust';
  effect.userData.smokeCount=n;
  return effect;
}

// An uncrewed inland radar target. The concrete foundation extends below the
// terrain and supports a trussed mast, orange range markings and rotating array.
function practiceRadar(map,scanner){
  const g=batch(),fine=batch(),{box,beam,pipe,ring}=g;
  pipe(0,-14,0,14,24,steel,13,12);
  // Align the service bays to the tapered foundation. The narrow edges
  // of the buttresses catch raking light during a low pass.
  for(let i=0;i<12;i++){
    const a=(i+.5)*tau/12,nx=sin(a),nz=cos(a);
    const wall=(u,y,d=0)=>{
      const r=(13+(10-y)/24)*cos(tau/24)+d;
      return [r*nx+u*nz,y,r*nz-u*nx];
    };
    const panel=(x,y,w,h,d,c)=>fine.quad(wall(x,y,d),wall(x+w,y,d),wall(x+w,y+h,d),wall(x,y+h,d),c);
    for(const s of sides){
      const x=2.73*s;
      g.quad(wall(x-.25,-1,.32),wall(x+.25,-1,.32),wall(x+.25,10,.57),wall(x-.25,10,.57),hull);
      for(const t of sides){
        const edge=x+.25*t;
        g.quad(wall(edge,-1,-.03),wall(edge,10,-.03),wall(edge,10,.57),wall(edge,-1,.32),plate);
      }
      for(let j=0;j<4;j++)panel(x-.23,6.18+j*.94,.46,.49,.6,j%2?white:orange);
    }
    g.quad(wall(-1.38,5.4,.05),wall(1.38,5.4,.05),wall(1.38,9.78,.05),wall(-1.38,9.78,.05),orange);
    panel(-1.16,5.61,2.32,3.95,.08,boot);
    for(let j=0;j<10;j++){
      const y=5.74+j*.37;
      fine.quad(wall(-1.04,y,.29),wall(1.04,y,.29),wall(1.04,y+.28,.1),wall(-1.04,y+.28,.1),steel);
    }
    for(const y of [.9,3.4,5.18])panel(-2.47,y,4.94,.11,.04,dark);
    if(i%3)continue;
    for(const s of sides){
      const x=s*.86;
      fine.beam(wall(x,0,.27),wall(x,3.32,.27),.11,plate);
    }
    panel(-.82,.07,1.64,3.24,.13,dark);
    panel(-.74,.15,1.48,3.05,.19,hull);
    panel(-.52,2.25,1.04,.61,.22,glass);
    panel(-.59,1.42,.38,.14,.25,yellow);
    fine.beam(wall(-1,3.31,.36),wall(1,3.31,.36),.15,steel,.69);
  }
  for(const [y,r,h,c] of [[10,13.2,.7,dark],[10.7,12.9,.9,plate],[11.6,11.6,.5,deck],[12.1,4.6,.7,steel],
    [22.9,3.6,.6,dark],[23.5,3.1,.8,orange],[24.3,1.15,2.6,plate]])pipe(0,y,0,r,h,c,r,16);
  // The outer bearing races stay bolted to the mast after the drive tears free.
  fine.lathe(0,24.3,0,[[0,2.38,dark],[.19,2.33,steel],[.19,1.71,silver],
    [.32,1.71,hull],[.32,1.33,plate],[0,1.33,boot]],24);
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    fine.pipe(2*sin(a),24.48,2*cos(a),.129,.13,dark,.129,6);
  }
  for(const s of sides){
    for(const t of sides){
      beam([s*3.2,12.6,t*3.2],[s*2,23,t*2],.49,white);
      beam([s*3.2,12.6,t*3.2],[-s*2,23,t*2],.28,orange);
      beam([s*3.2,12.6,t*3.2],[s*2,23,-t*2],.28,orange);
    }
    box(0,14,s*7.85,9.3,3.81,3.35,hull);
    box(0,15.94,s*7.85,9.5,.32,3.54,white);
    for(let n=-3;n<=3;n++){
      const x=n*1.15;
      box(x,14,s*9.58,.9,2.83,.24,dark);
      // Recessed filter banks flank a latched centre access panel.
      if(n){
        for(let k=-4;k<=4;k++){
          const y=14+k*.278;
          fine.quad([x-.39,y+.09,s*9.69],[x+.39,y+.09,s*9.69],
            [x+.39,y-.07,s*9.83],[x-.39,y-.07,s*9.83],steel);
        }
      }else{
        fine.box(0,14,s*9.7,.79,2.68,.08,plate);
        fine.box(.26,13.8,s*9.78,.076,.46,.12,boot);
        for(const y of [13,15])fine.box(-.4,y,s*9.76,.14,.24,.13,silver);
      }
    }
    // Junction cabinets, cable trays and a banded cooling grille make
    // the antenna site recognizable in the steep, high-contrast feed.
    box(s*7.4,13.35,0,3.17,2.5,5.45,steel);
    box(s*7.4,14.68,0,3.36,.24,5.7,dark);
    for(let k=-1;k<=1;k++){
      const z=k*1.76;
      fine.box(s*8.99,13.39,z,.08,2.18,1.68,dark);
      fine.box(s*9.04,13.39,z,.07,2.08,1.57,hull);
      fine.box(s*9.09,13.41,z+.6,.13,.43,.1,silver);
      fine.box(s*9.08,14.13,z,.03,.17,.62,yellow);
      for(const y of [12.79,13.95])fine.box(s*9.08,y,z-.78,.11,.22,.15,plate);
    }
    for(let k=-3;k<=3;k++)box(s*7.4,14.85,.72*k,2.84,.18,.36,plate);
    for(const t of sides){
      box(s*4.94,12.29,1.49*t,3.41,.29,.43,dark);
      beam([s*5.8,12.19,t*1.49],[s*4.12,12.19,t*6.42],.34,dark);
    }
    for(let k=-1;k<=1;k++){
      box(k*2.78,16.22,s*7.85,2.16,.3,2.19,dark);
      pipe(k*2.78,16.34,s*7.85,.88,.27,steel,.99,8);
      pipe(k*2.78,16.61,s*7.85,.54,.08,boot,.54,8);
      // Fan blades below a raised rim and two rails across the intake.
      const x=k*2.78,z=s*7.85;
      fine.lathe(x,16.6,z,[[0,.75,steel],[.19,.71,plate],[.19,.56,silver],[0,.54,dark]],12);
      fine.pipe(x,16.68,z,.14,.085,plate,.14,8);
      for(let i=0;i<6;i++){
        const a=tau*i/6;
        const tip=(r,d,y)=>[x+r*cos(a+d),y,z+r*sin(a+d)];
        fine.quad(tip(.1,0,16.71),tip(.51,.19,16.7),tip(.51,.69,16.755),tip(.1,.55,16.74),steel);
      }
      for(const t of sides)fine.box(x+.23*t,16.81,z,.045,.054,1.23,silver);
    }
  }
  // Ladder to the slew bearing, tied to the tower at each braced landing.
  for(const s of sides){
    fine.box(s*.51,17.86,1.59,.1,10.27,.13,silver);
    for(const y of [13,17.8,22.6]){
      const r=3.2-(y-12.6)*1.2/10.4;
      fine.beam([s*.51,y,1.59],[s*r,y,r],.14,steel);
      fine.box(0,y,r,2*r,.16,.16,plate);
    }
  }
  for(let j=0;j<23;j++)fine.box(0,13.05+.43*j,1.59,1.04,.076,.096,plate);
  // Twin power feeds follow the rear legs from the cabinets to the motor.
  for(const s of sides){
    const feed=y=>[s*(3.2-(y-12.6)*1.2/10.4-.31),y,-3.2+(y-12.6)*1.2/10.4+.31];
    fine.beam([s*4.1,12.38,-1.49],feed(12.52),.22,boot);
    fine.beam(feed(12.52),feed(23),.22,boot);
    for(let j=0;j<5;j++){
      const [x,y,z]=feed(13.3+j*2.23);
      fine.beam([x,y,z],[x+.31*s,y,z-.31],.28,plate);
    }
    for(const t of sides){
      // Anchor plates and triangular webs spread each leg's load into the plinth.
      const x=s*3.2,z=t*3.2;
      fine.box(x,12.43,z,1.37,.66,1.37,hull);
      fine.box(x,12.8,z,1.45,.13,1.45,plate);
      for(const a of sides){
        fine.quad([x,12.84,z],[x+a*.68,12.84,z],[x,13.52,z],null,steel);
        fine.quad([x,12.84,z],[x,12.84,z+a*.68],[x,13.52,z],null,steel);
        for(const b of sides)fine.pipe(x+a*.51,12.86,z+b*.51,.105,.14,dark,.105,6);
      }
    }
  }
  for(let i=0;i<20;i++){
    const a=tau*i/20,x=12.34*sin(a),z=12.34*cos(a);
    pipe(x,11.6,z,.07,1.35,white);
    // Post feet, midrail and kick plate follow the same polygon as the handrail.
    const b=tau*(i+1)/20,u=12.34*sin(b),v=12.34*cos(b);
    fine.pipe(x,11.6,z,.18,.21,steel,.13,6);
    fine.beam([x,12.36,z],[u,12.36,v],.082,plate);
    fine.quad([x,11.6,z],[u,11.6,v],[u,11.88,v],[x,11.88,z],i%2?steel:orange);
    if(i%5===0){
      fine.pipe(x,12.9,z,.21,.14,boot,.21,8);
      fine.pipe(x,13.04,z,.17,.29,yellow,.13,8);
    }
  }
  ring(0,12.92,0,12.42,.14,white);
  ring(0,12.14,0,10.9,1.2,orange);
  for(let i=0;i<10;i++){
    const a=i*tau/10;
    const radial=(r,angle)=>[r*cos(angle),12.2,r*sin(angle)];
    g.quad(radial(9.64,a),radial(10.9,a),radial(10.9,a+.16),radial(9.64,a+.16),white);
  }
  const paint=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.6,metalness:.16,side:T.DoubleSide});
  const base=new T.Mesh(g.finish(),paint),sweep=layeredMesh(scanner,paint,2.5);
  base.name='Practice radar';sweep.position.y=28;sweep.scale.setScalar(1.42);base.add(sweep);
  const fittings=new T.Mesh(fine.finish(),paint);
  fittings.name='Radar service fittings';
  base.add(fittings);
  // A torn drive flange travels with the falling array. Local coordinates
  // include the array scale so its skirt seats over the fixed bearing.
  const drive=batch();
  drive.lathe(0,0,0,[[-1.96,1.07,hull],[-2.29,1.07,steel],[-2.29,1.24,silver],
    [-2.39,1.24,plate],[-2.39,.84,dark],[-1.96,.84,boot]],16);
  for(const s of sides)for(const t of sides)
    drive.beam([s*.8,-2.19,t*.54],[s*2.32,-1.86,t*.49],.2,orange);
  const flange=new T.Mesh(drive.finish(),paint);
  flange.name='Shear flange';
  sweep.add(flange);
  function update(fall,cam,strike){
    const close=(strike?.optics&&!strike.pilotView)||cam.position.distanceTo(base.position)<1750;
    fittings.visible=flange.visible=close;
    // The bolts on one side give way first. Keep the hinge against the
    // antenna underside and derive every pose from replay time.
    const tear=min(1,fall*8);
    flange.rotation.z=.32*tear;
    flange.position.set(-1.91*sin(.32*tear),1.91*(cos(.32*tear)-1),0);
  }
  return {base,sweep,paint,update};
}

export function fleet(landscape) {
  const sea=landscape.getObjectByName('Open water')?.material.uniforms;
  let ships,radarPost,map,scanner;
  function assemble() {
    const {shape,close}=shipyard(), sweep=scanner??=antenna();
    const volume=sea?.cloudMap?.value ?? new T.Data3DTexture(new Uint8Array([144,112,93,0]),1,1,1);
    if(!sea?.cloudMap?.value) volume.needsUpdate=true;
    return [0,1].map(id=>{
      const vessel=new T.Group();
      vessel.name='North Coast signals ship 9'+(id+1);
      const paint=new T.MeshStandardMaterial({map:map??=coating(),vertexColors:true,roughness:.54,metalness:.19,side:T.DoubleSide});
      const shell=new T.Mesh(shape,paint), fittings=layeredMesh(close,paint,1.45), radar=layeredMesh(sweep,paint,2.5);
      const nav=navigation(), stack=exhaust(volume), number=new T.Mesh(pennant(id),paint);
      radar.position.set(0,40.57,-18);
      vessel.add(shell,fittings,number,radar,nav);
      landscape.add(vessel,stack);
      airborne(stack);
      const split=breakable(vessel,shell,173,27.2,9.2,id?1:-1);
      shipSolid('signals'+id,vessel,shell,-1,radar);
      let coated=false;
      function sink(age,duration){
        split(age,duration);
        if(age>=0&&!coated){
          for(const part of vessel.children)if(part.material===paint)projectPaint(part.geometry);
          coated=true;
        }
      }
      return {vessel,fittings,number,paint,radar,nav,stack,sink};
    });
  }
  return (f,m,dt,cam,w)=>{
    // Terrain updates the ferry routes after this layer, including replays.
    landscape.userData.wrecks=m.wrecks;
    if(m.tower&&!radarPost){radarPost=practiceRadar(map??=coating(),scanner??=antenna());landscape.add(radarPost.base);radarSolid(radarPost)}
    if(radarPost){
      const {base,sweep,paint}=radarPost;
      base.visible=!!m.tower;
      if(m.tower){
        const {pos,hdg,disabled,hitTime}=m.tower;
        base.position.copy(pos);base.rotation.y=hdg??0;
        const age=disabled?max(0,f.time-(hitTime??0)):0;
        const collapse=min(1,age/1.24),fall=collapse*collapse;
        // The trunnion shears. The array coasts and falls on the service
        // roof, leaving a recognizable wreck when the blast clears.
        const azimuth=1.17*(f.time-age+.32*(1-exp(-3.12*age)));
        sweep.position.set(7.9*collapse*sin(azimuth),28-11.58*fall,7.9*collapse*cos(azimuth));
        sweep.rotation.set(1.52*fall,azimuth,.08*fall,'YXZ');
        radarPost.update(fall,cam,m.strike);
        paint.color.setScalar(disabled?.28+.72*exp(-age*3.2):1);
      }
    }
    const active=(m.id===7||m.id===10||m.id===21||m.sandbox)&&m.ships?.length;
    if(!active&&!ships)return;
    ships??=assemble();
    // The sensor can resolve a single deck marking from many kilometres.
    const optics=m.strike?.optics&&!m.strike.pilotView;
    for(let i=0;i<2;i++){
      const {vessel,fittings,number,paint,radar,nav,stack,sink}=ships[i];
      if(!active||!m.ships[i]) {
        vessel.visible=stack.visible=false;
        sea?.patrol?.value[i].set(1e6,1e6,0,0);
        sea?.patrolPower?.value.setComponent(i,0);
        continue;
      }
      const ship=m.ships[i], {hdg,pos,disabled}=ship;
      const distance=cam.position.distanceTo(pos), t=f.time;
      const age=disabled ? max(0,t-(ship.hitTime??0)) : -1;
      // The free-flight range replaces its target after six seconds.
      const duration=m.sandbox?5.98:14;
      const speed=max(0,ship.speed??6);
      const power=min(1,speed/6)*(disabled?max(0,1-age/5.5):1);
      vessel.visible=distance<25000&&age<duration;
      const path=sea?.patrol?.value[i];
      const afloat=vessel.visible&&age<duration*.74;
      if(afloat)path?.set(pos.x,pos.z,sin(hdg),-cos(hdg));
      else path?.set(1e6,1e6,0,0);
      sea?.patrolPower?.value.setComponent(i,afloat?power:0);
      stack.visible=vessel.visible&&(optics||distance<(disabled?14500:3400));
      if(!vessel.visible)continue;
      sink(age,duration);
      number.visible=!disabled&&(optics||distance<2750);
      fittings.visible=!disabled&&(optics||distance<1750);
      const phase=t*.82+i*4.2;
      const storm=w.storm||0, swell=.64+storm;
      vessel.position.copy(pos);
      vessel.position.y+=swell*(.32*sin(phase)+.14*cos(phase*1.79));
      vessel.rotation.set(.0054*swell*sin(.82*phase),-hdg,.018*swell*sin(.77*phase),'YXZ');
      paint.color.setScalar(disabled?.61+.39*exp(-age*2):1);
      radar.visible=!disabled;
      radar.rotation.y=1.12*(t-max(0,age))+i*1.93;
      nav.visible=!disabled&&distance<5850;
      const lights=nav.material.uniforms;
      lights.flash.value=(phase%1.16+1.16)%1.16<.105?1:0;
      lights.brightness.value=.72+.76*(w.gold||0)+.52*storm;
      lights.fog.value=w.fog||0;
      if(!stack.visible)continue;
      const u=stack.material.uniforms;
      stack.geometry.instanceCount=power>0&&age<duration*.29?
        stack.geometry.attributes.phase.count:stack.userData.smokeCount;
      u.clock.value=t+i*7.17;
      u.center.value.copy(pos);
      u.speed.value=speed;
      u.age.value=age;
      u.submerged.value=max(0,age/duration);
      u.wind.value=storm;
      u.fog.value=w.fog||0;
      u.sunlight.value.copy(w.sunlight);
      u.sun.value.copy(w.sun);
      u.haze.value.copy(w.haze);
      u.aft.value.set(-sin(hdg),0,cos(hdg));
      u.origin.value.set(0,disabled?max(1,15-31*(age/duration)**2):25.66,5).applyQuaternion(vessel.quaternion).add(vessel.position);
    }
  };
}
