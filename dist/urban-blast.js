import * as T from './three.module.js';
import {impactPoint} from './urban-impact.js';
import {sectionImpact} from './collapse.js';

const {min,max,floor,sin,cos,abs}=Math;
const soot=0,dust=1,flame=2,ember=3,chip=4;
const capacity=768;

function edgeDistance(w,d,u,v){
  return 1/max(abs(u)/w,abs(v)/d);
}

// Freeze launch points and contact times before the next crater changes the
// street. One draw covers the entire blast, including the smouldering lots.
export function urbanParticles(hits,time,origin,wave,ground){
  const site=[],travel=[],style=[];
  const lots=hits.map(hit=>({...hit,strike:impactPoint(hit.b,origin)}));
  const density=wave?.42:min(1,12/lots.length);
  if(lots.length>12)lots.sort((a,b)=>a.strike.distance-b.strike.distance);
  for(const {b,fall,foundation,strike} of lots){
    if(site.length>=capacity*4)break;
    const {x,z,w,d,dx,dz,kind}=b;
    let seed=floor(time*1903+x*317+z*59);
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function emit(type,X,Y,Z,delay,vx,vy,vz,life,radius,detail){
      if(site.length>=capacity*4)return;
      site.push(X,Y,Z,delay);
      travel.push(vx,vy,vz,life);
      style.push(type,radius,rand(),detail);
    }
    const car=kind==='car',size=car?2:min(11,(w+d)*.6);
    const level=(a,c)=>fall?.support?.floor?.(a,c)??(kind==='ship'?0:
      kind==='viaduct'||kind==='boathouse'||kind==='tower'||b.facade?b.bottom:max(b.bottom,ground(a,c)));
    const start=fall?.delay??0;
    if(!foundation){
      const n=max(3,floor((car?5:13)*density));
      for(let i=0;i<n;i++){
        const u=(rand()-.5)*w,v=(rand()-.5)*d;
        const a=x+dx*u-dz*v,c=z+dz*u+dx*v;
        const phase=i*2.4,r=size*1.32;
        emit(soot,a,level(a,c)+size*.25,c,start+i*13/n,
          -49+cos(phase)*r,30+size*(5+3*rand()),-16+sin(phase)*r,13,
          size*(.64+.55*rand()),i%3);
      }
    }

    if(fall){
      // Walk the actual oriented wall perimeter. Escape jets at the first
      // failing side give way to heavier fronts as upper storeys land.
      const n=max(6,floor((14+min(28,fall.height*.17))*density));
      const bearing=Math.atan2(fall.nz*dx-fall.nx*dz,fall.nx*dx+fall.nz*dz);
      for(let i=0;i<n;i++){
        const angle=bearing+i*2.39996,cu=cos(angle),cv=sin(angle);
        const reach=edgeDistance(w,d,cu,cv);
        const nx=cu*dx-cv*dz,nz=cu*dz+cv*dx;
        const X=x+nx*reach,Z=z+nz*reach,Y=level(X,Z)+.28;
        const late=i%2===1,q=late?.84+.16*rand():.04+.64*rand();
        const delay=i?sectionImpact(b,fall,X,Z,q):start;
        const r=size*(.58+.33*rand())*(late?1.36:.84);
        const spread=r*(1.65+1.45*rand());
        emit(dust,X,Y,Z,delay,nx*spread,r*(.6+.54*rand()),nz*spread,
          (late?4.6:2.6)+rand()*1.5,r,i%3);
        if(!wave&&i%3===0){
          const speed=5+10*rand();
          emit(chip,X,Y,Z,delay,nx*speed,6+6*rand(),nz*speed,1.28,.14+.26*rand(),i%2);
        }
      }
    }

    // The weapon already supplies the primary blast. Vent secondary fire
    // at the struck storey only. Undermined neighbours shed cold grit.
    if(foundation||wave||strike.distance>8+size)continue;
    const heading=Math.atan2(strike.z-z,strike.x-x);
    // Online strikes can carry just an interior point and approach bearing.
    // Continue that bearing to the exterior of the wall.
    if(fall&&strike.y<b.eaves){
      const nx=cos(heading),nz=sin(heading);
      const reach=edgeDistance(w,d,nx*dx+nz*dz,nz*dx-nx*dz);
      strike.x=x+reach*nx;strike.z=z+reach*nz;
    }
    const n=max(2,floor((car?2:5)*density));
    for(let i=0;i<n*3;i++){
      const a=heading+2.4*i,r=size*(.45+.44*rand());
      const delay=start+(i?rand()*.27:0),hot=i<n;
      const speed=hot?r*(1.1+rand()):10+24*rand();
      emit(hot?flame:ember,strike.x,strike.y,strike.z,delay,
        cos(a)*speed,hot?r*(1.24+rand()):5+16*rand(),sin(a)*speed,
        hot?.85+.6*rand():1.15+rand(),hot?r:.07+.11*rand(),i%3);
    }
  }
  const g=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  g.setAttribute('position',quad.attributes.position);
  g.index=quad.index;
  for(const [name,data] of Object.entries({site,travel,style}))
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(data),4));
  g.instanceCount=site.length/4;
  g.boundingSphere=new T.Box3().setFromBufferAttribute(g.attributes.site).getBoundingSphere(new T.Sphere());
  // Include the longest drifting soot column plus its expanded billboard.
  g.boundingSphere.radius+=200;
  return g;
}

