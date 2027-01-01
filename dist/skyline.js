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
import {roofMaterials} from './roof-materials.js';

let glass;
export function buzzCity(f){
  return glass&&f.pos.y<670&&inCity(f.pos.x,f.pos.z,50)?glass.buzz(f,f.time):0;
}
export function applyGlassPass(record){
  return glass?.replay(record)??0;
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
    cityStyle:{value:city.style},
    lastTower:{value:buildings.at(-1)?.glassId??-1}}};
}

function facade(uniforms,common,reflection){
  return new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,
    uniforms:{...uniforms,...glass.uniforms,...reflection.uniforms},
    vertexShader:`
      attribute vec3 surface;
      varying vec3 tint,relative;
      varying vec2 panel;
      flat varying highp float code;
      void main(){
        tint=color;
        panel=surface.xy;
        code=surface.z;
        relative=position-cameraPosition;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*relative,1.);
      }`,
    fragmentShader:common+glassGLSL+urbanFilm+roofMaterials+`
      varying vec3 tint,relative;
      varying vec2 panel;
      flat varying highp float code;
      uniform highp sampler2D lotPlan;
      uniform vec3 district;
      uniform float lastTower,cityStyle;
      // Keep the obstruction measured against the real wall. Microfacets
      // change the sky fill and direct light, never the neighbour query.
      vec3 lightChange(vec3 n,vec3 mapped,float shadow,float recess){
        return ambient*(.38*recess*(mapped.y-n.y))+
          sunlight*(.89*shadow*(max(0.,dot(mapped,sun))-max(0.,dot(n,sun))));
      }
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
      // Integrate the nearest strip and the part of its neighbour that
      // enters this pixel. Filter each axis on its own. At a grazing angle
      // several windows can fit in a pixel while floors are still distinct.
      vec2 facadeCoverage(vec2 edge,vec2 halfWidth,vec2 footprint){
        vec2 width=min(footprint,vec2(1.));
        vec2 radius=.5*width+halfWidth;
        vec2 overlap=clamp(radius-edge,vec2(0.),min(width,2.*halfWidth));
        overlap+=max(radius+edge-1.,vec2(0.));
        return mix(overlap/width,2.*halfWidth,smoothstep(vec2(.37),vec2(.85),width));
      }
      // A separate plane in front of the rear wall gives furniture
      // parallax as the jet passes. Mask narrow shelves independently.
      float interiorRect(vec2 point,vec2 halfSize,vec2 footprint){
        vec2 coverage=clamp(.5+(halfSize-abs(point))/footprint,0.,1.);
        return coverage.x*coverage.y;
      }
      float furnishing(vec2 point,vec2 footprint,float room,float unit){
        vec2 offset=point-vec2((room-.5)*.42,-.29);
        if(unit<.32){
          vec2 cabinet=offset-vec2(.16,.109);
          float doors=interiorRect(cabinet,vec2(.145,.266),footprint);
          float shelf=smoothstep(.72,.93,fract(cabinet.y*7.));
          return doors*(.74+.26*shelf*(1.-smoothstep(.018,.082,footprint.y)));
        }
        float desk=interiorRect(offset,vec2(.12+.16*unit,.081),footprint);
        float screen=interiorRect(offset-vec2(.034,.159),vec2(.107,.073),footprint);
        return max(desk,screen*step(.65,unit));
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
        vec3 wx=dFdx(relative),wy=dFdy(relative);
        vec3 n=normalize(cross(wx,wy));
        vec3 eye=normalize(-relative);
        float range=length(relative);
        vec3 local=p-district;
        float nearFade=1.-smoothstep(460.,1500.,range);
        float wet=nearFade>0.?mix(urbanDamp,surfaceFilm(p),nearFade):urbanDamp;
        float diffuse=max(0.,dot(n,sun)),sunAccess=1.;
        vec4 other;
        if(terrainShadows&&diffuse>.0&&range<1700.&&max(abs(local.x),abs(local.z))<660.&&neighbour(local,sun,other)>0.)
          sunAccess=smoothstep(750.,1700.,range);
        diffuse*=sunAccess;
        // Warm street bounce along the lower floors, with a narrow
        // strip of contact shading where the building meets the street.
        float recess=terrainOcclusion?1.-.31*(1.-smoothstep(.12,3.8,local.y)):1.;
        vec3 light=ambient*(.53+.38*n.y)*recess+sunlight*(.042+.89*diffuse);
        if(terrainIndirect)
          light+=sunlight*vec3(.046,.035,.021)*recess*(1.-smoothstep(4.,56.,local.y))*(1.-wet);
        vec3 lit=tint*light;
        if(code< -5.5){
          vec2 dx=dFdx(panel),dy=dFdy(panel),fw=abs(dx)+abs(dy);
          if(nearFade>0.){
            vec4 profile=roofProfile(panel,fw,code);
            float metal=step(-7.5,code);
            float edge=1.-smoothstep(0.,.45,panel.y);
            float scale=1.+nearFade*(profile.x-.14*wet-edge*.11);
            if(fidelityTier>1.5||terrainNormals||terrainRoughness||terrainWear){
              // Map the atlas in the same frame as the standing seams,
              // including vertical cladding and the back of a dormer.
              float pixel=max(fw.x,fw.y);
              vec4 grit=textureLod(earth,panel/11.+tint.rb,max(.0,log2(max(.001,pixel)*46.55)));
              vec3 coat=tint,mapped=n;
              if(terrainWear)coat=roofPatina(coat,metal,grit,edge,nearFade);
              if(terrainNormals){
                vec2 tilt=profile.yz+grainNormal(grit)*mix(.44,.19,metal);
                mapped=panelNormal(n,wx,wy,dx,dy,tilt*nearFade);
                light+=lightChange(n,mapped,sunAccess,recess);
              }
              lit=coat*light*scale;
              if(fidelityTier>1.5)lit*=1.+nearFade*(.21*(grit.r-.5)-.18*edge*grit.g);
              if(fidelityTier>1.5||terrainRoughness){
                vec3 ray=reflect(-eye,mapped);
                float gloss=.024*metal+wet*(.033+.07*metal),power=85.;
                if(terrainRoughness){
                  float rough=finishRoughness(profile.w,grit,wet);
                  gloss=(.024+.043*metal+.075*wet)*(1.-rough);
                  power=mix(240.,16.,rough);
                }
                vec3 sky=terrainReflections?roadSky(ray)*smoothstep(.0,.4,ray.y):vec3(0.);
                lit+=nearFade*gloss*(sky+
                  sunlight*sunAccess*pow(max(0.,dot(ray,sun)),power)*(1.+profile.x));
              }
            }else{
              lit*=scale;
            }
          }
        }else if(code< -3.5){
          // Skylights, shop windows and PV modules use the perimeter
          // of the actual panel, including on sloping or rotated bays.
          bool solar=code< -4.5;
          vec2 uv=panel+vec2(.5,.0),fw=max(fwidth(panel),vec2(.001));
          vec2 edge=abs(uv-.5);
          vec2 gasket=smoothstep(vec2(.475)-fw*.5,vec2(.475)+fw*.5,edge);
          float fine=1.-smoothstep(.03,.21,max(fw.x,fw.y));
          vec3 ray=reflect(-eye,n);
          float fresnel=pow(1.-clamp(dot(eye,n),.0,1.),3.);
          vec3 reflection=terrainReflections?
            mix(vec3(.032,.052,.048)*light,roadSky(ray),smoothstep(-.22,.09,ray.y)):
            vec3(.089,.149,.181)*light;
          vec3 pane=lit*(solar?.63:.38)+reflection*((solar?.081:.34)+.39*fresnel);
          pane+=sunlight*sunAccess*pow(max(0.,dot(ray,sun)),216.)*(solar?.18:.65);
          if(solar){
            vec2 cell=abs(fract(uv*vec2(6.,10.))-.5);
            vec2 gaps=smoothstep(vec2(.418),vec2(.5),cell);
            pane+=light*.074*max(gaps.x,gaps.y)*(1.-smoothstep(.013,.065,max(fw.x,fw.y)));
          }else{
            pane*=.64+.36*smoothstep(.0,.22,1.-uv.y);
            pane+=vec3(.18,.12,.056)*night*(1.-fresnel);
          }
          lit=mix(pane,light*(solar?.21:.041),fine*max(gasket.x,gasket.y));
        }else if(code<-.5){
          float slat=code< -1.5?dot(p.xz,abs(n.zx))*.55:p.y*2.4;
          float fine=1.-smoothstep(.14,.61,fwidth(slat));
          lit*=.79+fine*(.56*step(.77,fract(slat))-.26);
          if(code< -2.5)lit+=vec3(1.,.035,.012)*night;
        }else if(code>.5){
          float id=floor((code-.75)*.25);
          float style=floor(code-.5)-4.*id;
          bool side=abs(n.x)>abs(n.z);
          bool masonry=id>lastTower;
          float along=side?relative.z:relative.x;
          vec2 uv=vec2(masonry?panel.x:(side?p.z:p.x)/2.8,local.y/3.8);
          vec2 du=dFdx(uv),dv=dFdy(uv);
          // The shatter atlas uses the dominant world axis. Recover the
          // centre of a real bay even along a diagonal residential street.
          vec2 bayGrad=vec2(du.x,dv.x);
          float stride=dot(bayGrad,vec2(dFdx(along),dFdy(along)))/max(1.e-10,dot(bayGrad,bayGrad));
          vec2 cell=floor(uv),edge=abs(fract(uv)-.5);
          vec2 footprint=max(vec2(.001),abs(du)+abs(dv));
          float detail=1.-smoothstep(.25,1.,max(footprint.x,footprint.y));
          vec2 trim=vec2(style==1.?.416:.476,style==3.?.385:.454);
          vec2 halfPane=masonry?vec2(.21+.033*style,.26+.08*step(1.5,style)):trim;
          vec2 span=facadeCoverage(edge,halfPane,footprint);
          float pane=span.x*span.y;
          float room=tenant(floor(cell*vec2(.5,1.))+id);
          float unit=tenant(cell+id);
          // One wall sample serves the glazing, its surround and the
          // exposed brick, boarding or render between punched windows.
          float px=max(footprint.x,footprint.y);
          float finish=detail*(1.-smoothstep(110.,480.,range));
          vec4 grain=vec4(.5);
          if((finish>0.&&(terrainNormals||terrainRoughness||terrainWear))||
             (masonry&&cityStyle>1.5&&fidelityTier>.5&&px<.113)){
            vec2 coord=uv*vec2(.41,.157)+fract(id*vec2(.173,.217));
            grain=textureLod(earth,coord,max(0.,log2(max(footprint.x*210.,footprint.y*81.))));
          }
          // Slight bowing displaces each pane's reflection without
          // moving the frame or the holes left by missing glass.
          vec2 inside=fract(uv);
          float reliefAmount=detail*nearFade*step(1.5,fidelityTier);
          float film=0.;
          vec2 tilt=reliefAmount*((inside-.5)*(.008+.015*room)+.008*(vec2(unit,room)-.5));
          if(terrainNormals)tilt+=grainNormal(grain)*(.019*finish);
          if((terrainNormals||terrainRoughness)&&fidelityTier>2.5&&wet>.01&&reliefAmount>.0&&pane>.001){
            vec2 runoff=textureLod(earth,uv*vec2(.83,.08)+vec2(id*.097,.047*clock),
              max(0.,log2(max(footprint.x*425.,footprint.y*41.)))).rg;
            film=reliefAmount*wet*smoothstep(.44,.73,runoff.x+.16*runoff.y);
            tilt.x+=film*(runoff.g-.5)*.038;
          }
          vec3 paneNormal=terrainNormals?normalize(n+vec3(n.z,0.,-n.x)*tilt.x+vec3(.0,tilt.y,.0)):n;
          vec3 reflected=reflect(-eye,paneNormal);
          float fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
          float sky=smoothstep(.005,.105,reflected.y);
          vec3 horizon=mix(haze,zenith,smoothstep(.02,.77,reflected.y));
          if(terrainReflections&&fidelityTier>3.5&&nearFade>0.&&reflected.y>.04&&pane>.001)
            horizon=mix(horizon,ambient*.65+sunlight*.37,.64*nearFade*mirroredCloud(p,reflected));
          vec3 mirror=mix(vec3(.042,.073,.059)*light,horizon,sky);
          // Upper floors reflect terrain through a longer column of air.
          float depth=max(0.,local.y)/max(.06,-reflected.y);
          mirror=mix(mirror,haze,(1.-sky)*min(.26,fog*depth));
          if(!terrainReflections){
            // Blue glass remains distinct from the reveals even without
            // sampling the terrain, sky or neighbouring tower.
            mirror=vec3(.079,.138,.173)*light;
          }else if(range<1300.&&fidelityTier>.5&&pane>.001){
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
          float rough=.19;
          if(terrainRoughness)rough=clamp(.19+reliefAmount*(.29*(room-.5)+.11*(unit-.5))+
            .27*film+finish*(.19*(grain.g-.5)+.15*(grain.r-.5)),.05,.84);
          float glare=pow(max(0.,dot(reflected,sun)),mix(470.,65.,rough));
          float polish=1.-.43*rough;
          vec3 glazing=tint*light*.26+mirror*(.52+.38*fresnel)*polish+
            sunlight*glare*polish*smoothstep(.0,.12,diffuse);
          // Subtle blinds, a recessed shadow below each lintel, and the
          // bright metal lower bead are visible on the closest fly-bys.
          float suite=tenant(vec2(cell.y+.17,id));
          float blindDrop=.24+.49*unit;
          float blind=step(.68,room)*smoothstep(blindDrop-footprint.y,blindDrop+footprint.y,inside.y);
          float shadow=terrainShadows?smoothstep(halfPane.y-.13,halfPane.y,inside.y-.5):0.;
          float bead=1.-smoothstep(.01,.026+footprint.y,abs(inside.y-.5+halfPane.y-.024));
          glazing*=1.+detail*((room-.5)*.46+(suite-.5)*.25-.53*shadow);
          glazing+=light*detail*(blind*vec3(.099,.084,.067)+.16*bead);
          if(terrainWear){
            float dust=smoothstep(.39,.83,grain.g+.21*(1.-inside.y));
            glazing=mix(glazing,light*vec3(.19,.157,.121),.18*finish*dust);
          }
          float occupancy=tenant(vec2(id,7.));
          float lights=mix(.018+.073*occupancy,step(.8-.24*occupancy,room),detail)*
            (.018+.7*night+.23*gold)*(1.-smoothstep(3800.,9300.,range));
          vec3 lampTone=mix(vec3(1.,.62,.29),vec3(.63,.84,1.),
            smoothstep(.36,.78,masonry?unit*.7:.71*suite+.29*room));
          // Some suites run lights in daylight. Others catch a coloured
          // bounce off the interior wall. Keep the reflection on top.
          float daytime=step(.79,fract(room*4.3+suite*.32))*(1.-night);
          glazing+=lampTone*(lights+daytime*detail*(masonry?.148:.115)*(1.-fresnel));
          if(range<3200.&&pane>.001){
            vec2 center=(cell+.5)*vec2(2.8,3.8);
            if(masonry)center.x=(side?p.z:p.x)-stride*(inside.x-.5);
            vec3 point=vec3(side?p.x:center.x,center.y+district.y,side?center.x:p.z);
            float broken=shattered(id,point,n);
            vec3 cavity=light*(.009+.014*room);
            float closeUp=detail*(1.-smoothstep(105.,380.,range));
            if(closeUp>0.){
              // Trace into a recessed bay. Side reveals occlude the rear
              // wall and the suspended ceiling as the view turns oblique.
              vec2 halfBay=halfPane;
              float across=sign(du.x*dv.y-du.y*dv.x)*dot(eye.xz,vec2(n.z,-n.x));
              vec2 ray=vec2(across,eye.y)/max(.12,dot(n,eye));
              vec2 back=inside-.5-ray*vec2(.55,.41);
              vec2 reveal=smoothstep(halfBay-footprint,halfBay+footprint,abs(back));
              float rear=(1.-reveal.x)*(1.-reveal.y);
              float ceiling=reveal.y*step(.0,back.y);
              float fixture=1.-smoothstep(.09,.09+footprint.x,abs(back.x));
              vec3 office=light*(.018+.042*rear+.029*ceiling);
              office+=lampTone*lights*(.12*rear+.68*fixture*ceiling);
              if(fidelityTier>2.5){
                vec3 finish=mix(vec3(.81,.53,.33),vec3(.35,.61,.71),fract(suite+.37*room));
                office+=finish*rear*((.065+.14*room)*light+.32*lights);
                if(fidelityTier>3.5){
                  vec2 atDesk=inside-.5-ray*vec2(.23,.17);
                  if(!masonry&&room>.43){
                    office*=1.-.85*furnishing(atDesk,footprint,room,unit);
                  }else{
                    vec2 art=back-vec2((unit-.5)*.32,.083);
                    float printFrame=interiorRect(art,vec2(.099,.088),footprint);
                    float print=interiorRect(art,vec2(.087,.076),footprint);
                    office*=1.-.73*printFrame;
                    office+=print*light*finish*.119;
                  }
                }
              }
              // Venetian slats and weighted bottom rail, averaged out
              // before the slat spacing falls below two pixels.
              float slats=(fract(inside.y*24.)-.5)*(1.-smoothstep(.18,.5,24.*footprint.y));
              float rail=1.-smoothstep(.008,.016+footprint.y,abs(inside.y-blindDrop));
              vec3 shade=light*step(.68,room)*(.11*rail+.09*blind*slats);
              // Drawn curtains sit close to the pane in homes and hotel
              // rooms. Their fabric and opening differ by apartment.
              if((masonry||cityStyle>1.5)&&room<.68&&unit>.29){
                float x=inside.x-.5-ray.x*.036;
                float gap=halfPane.x*(.18+.65*room);
                float drape=smoothstep(gap-footprint.x,gap+footprint.x,abs(x));
                float folds=fract(x*21.)-.5;
                vec3 cloth=mix(vec3(.69,.39,.21),vec3(.45,.59,.63),fract(room*7.));
                cloth*=.49+.46*folds*(1.-smoothstep(.008,.037,footprint.x));
                glazing=mix(glazing,cloth*(.71*light+lampTone*lights),
                  drape*.88*closeUp*(1.-fresnel));
                office*=1.-.87*drape;
              }
              glazing+=closeUp*(shade+office*(1.-blind)*(1.-fresnel));
              if(broken>.5){
                // The fractured rim stays in the gasket. A torn shade
                // hangs from its roller over the unreflective opening.
                vec2 gap=halfBay-edge;
                float dist=min(gap.x,gap.y);
                float border=gap.x<gap.y?inside.y:inside.x;
                float tooth=abs(fract(border*(5.+unit*5.)+unit)-.5);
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
          // Structural bays and service floors span multiple units. These
          // remain readable on approach after the glazing has averaged out.
          vec2 group=vec2(3.+floor(occupancy*3.),3.+style);
          vec2 seam=abs(fract(uv/group+.5)-.5);
          vec2 rib=facadeCoverage(seam,vec2(.046,.041),footprint/group);
          float pier=style==3.?.16:.82,ledge=style==1.?.24:.91;
          float structure=max(pier*rib.x,ledge*rib.y);
          vec2 frameTilt=grainNormal(grain)*(masonry?.46:.11);
          float frameRough=masonry?.73:.39;
          if(masonry){
            // Masonry and smaller punched windows in residential districts.
            // Separate the sash from the render, and cast a short shadow
            // into each opening. Keep the lintel visible at shallow angles.
            vec2 delta=edge-halfPane;
            float gap=max(delta.x,delta.y);
            float reveal=1.-smoothstep(.016,.056+px*.5,gap);
            float fine=1.-smoothstep(.018,.113,px);
            float rail=1.-smoothstep(.009,.019+footprint.x*.5,edge.x);
            float shade=smoothstep(.36,.48,inside.y)*step(.6,unit);
            frame=tint*(.895+.17*detail*(room-.5));
            vec3 sash=cityStyle>1.5?vec3(.57,.48,.33):
              cityStyle>.5?vec3(.29,.18,.106):vec3(.59,.55,.46);
            if(fine>0.&&fidelityTier>.5){
              if(cityStyle<.5){
                // Stagger the bed and head joints of the old port's brickwork.
                float row=local.y*7.9;
                vec2 block=vec2(uv.x*9.8+.5*mod(floor(row),2.),row);
                vec2 joint=smoothstep(vec2(.83),vec2(.99),fract(block));
                float mortar=max(joint.x,joint.y);
                float brick=(tenant(floor(block))-.5)*.19;
                frame*=1.+(brick-.28*mortar)*fine;
                if(terrainNormals){
                  vec2 resolved=1.-smoothstep(vec2(.08),vec2(.42),footprint*vec2(9.8,30.));
                  vec2 cut=fract(block-.42)-.5;
                  frameTilt-=resolved*cut*(1.-smoothstep(vec2(.04),vec2(.15),abs(cut)))*2.6;
                }
                frameRough+=fine*(.16*mortar+brick);
              }else if(cityStyle<1.5){
                float board=fract((style<2.?uv.x:uv.y)*13.);
                frame*=1.+fine*(.13*(1.-smoothstep(0.,.25,board))-.26*smoothstep(.68,.98,board));
                float bevel=(smoothstep(.73,.96,board)-.14)*fine;
                frameTilt+=style<2.?vec2(.32*bevel,0.):vec2(0.,.32*bevel);
                frameRough=.56+.24*bevel;
              }else{
                frame*=1.+fine*(.23*(grain.r-.5)-.24*smoothstep(.38,.5,inside.y-.5));
              }
              float transom=1.-smoothstep(.007,.016+footprint.y*.5,abs(inside.y-.5-halfPane.y*.37));
              rail=max(rail,transom*step(.31,occupancy));
              float sill=1.-smoothstep(.018,.039+footprint.y*.5,abs(inside.y-.5+halfPane.y+.069));
              sill*=1.-smoothstep(halfPane.x+.03,halfPane.x+.096,edge.x);
              frame=mix(frame,sash*1.23,sill*fine);
            }
            frame=mix(frame,sash,detail*reveal*.82);
            glazing*=.62+.31*mix(.23,shade,detail);
            glazing=mix(glazing,frame*light,rail*fine*.84);
            frame=mix(frame,vec3(.49,.45,.38),structure*.32);
          }else if(reliefAmount>0.){
            // Curtain walls carry a pale bevel on the exposed edge of
            // the extrusion and a dark rubber seal next to the glass.
            float fine=reliefAmount*(1.-smoothstep(.033,.19,max(footprint.x,footprint.y)));
            vec2 seals=1.-smoothstep(vec2(.002),vec2(.013)+footprint*.38,abs(edge-trim));
            float transom=1.-smoothstep(.006,.014+footprint.y*.5,abs(inside.y-.761));
            float divider=max(max(seals.x,seals.y),transom*step(1.5,style));
            glazing=mix(glazing,light*(frame*.52+.014),divider*fine);
            float bevel=1.-smoothstep(.002,.016+footprint.x*.42,abs(inside.x-.5+trim.x+.016));
            frame*=1.+fine*(.46*bevel-.23*max(seals.x,seals.y));
            frameTilt+=sign(.5-inside)*seals*(fine*.27);
            frameRough+=.28*fine*max(seals.x,seals.y);
          }
          vec3 wallLight=light,wallNormal=n;
          if(finish>0.&&terrainNormals){
            wallNormal=panelNormal(n,wx,wy,du,dv,frameTilt*finish);
            wallLight+=lightChange(n,wallNormal,sunAccess,recess);
          }
          if(finish>0.&&terrainWear){
            float streak=1.-smoothstep(.011,.095,abs(edge.x-halfPane.x));
            float below=1.-smoothstep(.5-halfPane.y-.12,.5-halfPane.y,inside.y);
            float stain=smoothstep(.32,.76,grain.g+.26*grain.r);
            frame*=1.-finish*stain*(.15+.26*streak*below);
          }
          vec3 cladding=frame*wallLight*(.82+.18*detail);
          if(finish>0.&&terrainRoughness){
            float rough=finishRoughness(frameRough,grain,wet);
            vec3 ray=reflect(-eye,wallNormal);
            float gloss=pow(max(0.,dot(ray,sun)),mix(197.,11.,rough));
            vec3 sky=terrainReflections?roadSky(ray)*smoothstep(-.11,.38,ray.y):vec3(0.);
            cladding+=finish*(1.-rough)*(.026+.034*wet)*(sky+sunlight*sunAccess*gloss);
          }
          lit=mix(cladding,glazing,pane*(1.-structure));
        }else if(nearFade>0.&&(fidelityTier>1.5||terrainNormals||terrainRoughness||terrainWear)){
          // Concrete aggregate and roof expansion joints run across
          // coplanar faces of each building, including the roof plant.
          vec2 coord=abs(n.y)>.5?p.xz:vec2(dot(p.xz,abs(n.zx)),p.y*.29);
          vec4 stone=textureLod(earth,coord/14.,max(.0,log2(range*.024)));
          if(fidelityTier>1.5)lit*=1.+nearFade*(.16*(stone.x-.5)-.12*wet);
          if(n.y>.82){
            vec2 edge=abs(mod(p.xz+2.4,4.8)-2.4);
            float px=max(.018,range*.001);
            float seam=1.-smoothstep(.019,.019+px,min(edge.x,edge.y));
            float joint=seam*min(1.,.07/px)*nearFade;
            vec3 mapped=n;
            if(terrainNormals){
              vec2 grit=grainNormal(stone)*(.46*nearFade);
              mapped=normalize(n+vec3(grit.x,0.,grit.y));
              lit+=tint*lightChange(n,mapped,sunAccess,recess);
            }
            if(fidelityTier>1.5)lit*=1.-.29*joint;
            if(terrainWear)lit*=1.-(.14*nearFade+.12*joint)*smoothstep(.42,.84,stone.g);
            vec3 r=reflect(-eye,mapped);
            float film=wet*nearFade*smoothstep(.27,.79,stone.g);
            if(terrainRoughness){
              float rough=finishRoughness(.76+.18*joint,stone,film);
              film*=1.37-rough;
              lit+=sunlight*sunAccess*nearFade*(1.-rough)*.053*
                pow(max(0.,dot(r,sun)),mix(183.,9.,rough));
            }
            if(terrainReflections&&fidelityTier>1.5)
              lit=mix(lit,roadSky(r),film*(.062+.42*pow(1.-clamp(dot(eye,mapped),0.,1.),4.)));
          }
        }
        gl_FragColor=vec4(atmosphere(lit,p),1.);
        #include <colorspace_fragment>
      }`
  });
}

