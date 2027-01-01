import * as T from './three.module.js';
import {crewWash} from './ground-repair.js';

const unit=x=>Math.max(0,Math.min(1,x));
const maps=new Map();

// Both maps cover about two metres of skin. Wrap the height field before
// differentiating so the normal and the polyurethane grain tile together.
// One pair serves every paint scheme, moving surface and aircraft copy.
export function finishMaps(compact){
  const size=compact?512:1024;
  if(maps.has(size))return maps.get(size);
  const count=size*size,mask=size-1;
  const height=new Float32Array(count),normals=new Uint8ClampedArray(count*4);
  const finish=new Uint8ClampedArray(count*4);
  let seed=532141;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const noise=new Float32Array(128*128);
  for(let i=0;i<noise.length;i++)noise[i]=random()-.5;
  function sample(u0,v0,nx,ny){
    const x=u0*nx,y=v0*ny;
    const a=x|0,b=y|0,u=x-a,v=y-b;
    const l=a&127,r=(a+1)&(nx-1)&127,t=(b&127)*128,s=((b+1)&(ny-1)&127)*128;
    return (1-v)*(noise[t+l]*(1-u)+noise[t+r]*u)+v*(noise[s+l]*(1-u)+noise[s+r]*u);
  }
  for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){
    const u=x/size,v=y/size;
    const peel=sample(u,v,256,256),grain=random()-.5;
    const coat=sample(u,v,16,32),streak=sample(u,v,8,128);
    height[i]=peel*1.35+grain*.41+coat*2.1+streak*.58;
    // R is airborne dust, G linear roughness, B mineral deposits and
    // A the broken edge of a chip. These channels never store paint RGB.
    const p=i*4;
    finish[p]=113+153*streak+83*coat+54*peel+43*grain;
    finish[p+1]=128+84*peel+61*grain+83*coat+68*streak;
    finish[p+2]=90+114*sample(u,v,64,32)+78*streak+92*grain;
    finish[p+3]=109+102*peel+107*grain+61*streak;
  }
  // Occasional lengthwise scuffs. Pitch and length are independent of
  // the paint resolution and the repeats have no clipped boundaries.
  for(let i=0;i<820;i++){
    const x=random()*size|0,y=random()*size|0;
    const length=(.003+.086*random()**3)*size,drift=.12*(random()-.5);
    for(let j=0;j<length;j++){
      const k=((x+j)&mask)+size*((y+Math.round(j*drift))&mask);
      finish[4*k+3]=182+random()*73;
      finish[4*k+1]*=.76;
      height[k]-=.39;
    }
  }
  // A bead leaves a narrow, tapering wake along the airflow. Store the
  // path in the mineral channel so salt remains where the water dried.
  // Use the same pattern at either resolution and wrap both axes.
  seed=70135;
  for(let i=0;i<510;i++){
    const x=random()*size|0,y=random()*size|0;
    const reach=2+Math.floor(size*(.003+.063*random()**3));
    const drift=(random()-.5)*.085;
    for(let j=0;j<reach;j++){
      const k=((x+j)&mask)+size*((y+Math.round(j*drift))&mask);
      const strength=1-j/reach;
      finish[4*k+2]+=strength*(j<2?180:110);
    }
  }
  for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++,i++){
    const a=(height[y*size+((x-1)&mask)]-height[y*size+((x+1)&mask)])*.63;
    const b=(height[((y-1)&mask)*size+x]-height[((y+1)&mask)*size+x])*.63;
    const z=127.5/Math.sqrt(1+a*a+b*b);
    normals[4*i]=127.5+a*z;normals[4*i+1]=127.5+b*z;
    normals[4*i+2]=127.5+z;normals[4*i+3]=255;
  }
  function tile(pixels,name){
    const t=new T.DataTexture(new Uint8Array(pixels.buffer),size,size);
    t.name=name;
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=2;t.needsUpdate=true;
    return t;
  }
  const pair={normalMap:tile(normals,'Enamel normal'),roughnessMap:tile(finish,'Enamel roughness and wear')};
  maps.set(size,pair);
  return pair;
}