export const urbanVertex=`
uniform float age;
attribute vec4 site,travel,style;
varying vec2 q;
varying vec4 swirl;
varying vec4 plume;
varying vec3 tint;
void main(){
  float dt=age-site.w,type=style.x,seed=style.z;
  bool smoke=type<.5,grit=type>2.5;
  if(dt<0.||(!smoke&&dt>=travel.w)||style.w>fidelityTier){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float phase=fract(dt/travel.w),outward=1.-pow(1.-phase,3.);
  float fade=(1.-smoothstep(.56,1.,phase))*(1.-smoothstep(29.,65.,age));
  vec3 p=site.xyz;
  float r=style.y;
  vec2 span=vec2(r);
  if(grit){
    p+=travel.xyz*((1.-exp(-dt*.78))/.78);
    p.y-=4.905*dt*dt;
  }else{
    float path=smoke?phase:outward;
    p.xz+=travel.xz*path;
    p.y+=travel.y*(phase*.68+path*.32);
    fade*=smoothstep(0.,smoke?.105:.045,phase);
    if(smoke)span*=.66+2.25*phase;
    else if(type<1.5)span*=vec2(1.33,.93)*(.24+1.31*outward);
    else span*=.42+1.18*outward;
  }
  vec4 center=modelViewMatrix*vec4(p,1.);
  fade*=smoothstep(.15,max(.65,span.x*.84),-center.z);
  fade*=1.-smoothstep(grit?620.:5200.,grit?1150.:7400.,-center.z);
  if(fade<.002){gl_Position=vec4(2.,2.,2.,1.);return;}
  q=position.xy;
  if(grit){
    vec3 velocity=travel.xyz*exp(-dt*.78)-vec3(0.,9.81*dt,0.);
    vec2 v=(modelViewMatrix*vec4(velocity,0.)).xy;
    vec2 axis=length(v)>.01?normalize(v):vec2(0.,1.);
    if(type<3.5)span.y+=min(1.15,.026*length(v));
    else{
      float spin=seed*6.28+dt*(7.+8.*seed);
      axis=vec2(cos(spin),sin(spin));
      span.y*=.44+.44*seed;
    }
    center.xy+=axis*q.y*span.y+vec2(axis.y,-axis.x)*q.x*span.x;
  }else{
    center.xy+=q*span;
    float angle=6.28*seed+(seed-.5)*5.4*phase;
    mat2 roll=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    swirl=vec4(roll*q*.21+vec2(seed*7.,seed-phase*.32),roll*(mat3(viewMatrix)*sun).xy);
  }
  vec3 pigment=smoke?vec3(.041,.039,.042):vec3(.39,.338,.279);
  if(type>1.5)pigment=vec3(.085,.071,.058);
  tint=atmosphere(pigment*(ambient+.57*sunlight),p);
  plume=vec4(seed,phase,type,fade);
  gl_Position=projectionMatrix*center;
}`;

export const urbanFragment=`
varying vec2 q;
varying vec4 swirl;
varying vec4 plume;
varying vec3 tint;
void main(){
  float seed=plume.x,t=plume.y,type=plume.z,alpha=plume.w;
  float r=dot(q,q);
  vec3 col=tint;
  if(type>2.5){
    if(type<3.5){
      alpha*=1.-smoothstep(.07,.95,r);
      col+=vec3(3.6,.89,.11)*(1.-t)*(.76+.24*q.y);
    }else{
      alpha*=1.-smoothstep(.8,1.,abs(q.x+.32*q.y)+.49*abs(q.y));
      col*=1.3+.54*sin(t*29.+seed*7.);
    }
  }else{
    vec4 billow=texture2D(earth,swirl.xy);
    float n=.68*billow.r+.32*texture2D(earth,swirl.xy*2.7+.11*billow.ba).g;
    float density=1.-smoothstep(.06,.91,r+.81*(.5-n));
    float rim=dot(swirl.zw,billow.ba-.5);
    col*=max(.26,.66+.63*n+.29*q.y+.82*rim);
    alpha*=density*(1.-smoothstep(.74,1.,r));
    if(type>1.5){
      float heat=clamp(1.21-1.28*t-.42*r+.88*(n-.5),0.,1.);
      col+=heat*mix(vec3(1.43,.119,.009),vec3(3.7,2.46,.86),heat*heat);
      alpha*=.87;
    }else alpha*=type<.5?.51:.56;
  }
  if(alpha<.005)discard;
  gl_FragColor=vec4(col,alpha);
  #include <colorspace_fragment>
}`;