// The first solid is the main occupied volume in the builder's local
// frame (Summit can turn that frame through 90 degrees). Hold its lid
// until the builder has chosen a flat or pitched roof. Strip the backs
// off piers and door frames only where the entire face lies inside it.
function frontageLayer(shell,middle,detail,lot){
  let body,width,depth,height,covered=false;
  return {
    fittings:middle,
    solid(P,x,y,z,w,h,d,color,wall,top){
      if(!body){
        body=[P,x,y,z,w,h,d,color,wall,top];
        width=w*.5;depth=d*.5;height=y+h;
        return;
      }
      const cap=x===0&&z===0&&w>=2*width&&d>=2*depth&&y<=height+.001&&y+h>=height;
      if(cap)covered=true;
      const area=Math.max(w*d,w*h,h*d);
      const crown=lot.core&&y>=height;
      const layer=cap||crown||h>15||area>115&&h>1.5?shell:
        area>9||Math.max(w,h,d)>6?middle:detail;
      let omit=0;
      if(y>=body[2]&&y+h<=height){
        if(Math.abs(x)+w*.5<=width){
          if(Math.abs(z-d*.5)<depth)omit|=1;
          if(Math.abs(z+d*.5)<depth)omit|=4;
        }
        if(Math.abs(z)+d*.5<=depth){
          if(Math.abs(x+w*.5)<width)omit|=2;
          if(Math.abs(x-w*.5)<width)omit|=8;
        }
        if(omit===15&&y+h<height)return;
      }
      layer.solid(P,x,y,z,w,h,d,color,wall,top,0,0,omit);
    },
    finish(){
      shell.solid(...body,0,0,covered||lot.rise>0?16:0);
    },
    face(color,points,...surface){
      const [a,b,c]=points;
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
      const u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
      const area=(y*w-z*v)**2+(z*u-x*w)**2+(x*v-y*u)**2;
      const roof=Math.min(a[1],b[1],c[1])>=lot.eaves-.7;
      const gable=points.length===3&&x*x+z*z>3.98*Math.min(width*width,depth*depth);
      const layer=roof&&(lot.core||gable||area>81)||lot.core&&area>900?shell:
        area>36||x*x+y*y+z*z>100?middle:detail;
      layer.face(color,points,...surface);
    }
  };
}

