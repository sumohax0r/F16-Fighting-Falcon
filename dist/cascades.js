import * as T from './three.module.js';
import {along,direction,passFloor} from './pass.js';
import {fronts} from './atmosphere.js';
const {sin,cos,max,min,hypot,atan,sqrt,ceil}=Math;
const sites=[[10800,1,12],[24470,-1,11]];
const clamp=x=>max(0,min(1,x));
// Match the terrain's sunlight probes at the four different sun positions.
// One sample per row is enough for the narrow ribbon. Blend those values
// as weather fronts move so no ray queries run during flight.
const suns=[fronts[0].sun,fronts[1].sun,fronts[2].sun,fronts[4].sun];
function exposure(ground,x,y,z){
  return suns.map(sun=>{
    let rise=-1;
    for(let d=24;d<9000;d*=1.625){
      rise=max(rise,(ground(x+sun.x*d,z+sun.z*d)-y-5)/d);
      if(rise>sun.y+.066||y+(sun.y-.066)*d>3900)break;
    }
    const u=clamp(.5+(sun.y-rise)/.132);
    return Math.round(255*u*u*(3-2*u));
  });
}

// The same path samples drive both the mesh and the wet zone. Keep the
// dense falling sheet local, but let finer drops spread across the pool.
const falls=[];
const bandHeight=16;
let wind=0;
export function waterfallSpray(p){
  for(const {base,v,side,span,pool,ceiling,bands} of falls){
    const h=p.y-pool,dx=p.x-base.x,dz=p.z-base.z;
    if(h<0||h>ceiling||dx*dx+dz*dz>580*580)continue;
    const rows=bands[Math.floor(h/bandHeight)];
    if(!rows)continue;
    const d=side*(dx*v.z-dz*v.x),k=dx*v.x+dz*v.z;
    if(Math.abs(k)>155)continue;
    // Valley flow runs away from the divide. A crosswind in the same
    // direction as the cloud deck shifts older mist farther downstream.
    const drift=(v.y>0?-11:11)-wind*(v.x+.29*v.z);
    const reach=181+span-wind*side*(v.z-.29*v.x);
    const loft=clamp((179-h)/169);
    let wet=0;
    for(const q of rows){
      const dy=p.y-q.y-4;
      if(Math.abs(dy)>48)continue;
      const gap=q.d-d;
      if(gap< -32||gap>222)continue;
      const cross=k-q.k-drift*clamp(gap/105);
      const sheet=clamp(1-(gap/(gap<0?27:69))**2-(cross/(span*2+15))**2-(dy/29)**2);
      const mist=clamp(1-(gap/(gap<0?30:reach))**2-(cross/(79+span*1.7))**2-(dy/48)**2);
      wet=max(wet,sheet*sheet,mist*mist*loft*(.83+.17*q.impact));
    }
    return wet;
  }
  return 0;
}

function geometry(index,attributes){
  const g=new T.BufferGeometry();
  g.setIndex(index);
  for(const [name,[data,n]] of Object.entries(attributes))g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  return g;
}

