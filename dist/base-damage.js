import * as T from './three.module.js';
import {airport,carrier} from './airfields.js';
import {airborne} from './airborne.js';

// Persistent damage follows the server's hit points, even on a late join.
// The transient blast still appears at the actual impact. Secondary fires
// start in exposed equipment and spread to adjacent lifts and aprons.
// Each row is local X, Z, fire radius and fraction of total damage.
const lifts=[
  [-30,-29,3,0],[32.4,-59,3.8,.19],[-29,68,3,.39],[32.2,54,4,.57],
  [32.5,27,4.3,.78],[-29,-78,3.5,.91],[0,1,12,.999]
].map(([x,z,size,threshold])=>[x*carrier.scale,z*carrier.scale,size,threshold]);
const aprons=[
  [342,-1124,10,0],[338,225,12,.19],[-293,-330,9,.39],
  [344,791,11,.57],[-208,125,10,.78],[346,-410,13,.91],[0,12,26,.999]
];
const smokeCount=13,coreCount=3,jetCount=6,cinderCount=12;
const jetStart=smokeCount+coreCount,cinderStart=jetStart+jetCount;
const faces=1+cinderStart+cinderCount;

// One immutable instance stream per damaged base. The server clock drives
// all ascent and turbulence. Each successive damage tier enables another
// contiguous range of quads without uploading new buffers.
function fires(landscape,base,sites,volume){
  const g=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);
  g.index=quad.index;
  g.setAttribute('position',quad.attributes.position);
  const data=[],seeds=[];
  for(const [i,[x,z,size]] of sites.entries()){
    for(let j=0;j<faces;j++){
      data.push(x,z,size,Math.sign(x)||1);
      seeds.push(i*5.729+1.9,j-1);
    }
  }
  g.setAttribute('site',new T.InstancedBufferAttribute(new Float32Array(data),4));
  g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),2));
  g.boundingSphere=new T.Sphere(new T.Vector3(0,95,0),base===carrier?520:1600);
  const uniforms={clock:{value:0},damage:{value:0},volume:{value:volume},
    haze:{value:new T.Color()},fog:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-2,polygonOffsetUnits:-4,
    vertexShader:`
      attribute vec4 site;
      attribute vec2 seed;
      uniform float clock,damage;
      varying vec2 q;
      varying vec4 effect;
      varying float range;
      void main(){
        float radius=site.z*(.74+.44*damage);
        float index=seed.y;
        vec3 p=vec3(site.x,.085,site.y);
        q=position.xy;
        vec4 v;
        if(index<0.){
          // Soot extends along the seams in the surface.
          p.xz+=vec2(q.x,-q.y)*radius*vec2(1.32,2.4);
          v=modelViewMatrix*vec4(p,1.);
          effect=vec4(seed.x,-1.,0.,.84);
        }else if(index>=${jetStart}.){
          // Local fuel pockets at the edge of the pool. Cinders drift
          // downwind out of these same pockets with the larger plume.
          bool cinder=index>=${cinderStart}.;
          float pocket=mod(index-${jetStart}.,${jetCount}.);
          float a=seed.x+6.2831853*pocket/${jetCount}.;
          vec2 radial=vec2(cos(a),sin(a));
          float salt=seed.x+index*3.481;
          float t=fract(salt+clock*((cinder?.48:1.26)+.23*sin(salt)));
          float life=smoothstep(0.,.14,t)*(1.-smoothstep(.48,1.,t));
          float rise=cinder?t*(6.4-3.9*t):.26+t*(.92+.32*cos(a));
          vec2 wind=vec2(.27*site.w,-.15);
          vec2 curl=vec2(sin(salt+5.*t),cos(salt));
          p.xz+=radius*(radial*(.53+.13*sin(a*4.))+wind*rise*t+.12*t*curl);
          p.y+=radius*rise;
          v=modelViewMatrix*vec4(p,1.);
          float lod=1.-smoothstep(80.,180.,-v.z/radius);
          if(lod<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
          float scale=radius*(cinder?.024:.36-.18*t);
          if(cinder){
            // Follow the projected velocity as the ember arcs over.
            float lift=6.4-7.8*t;
            vec2 drift=wind*(rise+t*lift)+.12*curl+.6*t*vec2(curl.y,-curl.x);
            vec2 speed=(modelViewMatrix*vec4(drift.x,lift,drift.y,0.)).xy;
            vec2 axis=length(speed)>.001?normalize(speed):vec2(0.,1.);
            v.xy+=scale*(q.x*vec2(axis.y,-axis.x)+q.y*axis*(1.+.48*length(speed)));
          }else{
            v.xy+=q*scale*vec2(1.,1.78);
          }
          effect=vec4(salt+t*.55,cinder?2.:1.,t,life*lod*smoothstep(.1,.7,-v.z/radius));
        }else{
          bool flame=index>=${smokeCount}.;
          float salt=seed.x+index*4.967;
          float t=fract(clock*(flame?.93:.078)+seed.x+
                        (flame?(index-${smokeCount}.)/${coreCount}.:index/${smokeCount}.));
          float life=smoothstep(0.,.11,t)*(1.-smoothstep(.52,1.,t));
          float spread=t*(flame?.38:1.65);
          float rise=radius*t*(flame?2.15:26.);
          p.y+=rise+.37*radius;
          // A slight outward drift puts the darkest part of the column
          // outside both return paths until the final, disabling hit.
          p.xz+=radius*spread*vec2(cos(salt),sin(salt));
          p.xz+=rise*vec2(site.w*(.21+.44*t),-.36*t);
          float scale=radius*(flame?.94-.46*t:1.04+6.2*t);
          v=modelViewMatrix*vec4(p,1.);
          float nearFade=smoothstep(scale*.35,scale*1.22,-v.z);
          if(flame){
            v.xy+=q*scale*vec2(1.,1.58);
          }else{
            float a=.4*clock+salt;
            q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
            v.xy+=position.xy*scale;
          }
          effect=vec4(salt+t*(flame?.38:.75),flame?1.:0.,t,life*nearFade);
        }
        range=length(v.xyz);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D volume;
      uniform float fog,clock;
      uniform vec3 haze;
      varying vec2 q;
      varying vec4 effect;
      varying float range;
      void main(){
        float r=dot(q,q);
        if(r>=1.||effect.w<.003) discard;
        vec3 coord=vec3(q*.265,effect.x);
        if(effect.y>.5&&effect.y<1.5){
          // Draw fuel upward through the flame and pinch its upper edge.
          coord.y-=effect.z*.48;
          coord.x*=1.+.72*max(0.,q.y);
        }
        vec3 roll=texture(volume,coord).rgb;
        float detail=texture(volume,coord*2.97+roll*.14).g;
        float shape=dot(roll,vec3(.66,.09,.22))+.37*detail;
        float density=smoothstep(.12,.75,shape-r*.71)*(1.-smoothstep(.6,1.,r));
        vec3 col;
        if(effect.y<-.5){
          // Static blast scar with a jagged lip, radial spalling and
          // glowing seams inside the carbonised pool. Only heat flickers.
          float scar=length(q*vec2(1.,1.62))+.26*(.55-shape);
          float lip=1.-smoothstep(.015,.087,abs(scar-.44));
          float rays=sin(atan(q.y+.00001,q.x)*17.+detail*4.+effect.x);
          float split=smoothstep(.89,1.,rays)*(1.-smoothstep(.42,.82,scar));
          float hot=(1.-smoothstep(.12,.51,scar))*smoothstep(.51,.74,shape+.18*split);
          col=vec3(.017,.012,.009)+vec3(.13,.104,.082)*lip*detail*(1.-split);
          col+=vec3(1.84,.19,.009)*hot*(.81+.19*sin(effect.x+detail*8.+clock*5.));
          density=max(split,1.-smoothstep(.05,.79,r+.41*(.6-shape)));
        }else if(effect.y<.5){
          col=vec3(.031,.029,.028)+vec3(.082,.088,.098)*(.58+.49*q.y+detail)*r;
          col+=vec3(2.,.27,.012)*(1.-smoothstep(.05,.27,effect.z))*density;
          density*=.82;
        }else if(effect.y>1.5){
          col=mix(vec3(5.,1.86,.27),vec3(.88,.074,.008),effect.z);
          density=1.-smoothstep(.04,.87,r);
        }else{
          float heat=smoothstep(.29,.89,shape-.52*r-.26*effect.z);
          col=vec3(.96,.062,.008)+vec3(4.1,1.47,.24)*heat*heat;
          density*=1.28;
        }
        float visibility=exp(-range*range*fog*fog);
        gl_FragColor=vec4(mix(haze,col,visibility),min(1.,effect.w*density)*visibility);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  mesh.name=base===carrier?'Carrier deck fires':'Airfield fires';
  mesh.position.set(base.x,base.y,base.z);
  mesh.renderOrder=4;
  landscape.add(mesh);
  airborne(mesh);
  return mesh;
}

export function createBaseDamage(landscape,volume){
  const sides=[
    {team:'red',base:carrier,sites:lifts,reach:25000},
    {team:'blue',base:airport,sites:aprons,reach:29000}
  ];
  let visible=false;
  return (m,f,camera)=>{
    const b=m.battle;
    if(!b&&!m.practiceFires&&!visible)return;
    visible=false;
    for(const side of sides){
      const {team,base,sites,reach}=side;
      const marks=!b&&m.practiceFires?.[team];
      const loss=marks?.length ? .45 : b?.maxHp>0?Math.min(1,1-b.hp[team]/b.maxHp):0;
      if(!(loss>0)||camera.position.distanceToSquared(base)>=reach*reach){
        if(side.mesh)side.mesh.visible=false;
        continue;
      }
      const mesh=side.mesh??=fires(landscape,base,sites,volume);
      mesh.visible=visible=true;
      let count=1;
      while(count<sites.length&&loss>=sites[count][3])count++;
      // Solo practice uses actual impact positions. Reset the same instance
      // buffer to the fixed battle layout on a later multiplayer flight.
      const layout=marks||sites;
      if(side.layout!==layout){
        if(side.layout||marks){
          const attr=mesh.geometry.attributes.site;
          for(let k=0;k<layout.length;k++){
            const [x,z,size]=layout[k];
            for(let j=0;j<faces;j++)attr.setXYZW(k*faces+j,x,z,size,Math.sign(x)||1);
          }
          attr.needsUpdate=true;
        }
        side.layout=layout;
      }
      mesh.geometry.instanceCount=(marks?marks.length:count)*faces;
      const u=mesh.material.uniforms;
      u.clock.value=m.networkFrame?.time??f.time;
      u.damage.value=loss;
      u.fog.value=landscape.fog?.density??0;
      if(landscape.fog)u.haze.value.copy(landscape.fog.color);
    }
  };
}
