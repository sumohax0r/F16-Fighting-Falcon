import {cityPlan,gateways} from './skyline-plan.js';
import * as T from './three.module.js';
import {craterShader} from './craters.js';

// Reuse the cloud field at street level. The shower travels with the
// weather front while the wet trail stays on the blocks that got rain.
// Reconstructing past rainfall here also works on a replay seek.
export const urbanFilm=`
  uniform float urbanDamp;
  float surfaceFilm(vec3 p){
    if(variable<.001||fidelityTier<1.5)return urbanDamp;
    // Match the land shader's rain travel time and wind displacement.
    float fall=.007*max(0.,base-p.y);
    vec2 wind=vec2(14.,4.)*.000063;
    vec2 uv=p.xz*.000063+wind*(clock+fall);
    float water=showerStrength(frontStrength(cloudMap,uv,clock));
    if(fidelityTier>2.5){
      float past=showerStrength(frontStrength(cloudMap,uv-11.*wind,clock-11.));
      water+=.59*past*(1.-water);
      if(fidelityTier>3.5)
        water=max(water,.29*showerStrength(frontStrength(cloudMap,uv-22.*wind,clock-22.)));
    }
    return mix(urbanDamp,water,variable);
  }
  vec3 roadSky(vec3 ray){
    return mix(haze,zenith,smoothstep(.03,.84,ray.y))*(1.-.27*storm);
  }
`;