// The broader relief follows the actual drawn joints, never the letters,
// flags or camouflage. R is height, G abrasion exposure, B trapped dirt.
// At half paint resolution we can still resolve the width of a rivet row.
export function panelProfile(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w/2;canvas.height=h/2;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#800000';ctx.fillRect(0,0,w/2,h/2);
  const texture=new T.CanvasTexture(canvas);
  texture.name='Joints, abrasion and runoff';texture.anisotropy=2;
  function align(paint){
    const m=paint.getTransform?.();
    if(m)ctx.setTransform(.5*m.a,.5*m.b,.5*m.c,.5*m.d,.5*m.e,.5*m.f);
    return ctx;
  }
  function joint(paint,points,closed,dots){
    align(paint);
    ctx.beginPath();
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i];
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    if(closed){
      ctx.closePath();
      // Removable covers get polished to different degrees by handling.
      // Keep the value below the wear threshold of an actual exposed lip.
      const [x,y]=points[0];
      const polish=1+Math.floor(Math.abs(x*83+y*41))%3;
      ctx.fillStyle=`rgb(128,${polish*18},0)`;ctx.fill();
    }
    // Low shoulder, burnished lip and recessed seal. The broad shoulder
    // keeps the bevel in the lower mip levels after the rivets disappear.
    ctx.strokeStyle='#83402a';ctx.lineWidth=.058;ctx.stroke();
    ctx.strokeStyle='#94aa45';ctx.lineWidth=.029;ctx.stroke();
    ctx.strokeStyle='#2732f2';ctx.lineWidth=.011;ctx.stroke();
    if(dots){ctx.fillStyle='#37bac2';ctx.beginPath()}
  }
  function rivet(x,y){
    ctx.moveTo(x+.008,y);ctx.arc(x,y,.008,0,Math.PI*2);
  }
  return {texture,align,joint,rivet,seal:()=>ctx.fill()};
}

// Accumulate distance-dependent soil separately from salt/mineral residue.
// Use elapsed flight time so a frozen inspector cannot bake on more dirt.
function soilState(){
  let time=-1,fuel,dust=0,salt=0,water=0,wash,washed=0;
  const amounts=new T.Vector3();
  return (f,w,dt,spray)=>{
    const now=f.time??time+dt;
    if(now<time)dust=salt=water=0;
    const elapsed=time<0?dt:Math.min(dt,now-time);
    time=now;
    // Follow ground service even with full tanks or skipped render frames.
    // A tanker transfer in flight must leave the surface history intact.
    const crew=crewWash(f);
    if(crew!==wash){wash=crew;washed=0}
    if(crew&&crew.progress>washed){
      const retain=(1-crew.progress)/(1-washed);
      dust*=retain;salt*=retain;washed=crew.progress;
    }else if(!crew&&f.grounded&&f.speed<=1&&f.fuel>fuel)dust=salt=0;
    fuel=f.fuel;
    if(elapsed>0&&!f.crashed&&!f.title&&!f.portrait){
      const speed=f.speed||0,rain=unit(w?.rain||0);
      const travel=f.grounded?Math.max(0,speed-1):0;
      const rate=f.surface==='grass'?.0024:f.surface==='carrier'?.00013:.00029;
      const rubber=.00026*unit((f.touch||0)+(f.brake||0));
      const dirt=travel*(rate+rubber)*(1-.58*rain);
      const sea=!f.grounded&&f.agl<11&&f.pos&&f.ground?.(f.pos.x,f.pos.z)<0?
        unit(1-f.agl/11)*unit((speed-47)/158):0;
      const mist=unit(sea+spray)*.088+travel*(rain*.00055+(f.surface==='carrier'?.00032:0));
      const wash=rain*(.043+.098*unit(speed/165));
      // Runoff sheds quickly in the slipstream. Integrate the competing
      // rates together so a long frame cannot jump past saturation.
      if(water>0||rain>0||mist>0){
        const soak=rain*1.8+mist*6;
        const rate=soak+.043+.41*unit(speed/210);
        water+=(soak/rate-water)*(1-Math.exp(-rate*elapsed));
        if(water<.0001&&!soak)water=0;
      }
      // Approach saturation and rinse concurrently, including on wet
      // pavement. Dry flight by itself never erases accumulated grime.
      if(dirt+wash>0)dust+=(dirt/(dirt+wash)-dust)*(1-Math.exp(-(dirt+wash)*elapsed));
      if(mist+wash>0)salt+=(mist/(mist+wash)-salt)*(1-Math.exp(-(mist+wash)*elapsed));
    }
    return amounts.set(dust,salt,water);
  };
}

