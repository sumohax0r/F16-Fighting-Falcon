import {parkDriveway} from './driveway.js';
import {courtyard} from './courtyards.js';
import {machineShed} from './machine-shed.js';
import {dressLot} from './streetscape.js';
import {alderTower} from './alder-towers.js';
import {alderFrontage} from './alder-frontage.js';
import {summitTower} from './summit-towers.js';
import {summitFrontage} from './summit-frontage.js';
import {solanaTower} from './solana-towers.js';
import {solanaFrontage} from './solana-frontage.js';
import * as T from './three.module.js';
import {cities,cityLots,inCity,cityPlan} from './skyline-plan.js';
import {track} from './ruins.js';
import {createStreets,urbanFilm} from './skyroads.js';
import {createGlass,glassGLSL} from './skyglass.js';

let glass;
export function buzzCity(f){
  return glass&&f.pos.y<670&&inCity(f.pos.x,f.pos.z,50)?glass.buzz(f,f.time):0;
}
export function resetCity(){glass?.reset()}

const towersByCity=[alderTower,summitTower,solanaTower];
const homesByCity=[alderFrontage,summitFrontage,solanaFrontage];

// A coarse ray query against the real neighbouring blocks gives the glass
// a moving skyline. One texel per lot, refreshed only after a damage event.
function reflections(city,buildings){
  buildings=buildings.filter(b=>b.core);
  const data=new Float32Array(12*12*4);
  const plan=new T.DataTexture(data,12,12,T.RGBAFormat,T.FloatType);
  for(const b of buildings){
    const i=6+Math.floor((b.x-city.x)/120),j=6+Math.floor((b.z-city.z)/120);
    b.texel=(i+12*j)*4;
    data.set([b.w,b.d,0,b.glassId],b.texel);
  }
  function update(){
    let dirty=false;
    for(const b of buildings){
      const k=b.texel+2,y=b.destroyed?0:b.eaves-city.y;
      if(data[k]===Math.fround(y))continue;
      data[k]=y;dirty=true;
    }
    if(dirty)plan.needsUpdate=true;
  }
  update();
  const origin=new T.Vector3(city.x,city.y,city.z);
  // The survey records towers before frontage. Use their IDs rather
  // than a square in space that cuts through Summit's northern blocks.
  return {update,uniforms:{lotPlan:{value:plan},district:{value:origin},
    lastTower:{value:buildings.at(-1)?.glassId??-1}}};
}