// Find the first crest, not a higher ridge behind the stream. Trace the
// downhill path in metres and integrate travel time with gravity and drag.
function cascade(station,side,span,ground){
  const base=along(station),v=direction(station),pool=passFloor(station);
  const point=(d,k=0)=>[base.x+side*v.z*d+v.x*k,base.z-side*v.x*d+v.z*k];
  const height=d=>ground(...point(d));
  let foot=30;
  while(height(foot)<pool+3&&foot<190)foot+=2;
  let lip=foot+75;
  for(;lip<foot+286;lip+=4){
    const y=height(lip);
    if(y>pool+155&&(height(lip+18)-y<5||y>pool+460))break;
  }
  const path=[],seed=station*.041;
  let length=0,elapsed=0,speed=4;
  const n=ceil((lip-foot+12)/1.8),step=(lip-foot+12)/n;
  for(let i=0;i<=n;i++){
    const d=lip-step*i;
    const k=span*(.23*sin(d*.054+seed)+.12*cos(d*.093)+.071*sin(d*.164+seed));
    const [x,z]=point(d,k),y=ground(x,z),prev=path.at(-1);
    const slope=max(0,(height(d+6)-height(d-6))/12);
    const center=height(d);
    const turn=atan((height(d+15)-center)/15)-atan((center-height(d-15))/15);
    const impact=clamp(turn*2.6+.55*clamp((34-y+pool)/30));
    if(prev){
      const ds=hypot(step,y-prev.y,k-prev.k);
      const next=min(48,sqrt(max(18,speed*speed*(1-ds*(.009+.023*impact))+19.62*(prev.y-y))));
      length+=ds;elapsed+=2*ds/(speed+next);speed=next;
    }
    path.push({d,k,y,slope,impact,s:length,t:elapsed,sky:exposure(ground,x,y,z)});
  }
  // A ledge can reverse the height order. Cache every sample whose
  // vertical plume overlaps a band and retain the exact test at its edges.
  const ceiling=path[0].y-pool+38,bands=[];
  for(const q of path){
    const h=q.y+4-pool;
    const end=Math.floor(min(h+48,ceiling)/bandHeight);
    for(let b=max(0,Math.floor((h-48)/bandHeight));b<=end;b++)(bands[b]??=[]).push(q);
    const a=q.s/length;
    q.radius=span*(.84+.62*a+.61*q.impact+.14*sin(q.s*.092+seed)+.19*cos(q.s*.043));
    // Cache the deflection of each shelf. Shorter ledges interrupt
    // the long meander and split the veil at different heights.
    const s=q.s+seed;
    q.shelf=.61*sin(s*.043+.9)+.46*cos(s*.061)+.23*sin(s*.157+q.d*.31);
  }

  // A rock-hugging wet bed and a second veil thrown out over the ledges.
  // Both use the same time coordinate. Only the bed has exact 0/1 banks,
  // which are also used by forest.js for the clearing beside the water.
  const pos=[],flow=[],bed=[],index=[],light=[];
  function grid(rows,cols,vertex){
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const m=pos.length/3;
      vertex(i,j/cols);
      if(i<rows&&j<cols)index.push(m,m+cols+1,m+1,m+1,m+cols+1,m+cols+2);
    }
  }
  for(let layer=0;layer<2;layer++)grid(n,layer?8:14,(i,u)=>{
    const {d,k,slope,s,t,impact,radius,shelf}=path[i],a=s/length;
    const offset=(2*u-1)*radius;
    const y=u===.5?path[i].y:ground(...point(d,k+offset));
    const jump=layer*clamp(slope*1.4)*clamp(a*12)*(.78+.31*cos(s*.09+offset*.36))*(1.4+impact*2.7);
    const [px,pz]=point(d-jump,k+offset);
    pos.push(px,y+.24+slope*.44+jump*.48,pz);
    flow.push(layer?.001+.998*u:u,a,t);
    bed.push(s+seed,shelf,impact,layer);
    light.push(...path[i].sky);
  });

  // Whitecaps at the hydraulic jump fan out across the actual river mesh.
  // The flow drifts downstream as the eddies leave the point of impact.
  const width=span*2.9,down=v.y>0?-1:1,footLight=path.at(-1).sky;
  grid(18,20,(i,u)=>{
    const r=i/18*1.9-.38,b=(u-.5)*2;
    const k=(b-.24*r)*width,[x,z]=point(foot-5-r*width,k);
    const h=ground(x,z),datum=passFloor(station+k);
    // Use river-relative metres, including the sign of the current on
    // this side of the divide. Clip the foam once the bed rises inland.
    pos.push(x,h+.24,z);flow.push(.001+.998*u,1,seed);
    bed.push(r,down*k/width,clamp((datum+2.1-h)/1.6),2);
    light.push(...footLight);
  });
  const sheet=geometry(index,{position:[pos,3],flow:[flow,3],bed:[bed,4]});
  sheet.setAttribute('skyline',new T.Uint8BufferAttribute(light,4,true));

  // Spray is emitted all the way down the wall, denser at ledges, then
  // rises in an expanding arc from the pool. Motion is evaluated from the
  // simulation clock so replay, restart and frame rate never change it.
  const verts=[],plume=[],arc=[],uv=[],faces=[],daylight=[];
  let state=station;
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  function puff(d,k,y,size,drift,spread,drop,rise,rate,alpha,sky){
    const [x,z]=point(d,k),[tx,tz]=point(d-drift,k+spread);
    const id=rand()*64,m=verts.length/3;
    for(let i=0;i<4;i++){
      verts.push(x,y,z);arc.push(tx-x,-drop,tz-z,rise);
      plume.push(id,size,rate,alpha);
      uv.push(i%2?1:-1,i<2?-1:1);
      daylight.push(...sky);
    }
    faces.push(m,m+1,m+2,m+1,m+3,m+2);
  }
  for(let i=1;i<n-1;i++){
    const {d,k,impact,s,y}=path[i];
    if(y<pool+3||rand()>.32+.48*impact)continue;
    const offset=k+(rand()-.5)*span*(.73+.78*s/length);
    const h=ground(...point(d,offset)),size=(.22+.42*rand()+.29*impact)*span;
    const drift=5+rand()*7;
    puff(d-1.35,offset,h+1.3,size,drift,(rand()-.5)*size*1.44,
      max(1,h-ground(...point(d-drift,offset))),impact*size*.6,.65+rand()*.6,.37+.32*impact,path[i].sky);
  }
  for(let j=0;j<49;j++){
    const fine=j<15,sideways=rand()-.5;
    const size=(fine?.53+.51*rand():.17+.36*rand())*span;
    puff(foot-2-rand()*span*.72,span*sideways*1.7,pool+1.7,size,
      (.54+1.22*rand())*span,(sideways+down*(fine?.57:.22))*span,0,span*(fine?.8+rand()*.63:.2+rand()*.42),
      fine?.24+rand()*.2:.63+rand()*.41,fine?.31:.59,footLight);
  }
  // Keep the mist sequence intact. Each emitter also sheds a small clump
  // of white water and an outrunning spray of drops. Encode the kind in
  // the integer part of opacity so they share the mist draw and lighting.
  const sources=plume.length,mistCount=faces.length;
  for(let i=0;i<sources;i+=16){
    const j=i/4*3,sky=daylight.slice(i,i+4);
    const dx=verts[j]-base.x,dz=verts[j+2]-base.z;
    let d=side*(dx*v.z-dz*v.x);
    const k=dx*v.x+dz*v.z;
    const basin=arc[i+1]===0,y=basin?pool+.3:verts[j+1];
    // A wide mist puff can straddle the bank. Launch its narrower spray
    // from the first open patch of water directly in front of it.
    if(basin)while(d>0&&ground(...point(d,k))>y)d-=1;
    const outward=clamp(plume[i+3]),fan=2*rand()-1;
    for(let kind=1;kind<=2;kind++){
      const duration=(basin?.92:.57)+.27*rand()+.19*kind;
      const drift=(2+outward*5+kind)*duration;
      let across=(fan*4+(rand()-.5)*3+(basin?down*1.7:0))*duration;
      let landing=max(pool,ground(...point(d-drift,k+across)));
      if(landing>y){
        // Redirect a bank-bound splash along the local fall line.
        across=0;
        landing=max(pool,ground(...point(d-drift,k)));
      }
      const drop=min(y-landing,4.9*duration*duration);
      if(drop<-.5)continue;
      puff(d,k,y,(kind===1?.65:.34)*(.7+outward)*(.8+.4*rand()),
        drift,across,drop,9.81/8*duration*duration,1/duration,kind+.74,sky);
    }
  }
  const spray=geometry(faces,{position:[verts,3],arc:[arc,4],plume:[plume,4],uv:[uv,2]});
  spray.setAttribute('skyline',new T.Uint8BufferAttribute(daylight,4,true));
  spray.computeBoundingSphere();spray.boundingSphere.radius+=span*4;
  return {sheet,spray,mistCount,zone:{base,v,side,span,pool,ceiling,bands}};
}