export function aircraftFinish(compact){
  const maps=finishMaps(compact);
  const switches=new T.Vector3(1,1,1),soil=new T.Vector2(),water={value:0};
  const flights=new WeakMap();
  function surfaceEffects(effects,f,weather,dt=0,spray=0){
    switches.set(effects?.normals===false?0:1,effects?.roughness===false?0:1,effects?.wear===false?0:1);
    let step=flights.get(f);
    if(!step){step=soilState();flights.set(f,step)}
    const amount=step(f,weather,dt,spray);
    water.value=switches.y*amount.z;
    if(effects?.grime===false)soil.set(0,0);
    else soil.copy(amount);
  }
  function enamel(name,metalness,roughness,skin,tilesX,tilesY,deposition){
    const m=new Enamel({name,metalness,roughness,vertexColors:true});
    if(!skin)return m;
    // Keep the original UV channel on the bump input for detached skin
    // geometry. Only the panel height channel contributes to its relief.
    m.map=m.bumpMap=skin.map;
    m.normalMap=maps.normalMap;m.roughnessMap=maps.roughnessMap;
    m.uniforms={panelProfile:{value:skin.profile},coatDetail:{value:switches},
      coatSoil:{value:soil},coatWater:water,coatSpan:{value:new T.Vector3(tilesX,tilesY,deposition)}};
    return m;
  }
  return {enamel,surfaceEffects};
}