function facade(uniforms,common,reflection){
  return new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,uniforms:{...uniforms,...glass.uniforms,...reflection.uniforms},
    vertexShader:`
      attribute vec3 surface;
      varying vec3 tint,relative;
      flat varying highp float code;
      void main(){
        tint=color;
        code=surface.z;
        relative=position-cameraPosition;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*relative,1.);
      }`,
    fragmentShader:common+glassGLSL+urbanFilm+`
      varying vec3 tint,relative;
      flat varying highp float code;
      uniform highp sampler2D lotPlan;
      uniform vec3 district;
      uniform float lastTower;
      // Step through the city grid in order, skipping the source block.
      // The returned distance is negative when the ray clears the roofs.
      float neighbour(vec3 p,vec3 ray,out vec4 wall){
        vec2 cell=floor(p.xz/120.);
        vec2 dir=mix(vec2(-1.),vec2(1.),step(vec2(0.),ray.xz));
        vec2 inv=dir/max(abs(ray.xz),vec2(.0001));
        vec2 nextEdge=((cell+.5+.5*dir)*120.-p.xz)*inv;
        for(int i=0;i<5;i++){
          bool x=nextEdge.x<nextEdge.y;
          vec2 offset=x?vec2(dir.x,0.):vec2(0.,dir.y);
          cell+=offset;
          nextEdge+=120.*offset*inv;
          if(any(greaterThan(abs(cell+.5),vec2(6.))))break;
          vec4 block=texelFetch(lotPlan,ivec2(cell+6.),0);
          if(block.z<1.)continue;
          vec2 delta=((cell+.5)*120.-p.xz)*inv;
          vec2 span=abs(inv)*block.xy;
          vec2 low=delta-span;
          float t=max(low.x,low.y);
          if(t>min(delta.x+span.x,delta.y+span.y))continue;
          vec3 hit=p+ray*t;
          if(hit.y>block.z||hit.y<0.)continue;
          wall=vec4(low.x>low.y?hit.z+district.z:hit.x+district.x,hit.y,block.w,low.x>low.y?1.:0.);
          return t;
        }
        return -1.;
      }
      float tenant(vec2 id){
        vec3 q=fract(id.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      // The desk sits in front of the rear wall. This second plane
      // gives a little parallax as the jet passes the window.
      float furnishing(vec2 point,vec2 footprint,float room,float unit){
        vec2 offset=point-vec2((room-.5)*.36,-.29);
        vec2 d=abs(offset)-vec2(.12+.16*unit,.081);
        float desk=1.-smoothstep(-footprint.x,footprint.x,max(d.x,d.y));
        vec2 screen=abs(offset-vec2(.034,.159))-vec2(.107,.073);
        float monitor=1.-smoothstep(-footprint.x,footprint.x,max(screen.x,screen.y));
        return max(desk,monitor*step(.45,unit));
      }
      float mirroredCloud(vec3 p,vec3 ray){
        vec3 sky=p+ray*max(.0,base+460.-p.y)/max(.125,ray.y);
        vec3 uv=(sky+vec3(clock*14.,0.,clock*4.))*vec3(.000063,.000066,.000063);
        vec4 n=textureLod(cloudMap,cloudParcel(uv),0.);
        float layer=textureLod(cloudMap,uv*vec3(.36,.12,.36)-.32,0.).g;
        float density=n.r*.71+n.g*.29+layer*.32-.968+.49*columnCover(uv.xz)+.16*(n.b-.51);
        return smoothstep(-.08,.12,density)*smoothstep(.04,.19,ray.y);
      }
      void main(){
        vec3 p=relative+cameraPosition;
        vec3 n=normalize(cross(dFdx(relative),dFdy(relative)));
        vec3 eye=normalize(-relative);
        float range=length(relative);
        vec3 local=p-district;
        float nearFade=1.-smoothstep(460.,1500.,range);
        float wet=nearFade>0.?mix(urbanDamp,surfaceFilm(p),nearFade):urbanDamp;
        float diffuse=max(0.,dot(n,sun));
        vec4 other;
        if(diffuse>.0&&range<1700.&&max(abs(local.x),abs(local.z))<660.&&neighbour(local,sun,other)>0.)
          diffuse*=smoothstep(750.,1700.,range);
        // Warm street bounce along the lower floors, with a narrow
        // strip of contact shading where the building meets the street.
        float recess=1.-.31*(1.-smoothstep(.12,3.8,local.y));
        vec3 light=ambient*(.53+.38*n.y)*recess+sunlight*(.042+.89*diffuse);
        if(fidelityTier>1.5)
          light+=sunlight*vec3(.046,.035,.021)*recess*(1.-smoothstep(4.,56.,local.y))*(1.-wet);
        vec3 lit=tint*light;
        if(code<-.5){
          float slat=code< -1.5?dot(p.xz,abs(n.zx))*.55:p.y*2.4;
          float fine=1.-smoothstep(.14,.61,fwidth(slat));
          lit*=.79+fine*(.56*step(.77,fract(slat))-.26);
          if(code< -2.5)lit+=vec3(1.,.035,.012)*night;
        }else if(code>.5){
          float id=floor((code-.75)*.25);
          float style=floor(code-.5)-4.*id;
          bool side=abs(n.x)>abs(n.z);
          vec2 uv=vec2(side?p.z:p.x,local.y)/vec2(2.8,3.8);
          vec2 cell=floor(uv),edge=abs(fract(uv)-.5);
          vec2 footprint=max(vec2(.001),fwidth(uv));
          float detail=1.-smoothstep(.25,1.,max(footprint.x,footprint.y));
          vec2 trim=vec2(style==1.?.416:.476,style==3.?.385:.454);
          vec2 span=clamp(.5+(trim-edge)/footprint,0.,1.);
          float pane=mix(4.*trim.x*trim.y,span.x*span.y,detail);
          float room=tenant(floor(cell*vec2(.5,1.))+id);
          float unit=tenant(cell+id);
          // Slight bowing displaces each pane's reflection without
          // moving the frame or the holes left by missing glass.
          vec2 inside=fract(uv);
          float reliefAmount=detail*nearFade*step(1.5,fidelityTier);
          float film=0.;
          vec2 tilt=reliefAmount*((inside-.5)*(.008+.015*room)+.008*(vec2(unit,room)-.5));
          if(fidelityTier>2.5&&wet>.01&&reliefAmount>.0){
            vec2 runoff=textureLod(earth,uv*vec2(.83,.08)+vec2(id*.097,.047*clock),
              max(0.,log2(max(footprint.x*425.,footprint.y*41.)))).rg;
            film=reliefAmount*wet*smoothstep(.44,.73,runoff.x+.16*runoff.y);
            tilt.x+=film*(runoff.g-.5)*.038;
          }
          vec3 paneNormal=normalize(n+vec3(n.z,0.,-n.x)*tilt.x+vec3(.0,tilt.y,.0));
          vec3 reflected=reflect(-eye,paneNormal);
          float fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
          float sky=smoothstep(.005,.105,reflected.y);
          vec3 horizon=mix(haze,zenith,smoothstep(.02,.77,reflected.y));
          if(fidelityTier>3.5&&nearFade>0.&&reflected.y>.04)
            horizon=mix(horizon,ambient*.65+sunlight*.37,.64*nearFade*mirroredCloud(p,reflected));
          vec3 mirror=mix(vec3(.042,.073,.059)*light,horizon,sky);
          if(range<1300.&&fidelityTier>.5){
            // Reflected ridges and treeline. Use the filtered height field
            // to let distant mountains slide past the mullions during a turn.
            float hill=(field(p.xz+reflected.xz*4300.,4.)-p.y)/4300.;
            float ridge=1.-smoothstep(hill-.01,hill+.004,reflected.y);
            mirror=mix(mirror,vec3(.065,.105,.11)*light,.78*ridge);
            float distanceToWall=fidelityTier>1.5?neighbour(local,reflected,other):-1.;
            if(distanceToWall>0.){
              vec2 address=other.xy/vec2(2.8,3.8);
              vec2 tile=abs(fract(address)-.5);
              vec2 edgeAA=min(vec2(.3),footprint*(1.+distanceToWall/max(2.,range)));
              vec2 line=smoothstep(vec2(.455,.4)-edgeAA,vec2(.455,.4)+edgeAA,tile);
              float border=max(line.x,line.y);
              float strength=1.-smoothstep(260.,780.,range+distanceToWall);
              vec3 reflectedWall=vec3(.053,.078,.095)+vec3(.085,.08,.072)*border*strength;
              reflectedWall+=.021*mod(other.z,4.);
              // Use the hit building's floor, suite and occupancy seeds.
              float occupied=tenant(floor(address*vec2(.5,1.))+other.z);
              float lamp=step(.8-.24*tenant(vec2(other.z,7.)),occupied);
              vec3 glow=vec3(.5,.34,.18)*night*strength*lamp*(1.-border);
              vec3 normalHit=-sign(reflected)*vec3(other.w,0.,1.-other.w);
              vec3 wallLight=ambient*.63+sunlight*max(.05,dot(normalHit,sun));
              vec3 building=reflectedWall*wallLight+glow;
              if(range+distanceToWall<380.){
                vec2 center=(floor(address)+.5)*vec2(2.8,3.8);
                vec3 point=vec3(center.x,center.y+district.y,center.x);
                float missing=shattered(other.z,point,normalHit);
                building*=1.-.86*missing*(1.-border)*(1.-smoothstep(240.,380.,range+distanceToWall));
              }
              mirror=mix(mirror,building,(.9-.4*smoothstep(400.,1300.,range))*(1.-smoothstep(1080.,1300.,range)));
            }
          }
          float rough=clamp(.19+reliefAmount*(.29*(room-.5)+.11*(unit-.5))+.27*film,.05,.77);
          float glare=pow(max(0.,dot(reflected,sun)),mix(470.,65.,rough));
          float polish=1.-.43*rough;
          vec3 glazing=tint*light*.26+mirror*(.52+.38*fresnel)*polish+
            sunlight*glare*polish*smoothstep(.0,.12,diffuse);
          // Subtle blinds, a recessed shadow below each lintel, and the
          // bright metal lower bead are visible on the closest fly-bys.
          float blind=step(.67,room)*step(.31+unit*.51,inside.y);
          float shadow=smoothstep(trim.y-.13,trim.y,inside.y-.5);
          float bead=1.-smoothstep(.01,.026+footprint.y,abs(inside.y-.5+trim.y-.024));
          glazing*=1.+detail*((room-.5)*.23-.53*shadow);
          glazing+=light*detail*(blind*vec3(.099,.084,.067)+.16*bead);
          float occupancy=tenant(vec2(id,7.));
          float lights=mix(.018+.073*occupancy,step(.8-.24*occupancy,room),detail)*
            (.018+.7*night+.23*gold)*(1.-smoothstep(3800.,9300.,range));
          glazing+=vec3(.98,.72,.41)*lights;
          bool masonry=id>lastTower;
          if(range<3200.){
            vec2 center=(cell+.5)*vec2(2.8,3.8);
            vec3 point=vec3(side?p.x:center.x,center.y+district.y,side?center.x:p.z);
            float broken=shattered(id,point,n);
            vec3 cavity=light*(.009+.014*room);
            float closeUp=detail*(1.-smoothstep(105.,380.,range));
            if(closeUp>0.){
              // Trace into a recessed bay. Side reveals occlude the rear
              // wall and the suspended ceiling as the view turns oblique.
              vec2 halfBay=masonry?vec2(.33):trim;
              vec2 ray=vec2(side?eye.z:eye.x,eye.y)/max(.12,dot(n,eye));
              vec2 back=inside-.5-ray*vec2(.55,.41);
              vec2 reveal=smoothstep(halfBay-footprint,halfBay+footprint,abs(back));
              float rear=(1.-reveal.x)*(1.-reveal.y);
              float ceiling=reveal.y*step(.0,back.y);
              float fixture=1.-smoothstep(.09,.09+footprint.x,abs(back.x));
              vec3 office=light*(.018+.042*rear+.029*ceiling);
              office+=vec3(1.,.83,.61)*lights*(.12*rear+.68*fixture*ceiling);
              if(fidelityTier>2.5){
                float suite=tenant(vec2(floor(cell.y),id));
                vec3 finish=mix(vec3(.69,.51,.36),vec3(.41,.56,.63),suite);
                office+=finish*rear*(.093*light+.32*lights);
                if(fidelityTier>3.5){
                  vec2 atDesk=inside-.5-ray*vec2(.23,.17);
                  float furniture=furnishing(atDesk,footprint,room,unit)*step(.28,room);
                  float drape=smoothstep(.2,.36,abs(atDesk.x))*step(.63,unit);
                  office*=1.-.85*furniture;
                  office+=finish*drape*(.15*light+.23*lights);
                }
              }
              // Venetian slats and weighted bottom rail, averaged out
              // before the slat spacing falls below two pixels.
              float slats=(fract(inside.y*24.)-.5)*(1.-smoothstep(.18,.5,24.*footprint.y));
              float rail=1.-smoothstep(.008,.016+footprint.y,abs(inside.y-.31-unit*.51));
              vec3 shade=light*step(.67,room)*(.11*rail+.09*blind*slats);
              glazing+=closeUp*(shade+office*(1.-blind)*(1.-fresnel));
              if(broken>.5){
                // The fractured rim stays in the gasket. A torn shade
                // hangs from its roller over the unreflective opening.
                vec2 gap=halfBay-edge;
                float dist=min(gap.x,gap.y);
                float along=gap.x<gap.y?inside.y:inside.x;
                float tooth=abs(fract(along*(5.+unit*5.)+unit)-.5);
                float cut=dist-.012-tooth*(.06+.13*unit);
                float aa=max(footprint.x,footprint.y);
                float rim=1.-smoothstep(-aa,aa,cut);
                float glint=1.-smoothstep(.004,.012+aa,abs(cut));
                float torn=blind*smoothstep(.68,.73,inside.y+.24*tooth);
                vec3 exposed=mix(office,light*vec3(.17,.14,.11)+shade,torn);
                cavity=mix(cavity,mix(exposed,glazing,rim)+light*.35*glint,closeUp);
              }
            }
            glazing=mix(glazing,cavity,broken);
          }
          vec3 frame=style==0.?vec3(.057,.072,.082):style==1.?vec3(.59,.54,.48):
            style==2.?vec3(.21,.18,.155):vec3(.39,.42,.44);
          float joint=step(.955,fract(uv.x/4.+.023))*detail;
          float seam=step(.985,fract(uv.y/6.+.007))*detail;
          float rib=style==1.?joint:style==3.?seam:style==2.?max(joint,seam):0.;
          if(masonry){
            // Masonry and smaller punched windows in residential districts.
            // Separate the sash from the render, and cast a short shadow
            // into each opening. Keep the lintel visible at shallow angles.
            vec2 halfPane=vec2(.21+.033*style,.26+.08*step(1.5,style));
            vec2 delta=edge-halfPane;
            float px=max(footprint.x,footprint.y);
            float gap=max(delta.x,delta.y);
            float opening=1.-smoothstep(-px*.5,px*.5,gap);
            float reveal=1.-smoothstep(.016,.056+px*.5,gap);
            float rail=1.-smoothstep(.012,.032+px,edge.x);
            float shade=smoothstep(.36,.48,inside.y)*step(.6,unit);
            frame=tint*(.81+.17*room);
            frame=mix(frame,vec3(.56,.51,.41),detail*reveal*.82);
            float siding=fract((side?p.z:p.x)*1.3);
            float brick=fract(p.y*3.8);
            float joint=max(step(.96,brick),step(.94,siding));
            frame*=1.-.15*joint*(1.-smoothstep(.026,.095,px));
            glazing*=.62+.31*shade;
            glazing=mix(glazing,frame*light,rail*detail*.68);
            pane=mix(4.*halfPane.x*halfPane.y,opening,detail);
            rib=0.;
          }
          lit=mix(frame*light*(.82+.18*detail),glazing,pane*(1.-rib));
        }else if(fidelityTier>1.5&&nearFade>0.){
          // Concrete aggregate and roof expansion joints run across
          // coplanar faces of each building, including the roof plant.
          vec2 coord=abs(n.y)>.5?p.xz:vec2(dot(p.xz,abs(n.zx)),p.y*.29);
          vec2 stone=textureLod(earth,coord/14.,max(.0,log2(range*.024))).rg;
          lit*=1.+nearFade*(.16*(stone.x-.5)-.12*wet);
          if(n.y>.82){
            vec2 edge=abs(mod(p.xz+2.4,4.8)-2.4);
            float px=max(.018,range*.001);
            float seam=1.-smoothstep(.019,.019+px,min(edge.x,edge.y));
            lit*=1.-.29*seam*min(1.,.07/px)*nearFade;
            vec3 r=reflect(-eye,n);
            float film=wet*nearFade*smoothstep(.27,.79,stone.g);
            lit=mix(lit,roadSky(r),film*(.062+.42*pow(1.-max(0.,dot(eye,n)),4.)));
          }
        }
        gl_FragColor=vec4(atmosphere(lit,p),1.);
        #include <colorspace_fragment>
      }`
  });
}