// Match the shader's view-space fades for each camera. Beyond the bead
// fade only submit the mist prefix. Bounds include the particle motion.
function limitRange(mesh,far,mistCount){
  const g=mesh.geometry;
  if(!g.boundingSphere)g.computeBoundingSphere();
  const {center,radius}=g.boundingSphere;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    const m=camera.matrixWorldInverse.elements;
    const near=-(m[2]*center.x+m[6]*center.y+m[10]*center.z+m[14])-radius;
    g.setDrawRange(0,near>=far?0:mistCount&&near>=780?mistCount:g.index.count);
  };
}

const lighting=`
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform float time;
  uniform vec3 diffuse,direct;
  varying float irradiance;
  vec3 foamLight(float light){
    return (diffuse+direct*irradiance)*light;
  }
`;
export function cascades(scene,ground,noiseTex){
  const weights=new T.Vector4(1,0,0,0);
  const uniforms={noise:{value:noiseTex},time:{value:0},skyWeights:{value:weights},
    diffuse:{value:new T.Color()},direct:{value:new T.Color()},
    wind:{value:0},sunDir:{value:fronts[0].sun}};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,side:T.DoubleSide,
    forceSinglePass:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-.65,
    vertexShader:`
      attribute vec3 flow;
      attribute vec4 bed,skyline;
      uniform vec4 skyWeights;
      varying vec3 v;
      varying vec4 bank;
      varying float d,irradiance;
      void main(){
        v=flow;bank=bed;
        irradiance=dot(skyline,skyWeights);
        vec4 p=modelViewMatrix*vec4(position,1.);
        d=-p.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:lighting+`
      varying vec3 v;
      varying vec4 bank;
      varying float d;
      // The alpha channel holds the 16-cell distance field. Leave a
      // bright rim around the darker centre where the foam opens up.
      float foamRim(float cell){
        return max(0.,1.-9.*abs(cell-.55))-.9*smoothstep(.59,.80,cell);
      }
      vec4 pool(){
        vec2 p=bank.xy;
        float phase=v.z*.0193;
        vec4 eddy=texture(noise,vec3(p*.69,time*.038+phase));
        // The fresh jet fans out, then the river bends it downstream.
        // An unequal pair of return currents winds the sides into curls.
        vec2 e=p-vec2(.12,.31*p.x*p.x);
        vec2 a=e-vec2(.36,.36),b=e-vec2(.21,-.34);
        vec2 curl=vec2(-a.y,a.x)*(.09/(.053+dot(a,a)))
                 -vec2(-b.y,b.x)*(.059/(.038+dot(b,b)));
        vec2 twist=e+.28*(eddy.rg-.5)+curl;
        float r=length(e*vec2(.92,1.25));
        vec2 q=vec2(mix(twist.x,r,.44)-time*.147,twist.y-time*.048);
        vec4 bubbles=texture(noise,vec3(q*1.64,time*.059+phase));
        vec4 ripples=texture(noise,vec3((.64*q+.36*p)*3.87+.36*bubbles.rb,time*.094-phase));
        float jump=r+.30*(eddy.g-.5)+.15*(bubbles.r-.5);
        float lip=1.-smoothstep(.02,.125,abs(jump-.48-.042*(eddy.r-.5)));
        // Fine cells ride the return currents and merge at a distance.
        vec2 pixel=fwidth(p);
        float fine=1.-smoothstep(.003,.013,max(pixel.x,pixel.y));
        float lace=fine*foamRim(ripples.a+.23*(bubbles.g-.5));
        // Return currents trap short, broken chains of bubbles outside
        // the main boil. Use the coarser cells once the lace disappears.
        float backwash=smoothstep(.07,.24,dot(curl,curl)*4.)*foamRim(bubbles.a);
        // A scalloped line of froth collects against wet stones. Keep
        // the dry cutoff tied to the river datum even as the wash moves.
        float wet=smoothstep(.13,.86,bank.z);
        float wash=(1.-wet)*smoothstep(.07,.56,bank.z);
        float cap=.32*eddy.g+.49*bubbles.a+.41*ripples.b+.19*bubbles.r;
        float white=smoothstep(.47,.91,cap-.31*r+.13+.14*lip+.18*lace+.36*wash+.21*backwash);
        float edge=smoothstep(-.35,.07,p.x)*(1.-smoothstep(.41,1.13,jump));
        float skirt=(1.-smoothstep(.77,.995,abs(v.x*2.-1.)))*(1.-smoothstep(1.17,1.51,p.x));
        vec3 tint=mix(vec3(.039,.27,.31)*foamLight(1.33),foamLight(.96+.34*ripples.g+.18*lace),white);
        // Short wave groups spread past the aerated centre, bending with
        // the same current as the foam. Fade before individual crests alias.
        float wave=jump*5.2-time*.86+.32*(bubbles.b-.5);
        float crest=1.-smoothstep(.018,.14,abs(fract(wave)-.5));
        crest*=smoothstep(.42,.7,r)*(1.-smoothstep(.09,.45,fwidth(wave)))*wet;
        tint=mix(tint,foamLight(1.24),crest*(.28+.44*ripples.r));
        return vec4(tint,edge*skirt*min(1.,wet*(.21+.74*white)+.64*wash*white+.18*crest));
      }
      vec4 falling(){
        float s=bank.x,impact=bank.z,layer=bank.w;
        float a=v.y,x=v.x*2.-1.,travel=v.z-time;
        // Direction and splitting at the rock face stay put. Smaller
        // eddies advect with the falling water, shearing in free air.
        vec4 rock=texture(noise,vec3(x*.56,s*.009,.34+layer*.16));
        vec4 boil=texture(noise,vec3(x*.79,travel*.28,s*.003+layer*.29));
        float bend=x+.38*(rock.g-.5)+.24*(boil.r-.5)+.061*bank.y;
        vec3 q=vec3(bend*1.72,travel*.46,s*.002+time*.029);
        vec4 plume=texture(noise,q+.16*(boil.gba-.5));
        float dx=bend+.11*(plume.g-.5);
        // Narrow strands dissolve into broader plumes rather than
        // turning into sparkling pixels at oblique or distant views.
        float pixel=fwidth(dx);
        float detail=1.-smoothstep(.027,.21,pixel);
        vec4 fleck=vec4(.5),veins=vec4(.5);
        if(detail>0.){
          fleck=textureLod(noise,vec3(dx*5.7,travel*.87,boil.b*.3+time*.032),0.);
          veins=textureLod(noise,vec3(dx*3.75+.16*fleck.b,s*.011+travel*.49+rock.r*.18,time*.026),0.);
        }
        float wisps=detail*(.58*(veins.g-.5)+.51*(fleck.r-.5)+.41*(fleck.b-.5));
        float froth=.52*plume.g+.34*plume.b+.48*boil.g+.23*rock.r+wisps;
        // Stretch the same bubbles into rivulets at speed. Let them
        // merge as the sheet hits a ledge.
        float rib=foamRim(veins.a+.20*(fleck.g-.5));
        rib*=(1.-smoothstep(.003,.018,pixel))*(1.-.73*impact);
        // Lobes are torn into strands between impacts and turn milky
        // again at the next ledge. The time of flight accelerates below
        // each ledge, carrying foam with it instead of sliding up the wall.
        float line=detail*(1.-smoothstep(.015,.13,abs(veins.b-.44+.25*(plume.r-.5))));
        float foam=smoothstep(.5,1.08,froth+.14*impact+.08*line+.21*rib);
        float obstacle=bank.y+.9*(rock.b-.5)+.42*(rock.r-.5);
        float split=smoothstep(.19,1.12,abs(obstacle));
        float grit=.52*(rock.r-.5)-.44*(boil.g-.5)-.44*(plume.r-.5);
        float core=abs(dx-.16*obstacle);
        float lace=abs(dx+.49*obstacle+.08*(boil.b-.5));
        float fringeJet=split*(1.-smoothstep(.01,.20,lace+grit*.42));
        float coverage=max(.73*fringeJet,1.-smoothstep(.015,.66+.16*impact-.17*split,core+grit));
        // Stretched gaps open in the suspended veil between ledges.
        // Keep the wet bed visible through them and rejoin at impacts.
        float gap=detail*(1.-impact)*smoothstep(.54,.83,veins.a+.24*(plume.r-.5));
        float fringe=1.-smoothstep(.69,1.,abs(x));
        float broken=smoothstep(.34,.91,froth+.34*impact);
        float air=coverage*(.08+.61*broken+.11*line)*(1.-.62*gap);
        float stain=.25*(1.-smoothstep(.33,.94,core+grit+.15*(rock.b-.5)));
        float wet=coverage*(.26+.51*foam)+stain;
        float alpha=mix(wet,air,layer)*fringe*smoothstep(0.,.064,a)*(1.-smoothstep(.945,1.,a));
        float light=.44+.46*foam+.16*layer+.13*impact+.37*(boil.b-.5)+.15*line+.19*rib;
        vec3 tint=mix(vec3(.028,.084,.116),foamLight(light),min(1.,.22+.79*foam+.23*layer));
        return vec4(tint,alpha);
      }
      void main(){
        if(d>4400.)discard;
        vec4 col=bank.w>1.5?pool():falling();
        col.a*=1.-smoothstep(2200.,4400.,d);
        if(col.a<.009)discard;
        gl_FragColor=col;
        #include <colorspace_fragment>
      }`
  });
  const air=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 plume,arc,skyline;
      varying vec4 vapor;
      varying float kind;
      varying float irradiance;
      varying vec2 rim;
      uniform vec4 skyWeights;
      uniform vec3 sunDir;
      uniform float time,wind;
      void main(){
        float age=fract(plume.x+time*plume.z);
        kind=floor(plume.w);
        vec3 p=position+arc.xyz*age;
        p.y+=arc.w*4.*age*(1.-age);
        // The longer-lived, finer spray has time to pick up the valley
        // wind. Use the same crosswind as the windshield wetness field.
        float drag=kind<.5?min(.94,.31/plume.z):.036*kind;
        p.xz-=vec2(1.,.29)*wind*age*age*drag;
        vec4 pos=modelViewMatrix*vec4(p,1.);
        vec2 drift=(viewMatrix*vec4(arc.xyz,0.)).xy;
        float size=plume.y*(.48+age*1.31);
        vec2 axis=drift/max(1.,length(drift));
        if(kind<.5){
          pos.xy+=(uv+axis*dot(uv,axis)*(.14+.39*age))*size;
        }else{
          // Align the breakup with instantaneous velocity, including the
          // reversal at the apex. Avoid a zero-length axis seen end-on.
          vec2 vel=drift+viewMatrix[1].xy*arc.w*4.*(1.-2.*age);
          vec2 tangent=length(vel)>.01?normalize(vel):vec2(0.,1.);
          vec2 normal=vec2(-tangent.y,tangent.x);
          size=plume.y*(1.-.48*age);
          pos.xy+=size*(normal*uv.x+tangent*uv.y*(1.+min(2.,length(vel)*.11)));
        }
        float fade=smoothstep(0.,.19,age)*(1.-smoothstep(.48,1.,age));
        fade*=smoothstep(.24,1.5,-pos.z/size)*(1.-smoothstep(1220.,3040.,-pos.z));
        irradiance=dot(skyline,skyWeights);
        rim=(viewMatrix*vec4(sunDir,0.)).xy;
        if(kind>.5)fade*=1.-smoothstep(230.,780.,-pos.z);
        vapor=vec4(uv,plume.x+age*.34,fract(plume.w)*fade);
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:lighting+`
      varying vec4 vapor;
      varying float kind;
      varying vec2 rim;
      void main(){
        if(vapor.w<.004)discard;
        vec4 roll=texture(noise,vec3(vapor.xy*.38,vapor.z));
        vec4 spray=texture(noise,vec3(vapor.xy*1.21+.24*roll.rg,vapor.z+.23));
        vec2 ragged=vapor.xy+.37*(roll.rb-.5)+.14*(spray.gb-.5);
        float veil=dot(ragged,ragged);
        float density=.57*roll.g+.42*roll.b+.42*spray.r+.20*spray.b;
        // Keep the broad mist continuous at range. Close to the foot,
        // resolve finer droplets travelling with each expanding puff.
        float fine=1.-smoothstep(.015,.061,fwidth(vapor.x));
        density+=fine*.54*(spray.a-.5);
        float alpha=smoothstep(.26,.92,density-.71*veil)
          *(1.-smoothstep(.59,1.,dot(vapor.xy,vapor.xy)));
        float glow=max(0.,dot(ragged,rim))*irradiance;
        if(kind>.5){
          // Broad torn clumps and smaller beads with a broken tail.
          vec2 bead=vec2(vapor.x,vapor.y-.28);
          float head=1.-smoothstep(.06,.27,dot(bead,bead));
          float tail=smoothstep(.54,.79,spray.g)*(1.-smoothstep(.1,.38,abs(bead.x)));
          tail*=smoothstep(-1.,-.36,vapor.y)*(1.-smoothstep(-.23,.14,vapor.y));
          float gap=abs(fract(3.5*bead.y+.32*roll.r)-.5);
          tail*=1.-fine*smoothstep(.18,.41,gap);
          alpha=kind<1.5?smoothstep(.17,.66,alpha):max(head,tail);
          glow+=.48*irradiance;
        }
        gl_FragColor=vec4(foamLight(.56+.42*roll.g+.25*spray.r+.48*glow),vapor.w*alpha);
        #include <colorspace_fragment>
      }`
  });
  falls.length=0;
  for(const site of sites){
    const {sheet,spray,mistCount,zone}=cascade(...site,ground);
    falls.push(zone);
    const water=new T.Mesh(sheet,mat),mist=new T.Mesh(spray,air);
    water.name='Glacier spillway';water.renderOrder=2;
    mist.name='Waterfall spray';mist.renderOrder=3;
    limitRange(water,4400);
    limitRange(mist,3040,mistCount);
    scene.add(water,mist);
  }
  return (t,w)=>{
    wind=6+9*(w.storm||0)+3*sin(t*.71);
    uniforms.time.value=t;uniforms.wind.value=wind;
    const fallback=fronts[w.storm>.5?2:w.gold>.5?1:0];
    const sun=w.sun||fallback.sun;
    uniforms.sunDir.value=sun;
    uniforms.diffuse.value.copy(w.ambient||fallback.ambient).multiplyScalar(1.09-.15*(w.storm||0));
    uniforms.direct.value.copy(w.sunlight||fallback.sunlight).multiplyScalar(.36);
    let sum=0;
    for(let i=0;i<4;i++){
      const d=max(0,1-suns[i].dot(sun))+.002;
      const weight=1/(d*d);
      weights.setComponent(i,weight);sum+=weight;
    }
    weights.multiplyScalar(1/sum);
  };
}