// Three's base material copy omits onBeforeCompile. Keep the same program,
// maps and control uniforms on skin fragments cut free by battle damage.
class Enamel extends T.MeshStandardMaterial{
  copy(source){
    super.copy(source);this.uniforms=source.uniforms;
    return this;
  }
  parked(){
    const m=this.clone();
    m.uniforms={...this.uniforms,coatSoil:{value:new T.Vector2()},coatWater:{value:0}};
    m.color.set(0xffffff);
    return m;
  }
  customProgramCacheKey(){return this.map?'weathered skin':'weathered hardware'}
  onBeforeCompile(shader){
    if(this.map){
      Object.assign(shader.uniforms,this.uniforms);
      // The same wing chart appears on the top and underside. Follow the
      // airframe's own normals so the wheel spray stays underneath in a roll.
      shader.vertexShader='varying float vSprayExposure;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float underside=smoothstep(-.83,.78,-normal.y);
        float roots=1.-smoothstep(1.21,3.1,abs(position.x));
        vSprayExposure=.32+.63*underside+roots*(.13+.36*underside);
      `);
    }
    shader.fragmentShader=`
      #ifdef USE_MAP
        uniform sampler2D panelProfile;
        uniform vec3 coatDetail;
        uniform vec2 coatSoil;
        uniform float coatWater;
        uniform vec3 coatSpan;
        varying float vSprayExposure;
      #endif
    `+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=roughness;
        float varnish=.89;
        #ifdef USE_MAP
          vec2 chartUV=vMapUv*abs(coatSpan.xy);
          // The wing chart runs spanwise. Keep runoff pointed aft.
          bool wingChart=coatSpan.x<0.;
          vec2 grainUV=wingChart?vec2(-chartUV.y,chartUV.x):chartUV;
          bool soiled=any(greaterThan(coatSoil,vec2(.0001)));
          vec3 joint=vec3(.5,0.,0.);
          vec4 coat=vec4(.5);
          if(any(greaterThan(coatDetail,vec3(0.)))||soiled)
            joint=texture2D(panelProfile,vMapUv).rgb;
          if(coatDetail.y+coatDetail.z>0.||soiled)
            coat=texture2D(roughnessMap,grainUV);
          float rub=coatDetail.z*max(0.,(joint.g-.215)*1.274);
          float chips=rub*smoothstep(.67,.94,coat.a);
          float primerEdge=rub*smoothstep(.49,.72,coat.a)-chips;
          float stain=joint.r-.5;
          float grain=(coat.g-.5)*coatDetail.y;
          float exposed=coatSpan.z*vSprayExposure;
          float catchment=exposed*(.42+joint.b*.69+joint.g*.12);
          float dirt=clamp(coatSoil.x*catchment*(.09+2.12*coat.r),0.,.79);
          float residue=clamp(coatSoil.y*catchment*(.08+1.96*coat.b),0.,.71);
          float waterFilm=coatWater*clamp(.53+.67*coat.b+.24*joint.b-.16*vSprayExposure,0.,1.);
          diffuseColor.rgb*=1.+.049*rub-.09*coatDetail.z*joint.b;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.36,.20),.26*primerEdge);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.67,.60),.68*chips);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.057,.036),dirt*.72);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.56,.49),residue*.44);
          diffuseColor.rgb*=1.-.102*waterFilm;
          varnish=clamp(.88+coatDetail.z*stain*.57-.19*grain-.36*dirt-.17*residue+.19*waterFilm,.33,1.12);
          roughnessFactor+=coatDetail.y*(grain*.39+.12*joint.b-.19*joint.g-.15*chips+.21*dirt+.16*residue);
          roughnessFactor=mix(max(.22,roughnessFactor),.21,waterFilm);
        #endif
      `)
      .replace('#include <normal_fragment_maps>',`
        #ifdef USE_NORMALMAP_TANGENTSPACE
          if(coatDetail.x>0.){
            vec3 filmNormal=texture2D(normalMap,grainUV).xyz*2.-1.;
            if(wingChart)filmNormal.xy=vec2(filmNormal.y,-filmNormal.x);
            float facing=abs(dot(normal,normalize(vViewPosition)));
            float relief=smoothstep(.09,.48,facing);
            normal=normalize(tbn*vec3(.106*relief*filmNormal.xy,filmNormal.z));
            vec2 slope=vec2(dFdx(stain),dFdy(stain));
            normal=perturbNormalArb(-vViewPosition,normal,.28*relief*slope,faceDirection);
          }
        #endif
      `)
      .replace('#include <opaque_fragment>',`
        float luminanceDirect=dot(reflectedLight.directSpecular,vec3(.2126,.7152,.0722));
        vec3 enamelSpec=reflectedLight.directSpecular*varnish/(1.+.712*luminanceDirect);
        outgoingLight=totalDiffuse*mix(.944,varnish,.41)+enamelSpec+reflectedLight.indirectSpecular+totalEmissiveRadiance;
        #if NUM_DIR_LIGHTS > 0 && defined(USE_MAP)
          // A high sunlit cloud bank reflected in the clear coat. The long
          // broad lobe follows the sky, so the streak travels around a
          // curved leading edge rather than remaining painted in place.
          vec3 sight=normalize(vViewPosition);
          vec3 skyRay=inverseTransformDirection(reflect(-sight,normal),viewMatrix);
          vec3 sunward=inverseTransformDirection(directionalLights[0].direction,viewMatrix);
          vec3 bank=normalize(vec3(.765*sunward.x-.643*sunward.z,
            .435+.61*sunward.y,.643*sunward.x+.765*sunward.z));
          float separation=max(0.,1.-dot(skyRay,bank));
          float elevation=skyRay.y-bank.y;
          float streak=exp(-16.*separation-31.*elevation*elevation);
          float fleck=exp(-88.*separation-173.*elevation*elevation);
          float reflection=mix(.024,.105,1.-smoothstep(.16,.235,metalness));
          float brushed=clamp(varnish-grain*.47+coatDetail.z*stain*.71,.24,1.27);
          // A narrow sky reflection rolls around curved shoulders at
          // grazing angles. It broadens as the coat loses its polish.
          float coatRim=1.-clamp(dot(normal,sight),0.,1.);
          float skyBand=1.-smoothstep(.015,.09+.48*roughnessFactor,abs(skyRay.y-.075));
          vec3 skyGlint=vec3(.62,.81,1.)*skyBand*coatRim*coatRim*(.17+.43*waterFilm);
          outgoingLight+=directionalLights[0].color*reflection*brushed*(.59*streak+.55*fleck+skyGlint);
        #endif
        #include <opaque_fragment>
      `);
  }
}