// Do not submit every chimney and window frame in a province on a
// distant flyby. Retain full silhouettes on the permanent mesh and sort
// fittings into neighbourhood-sized batches. Both belong to the same
// damage record, including when a strike lands outside the near range.
function frontageLayer(shell,detail){
  return {
    solid(P,x,y,z,w,h,d,...paint){
      const major=w*d>15||w*h>22||h*d>22;
      (major?shell:detail).solid(P,x,y,z,w,h,d,...paint);
    },
    face(color,points,...surface){
      const [a,b,c]=points;
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
      const u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
      const area=(y*w-z*v)**2+(z*u-x*w)**2+(x*v-y*u)**2;
      (area>121?shell:detail).face(color,points,...surface);
    }
  };
}

export function createSkyline(parent,uniforms,common,batch,register,addSolids,gardens){
  const all=[];
  const districts=cities.map(city=>{
    const layer=batch(),buildings=[],cells=new Map();
    gardens.push(...cityPlan(city).trees);
    for(const lot of cityLots(city)){
      const rise=lot.rise??0;
      const b=register(lot.x,lot.z,lot.w,lot.d,city.y+lot.h-rise,rise,lot.dx,lot.dz);
      b.glassId=all.length;
      b.core=lot.core;
      if(lot.core){
        const done=track(b,city.y,'office',[layer]);
        towersByCity[city.style](layer,b,city,lot.design);
        dressLot(layer,b,lot,city);
        done();
      }else{
        const tile=Math.floor((lot.x-city.x)/740)*64+Math.floor((lot.z-city.z)/740);
        if(!cells.has(tile)){
          const trim=batch();
          cells.set(tile,{trim,model:frontageLayer(layer,trim)});
        }
        const {trim,model}=cells.get(tile);
        const kind=lot.h<13?'house':lot.h<23?'apartment':'office';
        const done=track(b,city.y,kind,[layer,trim]);
        if(lot.spur)machineShed(model,trim,b,lot,city.style);
        else{
          homesByCity[city.style](model,b,lot,city);
          courtyard(trim,b,lot,city.style);
        }
        done();
        parkDriveway(trim,register,lot,city);
      }
      buildings.push(b);all.push(b);
    }
    const geometry=layer.geometry();
    addSolids(geometry);
    const streets=createStreets(parent,city,uniforms,common,buildings);
    const detail=[];
    for(const {trim} of cells.values()){
      const g=trim.geometry();
      if(!g)continue;
      addSolids(g);
      detail.push(g);
    }
    return {city,geometry,streets,buildings,detail,reflection:reflections(city,buildings)};
  });
  glass=createGlass(parent,all);

  for(const district of districts){
    const towers=new T.Mesh(district.geometry,facade(uniforms,common,district.reflection));
    towers.name=district.city.name+' · skyline';
    parent.add(towers);
    district.towers=towers;
    district.fittings=district.detail.map(g=>{
      const mesh=new T.Mesh(g,towers.material);
      mesh.name=district.city.name+' · frontage';
      parent.add(mesh);
      return mesh;
    });
    for(const b of district.buildings)b.facade=towers.material;
  }
  return (camera,time)=>{
    glass.update(time);
    const near=[610,940,1360][uniforms.quality.value]??940;
    for(const {towers,streets,geometry,reflection,fittings} of districts){
      const d=geometry.boundingBox.distanceToPoint(camera.position);
      towers.visible=d<34000;
      for(const mesh of fittings)mesh.visible=d<near&&mesh.geometry.boundingBox.distanceToPoint(camera.position)<near;
      streets.visible=d<27000;
      if(streets.visible){streets.userData.update();reflection.update()}
    }
  };
}