// One texel per six metres. Lots don't overlap, so a demolished tower
// can retire its footprint without redrawing any of its neighbours.
function skyline(city,buildings){
  const size=768,data=new Uint8Array(size*size);
  const map=new T.DataTexture(data,size,size,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  const index=m=>Math.max(0,Math.min(size,Math.round((m+2304)/6)));
  const lots=buildings.map(b=>({
    b,left:index(b.x-city.x-b.w*Math.abs(b.dx)-b.d*Math.abs(b.dz)),
    right:index(b.x-city.x+b.w*Math.abs(b.dx)+b.d*Math.abs(b.dz)),
    top:index(b.z-city.z-b.d*Math.abs(b.dx)-b.w*Math.abs(b.dz)),
    bottom:index(b.z-city.z+b.d*Math.abs(b.dx)+b.w*Math.abs(b.dz))
  }));
  function update(){
    let dirty=false;
    for(const lot of lots){
      const b=lot.b,height=b.destroyed?0:Math.min(255,Math.ceil((b.eaves-city.y)/2));
      if(lot.height===height)continue;
      lot.height=height;
      for(let j=lot.top;j<lot.bottom;j++)data.fill(height,j*size+lot.left,j*size+lot.right);
      dirty=true;
    }
    if(dirty)map.needsUpdate=true;
  }
  update();
  return {map,update};
}

// The downtown grid crosses long straight segments between survey points.
// Sweep along X once at construction, collecting each crossing only once
// even when several roads end on the same surveyed point.
function streetGraph(roads,[gx,gz,dx,dz]){
  const nodes=new Map(),segments=[],cuts=roads.map(()=>new Map());
  function add(id,x,z,t){
    const key=Math.round(x*100)+','+Math.round(z*100);
    if(!nodes.has(key))nodes.set(key,{x,z,arms:[]});
    cuts[id].set(nodes.get(key),t);
  }
  for(const [id,{line,length}] of roads.entries()){
    add(id,line[0][0],line[0][1],0);
    add(id,line.at(-1)[0],line.at(-1)[1],length);
    for(let i=1;i<line.length;i++){
      const [x,z,t]=line[i-1],[u,v,end]=line[i];
      segments.push({id,x,z,t,dx:u-x,dz:v-z,len:end-t,left:Math.min(x,u),right:Math.max(x,u)});
    }
  }
  segments.sort((a,b)=>a.left-b.left);
  for(let i=0;i<segments.length;i++){
    const a=segments[i];
    for(let j=i+1;j<segments.length&&segments[j].left<=a.right;j++){
      const b=segments[j],det=a.dx*b.dz-a.dz*b.dx;
      if(a.id===b.id||Math.abs(det)<1e-7)continue;
      const u=b.x-a.x,v=b.z-a.z;
      const f=(u*b.dz-v*b.dx)/det,g=(u*a.dz-v*a.dx)/det;
      if(Math.min(f,g)<-1e-7||Math.max(f,g)>1.0000001)continue;
      const x=a.x+f*a.dx,z=a.z+f*a.dz;
      add(a.id,x,z,a.t+a.len*f);
      add(b.id,x,z,b.t+b.len*g);
    }
  }
  const spans=[];
  for(const [id,{line,width}] of roads.entries()){
    const points=[...cuts[id]].sort((a,b)=>a[1]-b[1]);
    for(let i=1;i<points.length;i++){
      const [start,s]=points[i-1],[end,t]=points[i],len=t-s;
      if(len<.01)continue;
      const arm=(node,at,dir)=>{
        const p=station(line,at+dir*Math.min(15,len*.4));
        const angle=Math.atan2(p.z-node.z,p.x-node.x);
        const a={width,angle,cut:0,limit:len*.43};
        node.arms.push(a);
        return a;
      };
      spans.push({id,width,line,s,t,a:arm(start,s,1),b:arm(end,t,-1)});
    }
  }
  const portal={width:12,angle:Math.atan2(dz,dx),limit:18,cut:18,dx,dz};
  nodes.get(Math.round(gx*100)+','+Math.round(gz*100)).arms.push(portal);
  for(const {arms} of nodes.values()){
    arms.sort((a,b)=>a.angle-b.angle);
    for(let i=0;i<arms.length;i++){
      const a=arms[i],b=arms[(i+1)%arms.length];
      const turn=b.angle-a.angle+(i===arms.length-1?2*Math.PI:0);
      // Offset the mouth past both kerb intersections. At an acute fork
      // leave space for a longer return without consuming the next block.
      const angle=Math.max(.33,Math.min(Math.PI/2,turn));
      const setback=(w,v)=>5+(v+5+(w+5)*Math.cos(angle))/Math.sin(angle);
      a.cut=Math.min(a.limit,Math.max(a.cut,setback(a.width,b.width)));
      b.cut=Math.min(b.limit,Math.max(b.cut,setback(b.width,a.width)));
    }
    for(const a of arms){
      if(arms.length===1)a.cut=0;
      a.cross=arms.length>=3&&a.limit-a.cut>6;
    }
  }
  return {nodes,spans,portal};
}

function station(line,t){
  let i=1;
  while(i<line.length-1&&line[i][2]<t)i++;
  const [x,z,s]=line[i-1],[u,v,end]=line[i],dx=(u-x)/(end-s),dz=(v-z)/(end-s);
  return {x:x+dx*(t-s),z:z+dz*(t-s),dx,dz,t};
}

function pavement(city){
  const pos=[],attr=[],indices=[];
  function pair(x,z,nx,nz,v,width,tag,y){
    const i=pos.length/3;
    for(const s of [-1,1]){
      pos.push(x+nx*s,y,z+nz*s);
      attr.push(Math.hypot(nx,nz)*s,v,width,tag);
    }
    return i;
  }
  const join=(a,b)=>indices.push(a,b,a+1,a+1,b,b+1);
  function link(x,z,u,v,r,tag,y){
    const d=Math.hypot(u-x,v-z);
    if(!d)return;
    const dx=(v-z)*r/d,dz=(x-u)*r/d;
    join(pair(x,z,dx,dz,0,-r,tag,y),pair(u,v,dx,dz,d,-r,tag,y));
  }
  const {lots,roads,distance}=cityPlan(city);
  // Continuous ground beneath the buildings lets long shadows reach the
  // next street. Dissolve the turf back into the natural forest at the edge.
  const step=32;
  for(let z=-2240;z<2240;z+=step)for(let x=-2240;x<2240;x+=step){
    const r00=distance(x,z),r10=distance(x+step,z);
    const r01=distance(x,z+step),r11=distance(x+step,z+step);
    if(Math.min(r00,r10,r01,r11)>48)continue;
    const i=pos.length/3;
    pos.push(x,.048,z,x+step,.048,z,x,.048,z+step,x+step,.048,z+step);
    for(const r of [r00,r10,r01,r11])attr.push(r,0,0,0);
    join(i,i+2);
  }
  for(const l of lots){
    const x=l.x-city.x,z=l.z-city.z;
    const edge=l.core?0:l.h>14?4.3:.65;
    const w=l.core?51:l.w/2+edge,d=l.core?51:l.d/2+edge;
    const u=(l.dz??0)*d,v=(l.dx??1)*d;
    link(x-u,z+v,x+u,z-v,w,l.core?1:2,.09);
    if(l.spur){
      // A short concrete apron tees into the longer shared drive.
      link(x,z,...l.spur,3.6,3,.103);
    }else if(l.entry){
      link(x,z,...l.entry,l.h>14?3.8:2.3,3,.11);
      // Break up continuous turf with separate front lawns, garden
      // borders and entries that follow each individual lot's bearing.
      const len=Math.hypot(l.entry[0]-x,l.entry[1]-z);
      const edge=len-l.streetWidth-5.6,back=-l.d*.5-4.5;
      const px=x-back*l.dz,pz=z+back*l.dx;
      if(edge>l.d/2+1){
        const far=l.district==='rural';
        const tag=far?8+l.design:4+l.design;
        link(px,pz,x-edge*l.dz,z+edge*l.dx,l.w*.5+2.35,tag,.062);
      }
    }
  }
  const {nodes,spans,portal}=streetGraph(roads,gateways[city.style]);
  const markerOffset=pos.length/3*2;
  const markers=[];
  for(const span of spans){
    const {a,b,s,t,line}=span;
    const first=station(line,s+a.cut),last=station(line,t-b.cut);
    span.path=[first];
    for(let i=1;i<line.length-1;i++){
      const [x,z,u]=line[i];
      if(u<=first.t+.25||u>=last.t-.25)continue;
      const [px,pz]=line[i-1],[qx,qz]=line[i+1],d=Math.hypot(qx-px,qz-pz);
      span.path.push({x,z,dx:(qx-px)/d,dz:(qz-pz)/d,t:u});
    }
    span.path.push(last);
  }
  // Emit the entire sidewalk bed before any carriageway. Index order
  // preserves asphalt priority even where depth rounds to the same value.
  // Negative route IDs distinguish junction stone (-1), bare asphalt
  // (-2), and sidewalk strips (-3 - road ID) sharing the road lamp phase.
  for(const walk of [true,false]){
    const y=walk?.14:.18;
    for(const {id,width,path,a,b} of spans){
      const r=width+(walk?(width>7?5.5:3):0);
      let prev;
      for(const {x,z,dx,dz,t} of path){
        const cur=pair(x,z,dz*r,-dx*r,t,width,walk?-3-id:id,y);
        const da=a.cross?t-path[0].t:999,db=b.cross?path.at(-1).t-t:999;
        markers.push(da,db,da,db);
        if(prev!==undefined)join(prev,cur);
        prev=cur;
        if(t===path[0].t)Object.assign(a,{left:cur,right:cur+1,dx,dz});
        else if(t===path.at(-1).t)Object.assign(b,{left:cur+1,right:cur,dx:-dx,dz:-dz});
      }
    }
    // A single fan meets the exact end vertices of every approach.
    // Cubic kerb returns leave long, nearly straight sides on T junctions.
    const vertex=(x,z)=>{
      const i=pos.length/3;
      pos.push(x,y,z);
      attr.push(0,0,1,walk?-1:-2);
      markers.push(999,999);
      return i;
    };
    // The highway starts 17 m out, overlapping the mouth by one metre.
    const [gx,gz,dx,dz]=gateways[city.style];
    const r=portal.width+(walk?5.5:0);
    portal.left=vertex(gx+portal.cut*dx-dz*r,gz+portal.cut*dz+dx*r);
    portal.right=vertex(gx+portal.cut*dx+dz*r,gz+portal.cut*dz-dx*r);
    const copy=i=>i===portal.left||i===portal.right?i:vertex(pos[i*3],pos[i*3+2]);
    for(const {x,z,arms} of nodes.values()){
      if(arms.length<2)continue;
      const centre=vertex(x,z);
      for(let i=0;i<arms.length;i++){
        const a=arms[i],b=arms[(i+1)%arms.length];
        const start=copy(a.left),end=copy(b.right);
        indices.push(centre,copy(a.right),start);
        const ax=pos[start*3],az=pos[start*3+2],bx=pos[end*3],bz=pos[end*3+2];
        const outer=a.dx*b.dz-a.dz*b.dx<0;
        const d=Math.hypot(ax-bx,az-bz)*(outer?.62:.43);
        const u=outer?d:Math.min(d,a.cut*.8),v=outer?d:Math.min(d,b.cut*.8);
        let prev=start;
        for(let j=1;j<=8;j++){
          const t=j/8,q=1-t,f=t*t*(3-2*t),m=3*t*q*q*u,n=3*q*t*t*v;
          const cur=j===8?end:vertex(ax+(bx-ax)*f-m*a.dx-n*b.dx,az+(bz-az)*f-m*a.dz-n*b.dz);
          indices.push(centre,prev,cur);
          prev=cur;
        }
      }
    }
  }
  const approach=new Float32Array(pos.length/3*2);
  approach.set(markers,markerOffset);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('course',new T.Float32BufferAttribute(attr,4));
  g.setAttribute('approach',new T.BufferAttribute(approach,2));
  g.setIndex(indices);
  return g;
}

export function createStreets(parent,city,uniforms,common,buildings){
  const {map,update}=skyline(city,buildings);
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,towerMap:{value:map},cityStyle:{value:city.style}},
    side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec4 course;
      attribute vec2 approach;
      varying vec2 localPoint;
      varying vec4 route;
      varying vec2 crossing;
      varying vec3 worldPoint;
      void main(){
        localPoint=position.xz;route=course;crossing=approach;
        worldPoint=(modelMatrix*vec4(position,1.)).xyz;
        // Apply projection after subtracting the eye. Precomposing
        // clip coordinates loses depth precision at the ends of the map.
        vec4 eye=vec4(mat3(viewMatrix)*(worldPoint-cameraPosition),1.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:common+craterShader+urbanFilm+`
      uniform sampler2D towerMap;
      uniform float cityStyle;
      varying vec2 localPoint;
      varying vec4 route;
      varying vec2 crossing;
      varying vec3 worldPoint;

      float stripe(float d,float radius,float pixel){
        return clamp(.5+(radius-abs(d))/pixel,0.,1.)*min(1.,2.*radius/pixel);
      }
      float streetShade(vec2 p){
        float shade=0.,travel=3.;
        // The coarsest profiles trade penumbra detail for fewer samples.
        float stride=fidelityTier<.5?2.4:fidelityTier<1.5?1.55:1.;
        for(int i=0;i<16;i++){
          vec2 uv=(p+sun.xz*travel)/4608.+.5;
          if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
          float h=textureLod(towerMap,uv,0.).r*510.;
          shade=max(shade,smoothstep(0.,5.+travel*.08,h-max(.02,sun.y)*travel));
          if(shade>.98)break;
          travel+=stride*(travel*.12+7.);
          if(travel>315.)break;
        }
        return shade;
      }
      // Only wet, resolved patches trace the skyline. Use the same live
      // building heights as street shadows, so ruins drop out of both.
      vec3 wetMirror(vec2 p,vec3 ray,float rough){
        vec3 sky=roadSky(ray);
        if(fidelityTier<2.5)return sky;
        float cover=0.,t=6.;
        for(int i=0;i<8;i++){
          vec2 uv=(p+ray.xz*t)/4608.+.5;
          if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
          float h=textureLod(towerMap,uv,0.).r*510.;
          cover=max(cover,smoothstep(0.,4.+rough*t,h-t*ray.y));
          if(cover>.98||i==4&&fidelityTier<3.5)break;
          t=t*1.57+5.;
        }
        vec3 wall=(ambient+.16*sunlight)*vec3(.12,.143,.17);
        return mix(sky,wall,cover);
      }
      void main(){
        vec2 p=localPoint;
        vec2 fw=max(fwidth(p),vec2(.01));
        float pixel=max(fw.x,fw.y);
        vec4 grain=texture2D(earth,p/9.);
        vec2 grit=grain.rg;
        vec2 stain=texture2D(earth,p/47.).rg;
        float burn=craterSample(worldPoint.xz).y;
        float lip=.18+.13*(grit.r-.5)-burn;
        if(lip<0.)discard;
        float a=abs(route.x),s=route.y,halfRoad=route.z,id=route.w;
        float fine=1.-smoothstep(.5,2.,pixel);
        vec3 paint;
        float glow=0.,gutter=0.;
        vec2 pavement=abs(mod(p+1.5,3.)-1.5);
        float joint=stripe(min(pavement.x,pavement.y),.038,pixel);
        vec3 stone=vec3(.22,.223,.21)*(.61+.41*grit.g+.26*stain.x-.31*joint);
        vec3 tar=vec3(.060,.065,.072)*(.70+.34*grit.x+.27*stain.y);
        float enamel=fine*(.63+.32*grit.g);
        if(halfRoad==0.){
          if(a>19.+24.*stain.g+6.*grit.x)discard;
          float density=1.-smoothstep(260.,825.,length(p)+stain.r*123.);
          vec3 lawn=vec3(.051,.091,.031)*(.42+.8*stain.y+.66*grit.x);
          paint=mix(lawn,stone*.48,density*(.4+.48*stain.x));
        }else if(halfRoad<0.){
          paint=mix(stone,tar,id==2.?.67:.45);
          if(id>=4.){
            float hedge=smoothstep(-halfRoad-1.33,-halfRoad-.65,a);
            float tone=mod(id,4.)/3.;
            vec3 lawn=mix(vec3(.041,.099,.037),vec3(.118,.143,.053),tone);
            float cut=.87+.13*smoothstep(.15,.85,fract((s+stain.x*.11)/3.2))*fine;
            if(id>7.){
              // Cultivation runs with the long axis of each irregular
              // homestead. Access tracks and field margins stay unplanted.
              float bed=smoothstep(3.1,4.25,a)*smoothstep(.8,2.,s);
              float rows=smoothstep(.1,.46,abs(fract(.87*route.x+.11*stain.y)-.5));
              vec3 earthTone=mix(vec3(.087,.059,.031),vec3(.157,.12,.058),tone);
              vec3 crop=mix(lawn*1.14,earthTone,.34+rows*fine*.35);
              lawn=mix(lawn,crop,bed);
            }
            paint=mix(lawn*cut,vec3(.026,.043,.014),hedge)*(.61+.59*stain.y+.35*grit.r);
          }else if(id==3.){
            paint=stone*.86;
          }else if(id==1.){
            // Granite borders and inset bands around the tower forecourts.
            float edge=max(a,abs(s-51.));
            float band=stripe(edge-45.,.75,pixel)+stripe(edge-48.,.22,pixel);
            paint=stone*mix(vec3(1.,.99,.95),vec3(.62,.69,.74),band);
          }else if(id==2.&&halfRoad< -15.){
            float bay=stripe(mod(s,2.65)-1.325,.11,pixel)*step(-halfRoad-5.2,a);
            paint+=vec3(.29,.255,.18)*bay*fine;
          }
        }else if(id<0.&&id> -2.5){
          paint=id< -1.5?tar:stone;
        }else{
          float kerb=a-halfRoad;
          float nearEnd=min(crossing.x,crossing.y);
          float lanes=halfRoad>=10.?3.:halfRoad>=7.?2.:1.;
          float lane=(halfRoad-.6)/lanes;
          float wear=abs(mod(a,lane)-lane*.5);
          float openRoad=smoothstep(5.,5.6,nearEnd);
          float dash=stripe(mod(s+5.,10.)-5.,1.65,pixel);
          float divider=stripe(a-lane,.09,pixel)*step(2.,lanes);
          divider+=stripe(a-2.*lane,.09,pixel)*step(3.,lanes);
          float trim=stripe(kerb+.61,.085,pixel)*step(7.,halfRoad);
          float centre=halfRoad>=10.?stripe(a-.17,.075,pixel):
            stripe(a,.085,pixel)*step(6.,halfRoad);
          // The stop bar faces incoming traffic only, on opposite
          // halves of the road at the two ends of the block.
          float incoming=crossing.x<crossing.y?route.x:-route.x;
          float stopBar=stripe(nearEnd-4.65,.23,pixel)*step(.16,incoming);
          float zebra=stripe(nearEnd-2.05,1.4,pixel)*stripe(mod(a,1.2)-.6,.3,pixel);
          float white=max(stopBar,zebra)*step(a,halfRoad-.55);
          white=max(white,max(trim,divider*dash)*openRoad);
          tar*=1.-.14*stripe(wear-.88,.32,pixel)-.21*stripe(kerb+.27,.2,pixel);
          gutter=stripe(kerb+.45,.35,pixel)*openRoad;
          if(fidelityTier>1.5&&pixel<1.&&id>=0.){
            // Rubber accumulates just before a stop. Worn paint reveals
            // the same asphalt as the unmarked part of that lane.
            float brake=step(.16,incoming)*smoothstep(3.,5.,nearEnd)*
              (1.-smoothstep(6.,23.+11.*stain.g,nearEnd));
            float tread=stripe(wear-.81,.21,pixel);
            float resolved=1.-smoothstep(.16,1.,pixel);
            enamel*=1.-resolved*clamp(.51*brake*tread+.81*smoothstep(.69,.97,grit.r),0.,.86);
            tar*=1.-resolved*(.39*brake*tread*(.52+.67*grit.y)+.18*gutter);
            if(fidelityTier>2.5){
              // Lengthwise utility repairs with a bitumen edge. Vary the
              // repair interval and length independently on either side.
              float slot=s+id*3.4+sign(route.x)*19.;
              float section=floor(slot/53.);
              float seed=fract((section+id*1.72)*.618034);
              float cut=max(abs(mod(slot,53.)-27.)-3.-12.*seed,
                abs(kerb+1.7+seed)-.53)+.12*(grit.g-.5);
              float repair=(1.-smoothstep(-pixel,pixel,cut))*openRoad*resolved;
              tar*=1.-repair*(.13+.25*stain.r)-.41*stripe(cut,.066,pixel)*openRoad*resolved;
            }
          }
          tar=mix(tar,vec3(.78,.48,.10),centre*enamel*openRoad);
          tar=mix(tar,vec3(.66,.65,.59),white*enamel);
          paint=id<0.?stone:tar;
          paint+=.10*stripe(kerb-.17,.18,pixel);
          // Warmer pools on side streets. Vary spacing, side, brightness
          // and unlit stretches instead of drawing a continuous row of dots.
          id=id<0.?-id-3.:id;
          float period=halfRoad>9.?39.:51.+mod(id*13.,16.);
          float phase=s+id*13.4+step(0.,route.x)*period*.43;
          float lamp=floor(phase/period);
          float bulb=fract(sin(lamp*31.72+id*5.62+cityStyle+sign(route.x))*820.16);
          vec2 gap=vec2(kerb-.75,mod(phase,period)-period*.5);
          float dist=length(gap);
          // Road coordinates stay in metres round bends. Share the light
          // spacing with the pole sockets and the adjacent gutter inlets.
          if(pixel<1.&&abs(kerb)<2.){
            float detail=1.-smoothstep(.22,1.,pixel);
            if(route.w>=0.){
              float inlet=max(abs(kerb+.28)-.235,abs(gap.y)-.54);
              float slots=stripe(mod(gap.y+.09,.18)-.09,.05,pixel);
              vec3 iron=vec3(.09,.095,.10)*(1.-.92*slots*step(inlet,-.055));
              paint=mix(paint,iron,detail*openRoad*clamp(.5-inlet/pixel,0.,1.));
            }else{
              float apron=stripe(nearEnd-2.05,1.4,pixel);
              float seam=stripe(mod(s,.95)-.475,.022,pixel);
              paint*=1.-detail*stripe(kerb-.18,.18,pixel)*(.48*seam+.38*apron);
              // The dropped kerb and studded warning strip line up with
              // the zebra crossing on either side of the street.
              float studs=length(mod(vec2(kerb,nearEnd),.15)-.075);
              vec3 caution=vec3(.52,.28,.055)*(1.+.38*stripe(studs,.04,pixel));
              paint=mix(paint,caution,detail*apron*stripe(kerb-.73,.36,pixel));
              float flange=max(abs(gap.x),abs(gap.y));
              paint=mix(paint,vec3(.072,.083,.09),detail*openRoad*stripe(flange,.29,pixel));
              paint+=detail*openRoad*.13*stripe(dist-.16,.044,pixel);
            }
          }
          // Saw-cut induction loops sit behind the incoming stop line.
          if(pixel<.45&&incoming>0.&&lanes>=2.&&nearEnd<10.&&kerb<-.6){
            float loopEdge=max(wear-.31*lane,abs(nearEnd-7.6)-1.65);
            paint*=1.-.63*stripe(loopEdge,.042,pixel)*(1.-smoothstep(.18,.45,pixel));
          }
          float power=smoothstep(.08,.38,bulb)*(halfRoad>9.?.68:.84);
          glow=night*power*smoothstep(1.,5.,nearEnd)*(.23*exp(-.015*dist*dist)+
            .98*exp(-dist*dist/(2.+.3*pixel*pixel))/(1.+.11*pixel*pixel));
        }
        // Spall the painted surface down to aggregate at the torn edge.
        // The same disturbance field extinguishes lights inside the scar.
        if(burn>0.){
          float charred=smoothstep(.025,.16,burn);
          paint=mix(paint,vec3(.19,.16,.13)*(.35+grit.g),
            fine*charred*(1.-smoothstep(.01,.085,lip)));
          paint*=1.-.79*smoothstep(.025,.22,burn);
          glow*=1.-smoothstep(.008,.085,burn);
        }

        float shade=streetShade(p);
        vec3 eye=normalize(cameraPosition-worldPoint);
        bool hard=halfRoad>0.||(halfRoad<0.&&route.w<4.);
        float water=hard?surfaceFilm(worldPoint):0.;
        float basin=water*smoothstep(.48,.77,.7*stain.g+.3*grit.x+.28*gutter);
        paint*=1.-.24*water-.12*basin;
        float shine=(.012+.056*water+.115*basin)*pow(max(0.,normalize(sun+eye).y),16.);
        vec3 lit=paint*ambient*(.88-.2*shade)
                +sunlight*(paint*(.06+.77*max(0.,sun.y))+shine)*(1.-shade);
        if(fidelityTier>1.5&&water>.005&&fine>0.&&burn<.13){
          vec2 slope=(grain.ba-.5)*(.135-.111*basin);
          vec3 ray=reflect(-eye,normalize(vec3(slope.x,1.,slope.y)));
          float grazing=pow(1.-max(.0,eye.y),4.);
          float weight=water*fine*(.019+.42*grazing)*(.23+.77*basin);
          weight*=1.-smoothstep(0.,.13,burn);
          if(weight>.003){
            vec3 mirror=wetMirror(p,ray,.18-.14*basin);
            lit=mix(lit,mirror,weight);
          }
          glow*=1.+.63*basin*grazing;
        }
        lit+=mix(vec3(1.,.52,.19),vec3(.88,.81,.69),step(10.,halfRoad))*glow;
        gl_FragColor=vec4(atmosphere(lit,worldPoint),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(pavement(city),material);
  mesh.name='Downtown streets';
  mesh.position.set(city.x,city.y,city.z);
  mesh.userData.update=update;
  parent.add(mesh);
  return mesh;
}