export function createSkyline(parent,uniforms,common,batch,register,addSolids,gardens){
  const all=[];
  const districts=cities.map(city=>{
    const layer=batch(true),buildings=[],blocks=new Map(),cells=new Map();
    function tile(map,lot,size){
      const key=Math.floor((lot.x-city.x)/size)*64+Math.floor((lot.z-city.z)/size);
      if(!map.has(key))map.set(key,batch(true));
      return map.get(key);
    }
    gardens.push(...cityPlan(city).trees);
    for(const lot of cityLots(city)){
      const rise=lot.rise??0;
      const b=register(lot.x,lot.z,lot.w,lot.d,city.y+lot.h-rise,rise,lot.dx,lot.dz);
      b.glassId=all.length;
      b.core=lot.core;
      const middle=tile(blocks,lot,1040),trim=tile(cells,lot,480);
      const model=frontageLayer(layer,middle,trim,b);
      const kind=lot.core?'office':lot.h<13?'house':lot.h<23?'apartment':'office';
      const done=track(b,city.y,kind,[layer,middle,trim]);
      if(lot.core){
        towersByCity[city.style](model,b,city,lot.design,trim);
        dressLot(layer,b,lot,city,trim);
      }else if(lot.spur){
        machineShed(model,trim,b,lot,city.style);
      }else{
        homesByCity[city.style](model,b,lot,city);
        courtyard(trim,b,lot,city.style);
      }
      model.finish();
      done();
      if(!lot.core)parkDriveway(trim,register,lot,city);
      buildings.push(b);all.push(b);
    }
    const geometry=layer.geometry();
    addSolids(geometry);
    const streets=createStreets(parent,city,uniforms,common,buildings);
    const detail=[];
    for(const map of [blocks,cells])for(const trim of map.values()){
      const g=trim.geometry();
      if(!g)continue;
      addSolids(g);
      detail.push({g,close:map===cells});
    }
    return {city,geometry,streets,buildings,detail,reflection:reflections(city,buildings),
      dirty:false,showFittings:false};
  });
  glass=createGlass(parent,all);

  for(const district of districts){
    const towers=new T.Mesh(district.geometry,facade(uniforms,common,district.reflection));
    towers.name=district.city.name+' · skyline';
    towers.matrixAutoUpdate=false;
    parent.add(towers);
    district.towers=towers;
    district.fittings=district.detail.map(({g,close})=>{
      const mesh=new T.Mesh(g,towers.material);
      mesh.name=district.city.name+(close?' · frontage':' · balconies');
      mesh.matrixAutoUpdate=false;
      mesh.visible=false;
      parent.add(mesh);
      return {mesh,close};
    });
    // Destruction, replay seeks and resets all pass through onBreak.
    // Coalesce an entire wave into a single refresh of the two height
    // maps and keep the change pending while this district is out of view.
    const invalidate=()=>{district.dirty=true};
    for(const b of district.buildings){
      b.facade=towers.material;
      b.onBreak=invalidate;
    }
  }
  return (camera,time)=>{
    glass.update(time);
    const q=uniforms.quality.value;
    const near=q===0?370:q===1?555:770;
    const middle=q===0?950:q===1?1340:1790;
    for(const district of districts){
      const {towers,streets,geometry,reflection,fittings}=district;
      const d=geometry.boundingBox.distanceToPoint(camera.position);
      towers.visible=d<34000;
      if(d<middle||district.showFittings){
        district.showFittings=d<middle;
        for(const {mesh,close} of fittings){
          const range=close?near:middle;
          mesh.visible=d<range&&mesh.geometry.boundingBox.distanceToPoint(camera.position)<range;
        }
      }
      streets.visible=d<27000;
      if(streets.visible&&district.dirty){
        streets.userData.update();
        reflection.update();
        district.dirty=false;
      }
    }
  };
}
