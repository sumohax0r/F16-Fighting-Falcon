import {createCauseways} from './causeways.js';
import {approachHeight} from './regional-roads.js';
import {buildHamlets} from './roadside.js';
import {lighthouseSites,lighthouseLots} from './vessels.js';
// The streets use the same splines for the terrain mask, lot boundaries,
// pavements and cars. Coordinates are east and south in metres. The main
// spine goes around the base and out to the islands along the fjord.
import * as T from './three.module.js';
import {districtGrid} from './district-solids.js';
import {indexRoads,clearRoads} from './road-contact.js';
import {registerSolids} from './solids.js';
import {craterShader} from './craters.js';
import {createMountainPort} from './mountain-port.js';
import {createSkyline,resetCity} from './skyline.js';
import {drivewayTrim} from './driveway.js';
import {roofMaterials} from './roof-materials.js';
import {urbanFilm} from './skyroads.js';
import {track,connectDamage,resetScenery as resetLots} from './ruins.js';
export {traceScenery,traceBuildings,damageScenery} from './ruins.js';
export function resetScenery(){resetLots();resetCity()}
import {createTraffic,parkedCar,chassis} from './traffic.js';
import {vehicleDamage} from './vehicle-damage.js';
import {harborTrain} from './freight.js';
import {addRoadNetwork,bypassHit,reservedLot} from './gateway.js';
import {lanes,roadCurve,belowRunway,tracks,streetPlan,streetFurniture} from './roads.js';
export {lanes,roadCurve};
import {span,crossingHit,buildLandmarks,plantCrops,reserved,bridgeTraffic} from './landmarks.js';

const {floor,ceil,round,abs,min,max,hypot}=Math;
const sides=[-1,1],stone=0x636360,trim=0xd2cdbd,slate=0x42464a;
const timber=[0x974b3b,0x883e31,0x9b4937,0x713a33,0xb9925b,0xab8051,0xb3b4ab,0xcccdc3,
  0xe2d7bc,0xdccab0,0xd3c6b1,0x526267,0x849397,0x687474,0x45565b,0x536650,0x756450];
const roofing=[0x333b42,0x41454a,0x363a3d,0x474c50,0x62666a,0x665b51,0x7d4334,0x974f3a];
const masonry=[0xb8aaa0,0xb8b8b1,0xb3a290,0x917669,0x8e9592,0xc9c6b9,0x939c9b,0x916359,0xa19785];
const cars=[0xacb0ae,0x34383e,0x993328,0xd2d3c6,0x374957,0xc1c5c9,0x313237];

// Include the wingspan in the broad phase, then resolve each aircraft point
// against the actual oriented walls and pitched roof in the local lot frame.
const buildings=new Map();
let detachDistricts;
export const gardenTrees=[];
function register(x,z,w,d,eaves,rise=0,dx=1,dz=0){
  const house={x,z,dx,dz,w:w/2,d:d/2,eaves,rise};
  const a=(abs(dx)*w+abs(dz)*d)/2+9,b=(abs(dz)*w+abs(dx)*d)/2+9;
  for(let i=floor((x-a)/64);i<=floor((x+a)/64);i++){
    for(let j=floor((z-b)/64);j<=floor((z+b)/64);j++){
      const id=i*65536+j;
      if(!buildings.has(id))buildings.set(id,[]);
      buildings.get(id).push(house);
    }
  }
  return house;
}
function intersects(b,x,y,z){
  const u=abs(x*b.dx+z*b.dz),v=abs(z*b.dx-x*b.dz);
  return u<b.w+.61&&v<b.d+.61&&y<b.eaves+b.rise*max(0,1-v/b.d);
}
export function settlementHit(f){
  if(bypassHit(f))return 'bridge';
  const {x,y,z}=f.pos;
  if(z<-6400&&z>-7600&&x>1050&&x<2650&&crossingHit(f))return 'bridge';
  const cell=buildings.get(floor(x/64)*65536+floor(z/64));
  if(!cell)return false;
  const nose=f.forward,wing=f.right;
  for(const b of cell){
    if(b.destroyed||b.kind==='viaduct'||b.kind==='car'||y>b.eaves+b.rise+8)continue;
    const a=x-b.x,c=z-b.z;
    if(intersects(b,a,y-1.12-.73*(f.gear||0),c))return true;
    for(const sign of sides){
      const r=sign>0?7.3:-6.15,s=sign*4.83;
      if(intersects(b,a+r*nose.x,y+r*nose.y-.46,c+r*nose.z)||
         intersects(b,a+s*wing.x,y+s*wing.y-.24,c+s*wing.z))return true;
    }
  }
  return false;
}

// Facades, concrete plinths, timber siding, standing-seam roofs and windows
// are generated in local wall units. The shader softens small details with
// screen-space derivatives, avoiding flicker in the climb and overhead view.
function material(uniforms,common){
  return new T.ShaderMaterial({
    uniforms:{...uniforms,districtRange:{value:11600}},side:T.DoubleSide,vertexColors:true,
    vertexShader:common+`
      uniform float districtRange,halfSize;
      attribute vec3 surface;
      varying vec3 panel,world,basePaint;
      void main(){
        panel=surface;world=position;basePaint=color;
        #ifdef USE_INSTANCING
          world=(instanceMatrix*vec4(position,1.)).xyz;
          #ifdef USE_INSTANCING_COLOR
            if(surface.z==7.)basePaint*=instanceColor;
          #endif
        #else
          // Follow the filtered relief, then sink the roofs gradually
          // before the CPU drops a whole district from the draw list.
          float d=distance(cameraPosition,world);
          if(d>7400.){
            vec2 delta=abs(cameraPosition.xz-world.xz);
            float mip=max(0.,log2(max(1.,max(delta.x,delta.y)/(halfSize*25.)))-.87);
            float baseY=field(world.xz,mip);
            world.y+=clamp(baseY-field(world.xz,0.),-8.,6.)*smoothstep(7400.,9400.,d);
            world.y=mix(world.y,baseY-18.,smoothstep(.78*districtRange,districtRange,d));
          }
        #endif
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(world-cameraPosition),1.);
        // Keep derivatives precise on centimetre-wide sashes even several
        // kilometres from the origin. Lighting still uses world positions.
        world-=cameraPosition;
      }`,
    fragmentShader:common+craterShader+urbanFilm+roofMaterials+`
      varying vec3 panel,world,basePaint;
      // A floor and bay address is stable through every camera movement.
      // Use a separate key for adjacent pairs of rooms sharing a tenant.
      float bayKey(vec2 id){
        vec3 q=fract(id.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      // Pixel coverage of a rectangular aperture. Thin trim and muntins
      // lose contrast instead of blinking on and off at grazing angles.
      float aperture(vec2 d,vec2 r,vec2 footprint){
        vec2 area=clamp((r-abs(d))/footprint+.5,0.,1.);
        return area.x*area.y;
      }
      void main(){
        vec3 p=world+cameraPosition,paint=basePaint;
        vec3 wx=dFdx(world),wy=dFdy(world);
        vec3 n=normalize(cross(wx,wy));
        vec2 uv=panel.xy,dx=dFdx(uv),dy=dFdy(uv),w=abs(dx)+abs(dy);
        vec3 eye=normalize(-world);
        float kind=panel.z;
        float nearDetail=1.-smoothstep(.08,.52,max(w.x,w.y));
        float shine=0.,power=16.;
        float dusk=max(night,max(storm,gold));
        vec3 lamps=vec3(0.);
        if(kind<-.5){
          vec2 edge=abs(uv-vec2(0.,.5));
          float fine=1.-smoothstep(.018,.1,max(w.x,w.y));
          if(kind< -5.5){
            // Smoked balcony windbreak with upright posts and a metal cap.
            float frame=max(step(.432,edge.y),step(.93,fract(uv.x*5.)));
            paint=mix(paint,haze*.26,.51*uv.y)+.18*frame*nearDetail;
          }else if(kind< -4.5){
            vec2 hub=vec2((edge.x-.334)*4.23,(uv.y-.37)*.79);
            float r=length(hub);
            paint*=.21+.79*smoothstep(.24,.35,uv.y);
            vec3 wheel=mix(vec3(.21),vec3(.016),smoothstep(.132,.177,r));
            if(fidelityTier>2.5&&fine>.0&&r<.142){
              float spoke=abs(fract(atan(hub.y,hub.x+.00001)*.795775)-.5);
              wheel+=fine*((1.-smoothstep(.0,.22,spoke))*.26-.14*smoothstep(.045,.077,r));
            }
            paint=mix(paint,wheel,1.-smoothstep(.31,.366,r));
          }else if(kind< -3.5){
            float roller=step(.84,fract(uv.y*22.));
            paint*=.68+.32*uv.y-.36*roller*fine;
            if(abs(uv.y-.69)<.068&&edge.x<.442&&fract(uv.x*4.)<.87)paint=haze*.25;
          }else if(kind< -2.5){
            float r=length(uv-vec2(0.,.5)),fan=1.-smoothstep(.37,.42,r);
            float slats=step(.57,fract(uv.y*14.))*fine;
            paint*=.85-fan*(.67-.23*slats)+.18*step(.42,r);
          }else if(kind< -1.5){
            vec4 gravel=texture2D(earth,p.xz/11.);
            float seam=smoothstep(.41,.5,abs(fract(uv.x*8.)-.5))*fine;
            float rim=smoothstep(.421,.49,max(edge.x,edge.y));
            float damp=smoothstep(.54,.85,gravel.y+rim*.19)*(.21+.42*storm);
            paint*=(.72+.46*gravel.x-.27*rim-.18*seam)*(1.-damp);
            shine=.014+damp*.23;
            if(terrainNormals&&nearDetail>0.){
              vec2 tilt=.49*nearDetail*grainNormal(gravel);
              n=normalize(n+vec3(tilt.x,0.,tilt.y));
            }
            if(terrainRoughness&&nearDetail>0.){
              float rough=finishRoughness(.78+.17*seam,gravel,damp);
              shine*=1.+nearDetail*(.51-rough);
              power+=nearDetail*71.*(1.-rough);
            }
            if(terrainWear)paint*=1.-.31*rim*nearDetail*smoothstep(.35,.71,gravel.r);
          }else{
            vec2 module=abs(fract(uv*vec2(4.,2.))-.5);
            float rail=smoothstep(.43,.49,max(module.x,module.y));
            float rows=abs(fract(uv.y*14.)-.5);
            float joints=smoothstep(.426,.5,rows)*(1.-smoothstep(.01,.048,w.y));
            paint+=.146*rail*fine+.028*joints;
            if(terrainReflections)paint+=mix(haze,zenith,smoothstep(0.,.91,reflect(-eye,n).y))*.093;
            shine=.096;
          }
        }else if(kind>13.5){
          vec3 rock=texture2D(earth,p.xz/10.).rgb-.5;
          float deposit=smoothstep(.27,.74,n.y+.34*rock.x+.17*rock.y);
          paint=mix(vec3(.235,.226,.24),paint,deposit)*(.94+.18*rock.z);
          n=normalize(n*.44+vec3(0.,.56,0.)+rock*.12);
        }else if(kind>12.5){
          float grit=texture2D(earth,p.xz/8.).r;
          float joints=smoothstep(.878,.99,fract(uv.x*4.))*(1.-smoothstep(.01,.1,w.x));
          paint*=.74+.48*grit-.14*joints;
          float wet=surfaceFilm(p);
          paint*=1.-.17*wet;
          shine=.008+.077*wet;
        }else if(kind>10.5||(kind>.5&&kind<2.5)){
          bool home=kind<2.5,office=kind>10.5&&kind<11.5;
          // A bay and a storey are both about three metres. Subtract the
          // storey height to recover a common datum for the entire wall.
          float building=fract(floor((p.y-3.*uv.y)*4.+.5)*.071+basePaint.r*2.17+basePaint.b);
          vec2 size=office?vec2(.445,.353):home?vec2(.165+.051*building,.223):vec2(.306,.289);
          float coverage=4.*size.x*size.y;
          float facing=clamp(dot(n,eye),0.,1.);
          float grazing=1.-facing;grazing*=grazing;
          // A vertical pane usually reflects the ground when viewed from
          // above. Let its sky reflection brighten only near the horizon.
          vec3 glass=vec3(.045,.078,.091);
          if(terrainReflections){
            vec3 ray=reflect(-eye,n);
            glass=mix(vec3(.021,.039,.046),haze*.33,smoothstep(-.33,.078,ray.y));
            glass=mix(glass,zenith*.54,smoothstep(.06,.84,ray.y));
            glass*=.75+.79*grazing+storm*.18;
          }
          // Integrate the average colour and occupancy once the bays
          // resolve to less than two pixels, including at night.
          float baseShade=terrainOcclusion?.61+.39*smoothstep(-.01,.31,uv.y):1.;
          vec3 facade=paint*baseShade;
          paint=mix(facade*.92,glass,coverage);
          lamps=vec3(.113,.074,.039)*coverage*dusk;
          shine=.079*coverage;
          if(nearDetail>0.&&uv.y>=0.){
            vec2 cell=fract(uv)-.5,id=floor(uv);
            vec2 fw=max(w,vec2(.005));
            float tenant=bayKey(floor(id*vec2(.5,1.))+floor(building*53.));
            float seed=bayKey(id+floor(building*102.)+7.);
            float fine=1.-smoothstep(.017,.094,max(w.x,w.y));
            // Use the UV handedness rather than assuming a particular
            // winding. Opposite sides of a block can be mirrored.
            float signU=sign(dx.x*dy.y-dx.y*dy.x);
            vec2 slopeEye=vec2(signU*dot(eye.xz,vec2(n.z,-n.x)),eye.y)/max(.24,facing);
            vec2 inside=cell-slopeEye*(office?.014:.042);
            float opening=aperture(cell,size,fw);
            float pane=min(opening,aperture(inside,size,fw));
            float trim=aperture(cell,size+(home?.036:.021),fw);
            float lip=aperture(cell+vec2(0.,size.y+.049),vec2(size.x+.044,.025),fw);
            float lintel=aperture(cell-vec2(0.,size.y+.038),vec2(size.x+.036,.021),fw);
            float ledge=1.-smoothstep(.01,.046+fw.y*.38,abs(cell.y+.419));
            // Streaks below projecting sills, uneven timber courses and
            // darker wet plinths all reuse the existing terrain texture.
            vec4 grain=vec4(.5);
            if(quality>.5||terrainNormals||terrainRoughness||terrainWear){
              vec2 coord=uv*vec2(.32,.076)+p.xz*.031;
              grain=textureLod(earth,coord,max(0.,log2(max(fw.x*175.,fw.y*39.))));
            }
            if(terrainWear){
              float streak=(1.-smoothstep(.008,.111,abs(abs(cell.x)-size.x)))*
                (1.-smoothstep(-size.y-.14,-size.y,cell.y));
              float deposit=smoothstep(.31,.78,grain.g+.23*grain.r);
              facade*=1.-deposit*(.13+.31*streak);
            }
            facade*=quality>.5?.87+.21*grain.g:.975;
            vec2 tilt=grainNormal(grain)*(home?.32:.44);
            float wallRough=home?.59:.76;
            if(home){
              bool upright=basePaint.b>basePaint.r*.8;
              float course=fract(17.*(upright?uv.x:uv.y));
              float plank=smoothstep(.68,.99,course)-.39*(1.-smoothstep(0.,.25,course));
              facade*=1.-.26*plank*fine-.22*smoothstep(.34,.51,cell.y);
              tilt+=(upright?vec2(1.,0.):vec2(0.,1.))*(.25*plank*fine);
              wallRough+=.19*plank*fine;
            }else{
              facade*=1.-.19*ledge-.15*smoothstep(.44,.49,abs(cell.x));
            }
            vec3 frame=home?mix(vec3(.54,.501,.425),vec3(.11,.124,.135),step(.78,building)):
              office?vec3(.061,.083,.091):facade*.66;
            vec3 siding=mix(facade,frame,trim);
            siding=mix(siding,frame*.38,opening);
            if(terrainShadows)siding*=1.-.27*lintel-.28*lip;
            siding+=.076*lip;
            // Blinds and partitions sit behind the glass. Their apparent
            // offset changes with the aircraft's elevation and bearing.
            vec2 back=inside-slopeEye*.084;
            float blind=step(.58,seed)*smoothstep(-fw.y,fw.y,back.y-(tenant-.45)*size.y*1.63);
            float slat=smoothstep(.59,.98,fract(back.y*31.))*(1.-smoothstep(.007,.023,fw.y));
            float jamb=smoothstep(.63,1.,abs(back.x)/size.x);
            vec2 sash=abs(inside-vec2(0.,office?.174:.037));
            vec2 bars=1.-smoothstep(vec2(.005),vec2(.017)+fw*.28,sash);
            float grille=max(bars.x,bars.y)*(1.-smoothstep(.025,.115,max(w.x,w.y)));
            vec3 paneColor=glass*(.62+.47*seed)+vec3(.126,.111,.084)*blind*(1.-.44*slat);
            if(terrainOcclusion)paneColor*=(1.-.22*jamb)*(.76+.24*smoothstep(-size.y,.03,inside.y));
            paneColor=mix(paneColor,frame*.78,grille);
            vec3 front=mix(siding,paneColor,pane);
            float door=kind>1.5&&home?aperture(uv-vec2(.5,.377),vec2(.215,.377),fw):0.;
            if(door>0.){
              float light=aperture(uv-vec2(.5,.548),vec2(.134,.121),fw);
              float panelInset=aperture(uv-vec2(.5,.224),vec2(.134,.112),fw);
              float rim=1.-aperture(uv-vec2(.5,.356),vec2(.177,.356),fw);
              float handle=aperture(uv-vec2(.645,.348),vec2(.024,.009),fw);
              vec3 doorPaint=mix(vec3(.086,.049,.025),vec3(.047,.086,.094),step(.45,building));
              doorPaint=mix(doorPaint*(1.-.31*panelInset),frame,rim)+vec3(.67,.51,.28)*handle*fine;
              front=mix(front,mix(doorPaint,glass,light),door);
            }
            float occupied=step(.681,.61*tenant+.39*seed);
            vec3 room=mix(vec3(.72,.373,.116),vec3(.435,.489,.47),step(office?.54:.89,fract(tenant*5.7)));
            room*=occupied*dusk*pane*(1.-grille)*(1.-door)*(1.-.66*blind)*(1.-.53*jamb);
            // Skylight reflected toward the eye remains visible on the
            // shadowed face of the building and warms with the evening sky.
            if(terrainReflections)room+=glass*pane*(1.-grille)*(1.-door)*(.21+.37*grazing);
            lamps=mix(lamps,room,nearDetail);
            paint=mix(paint,front,nearDetail);
            float glazing=pane*(1.-grille)*(1.-door);
            if(terrainIndirect)
              lamps+=sunlight*paint*vec3(.043,.032,.018)*(1.-glazing)*(1.-smoothstep(.5,4.,uv.y))*nearDetail;
            shine=mix(shine,glazing*(.089+.135*grazing),nearDetail);
            if(terrainNormals){
              tilt*=1.-max(door,trim);
              tilt.y+=.22*(lip-lintel)*fine*(1.-door);
              n=panelNormal(n,wx,wy,dx,dy,tilt*nearDetail);
            }
            if(terrainRoughness){
              float rough=finishRoughness(mix(wallRough,.19,glazing),grain,urbanDamp);
              shine=shine*(1.-.46*nearDetail*rough)+.024*nearDetail*(1.-rough)*(1.-glazing);
              power+=nearDetail*118.*(1.-rough);
            }
          }
          if(uv.y<0.){
            float damp=smoothstep(.06,.39,-uv.y);
            float joint=smoothstep(.46,.5,abs(fract(uv.x*1.5)-.5))*nearDetail;
            paint=vec3(.129,.124,.112)*(1.-.27*damp-.23*joint);
            shine=0.;lamps=vec3(0.);
          }
        }else if(kind>2.5 && kind<3.5){
          float clay=step(.032,basePaint.r-basePaint.b);
          float cover=clay>.5?-8.:basePaint.b>basePaint.r+.012?-9.:-7.;
          vec2 metres=uv*vec2(3.,2.);
          vec4 profile=nearDetail>0.?roofProfile(metres,w*vec2(3.,2.),cover):vec4(0.);
          vec4 grit=texture2D(earth,metres/13.+basePaint.rb);
          paint*=.75+profile.x+.39*grit.r;
          if(terrainWear&&nearDetail>0.){
            float edge=1.-smoothstep(0.,.32,uv.y);
            paint=roofPatina(paint,step(-7.5,cover),grit,edge,nearDetail);
          }
          if(terrainNormals&&nearDetail>0.){
            vec2 tilt=profile.yz+grainNormal(grit)*mix(.43,.18,step(-7.5,cover));
            n=panelNormal(n,wx,wy,dx,dy,tilt*nearDetail);
          }
          float wet=surfaceFilm(p);
          paint*=1.-wet*(.28-.08*grit.g);
          shine=(.031+.12*wet)*(1.-.54*clay);
          if(terrainRoughness&&nearDetail>0.){
            float rough=finishRoughness(profile.w,grit,wet);
            shine*=1.+nearDetail*(.57-rough);
            power+=nearDetail*109.*(1.-rough);
          }
          if(terrainReflections&&fidelityTier>2.5&&wet>.0){
            vec3 ray=reflect(-eye,n);
            lamps+=roadSky(ray)*wet*(.018+.023*grit.r)*(1.-.47*clay)*smoothstep(.0,.36,ray.y);
          }
        }else if(kind>3.5 && kind<4.5){
          // Scale the tree crown colour toward its outer sunlit branches.
          paint*=.58+.54*uv.y;
        }else if(kind>6.5){
          if(kind<7.5){
            paint+=haze*.051*pow(max(0.,1.-abs(dot(eye,n))),3.);
            shine=.12;
            if(fidelityTier>1.5){
              // The metal-flake paint and its clearcoat share a sky
              // reflection. Only the coat catches the small sun glint.
              vec3 ray=reflect(-eye,n);
              float fade=1.-smoothstep(160.,570.,length(world));
              float rim=pow(1.-clamp(dot(n,eye),0.,1.),4.);
              float sky=smoothstep(-.2,.11,ray.y);
              float wet=surfaceFilm(p);
              paint*=1.-.095*wet;
              if(terrainReflections)lamps+=fade*roadSky(ray)*sky*(.034+.26*rim+.043*wet);
              lamps+=fade*sunlight*pow(max(.0,dot(ray,sun)),173.)*(.23+.29*wet);
            }
          }else if(kind<8.5){
            float sky=terrainReflections?smoothstep(-.13,.32,reflect(-eye,n).y):0.;
            float seal=smoothstep(.43,.488,max(abs(uv.x),abs(uv.y-.5)));
            paint=mix(paint,haze*.35,sky*(.21+.58*uv.y));
            paint*=1.-.77*seal*nearDetail;
            shine=.25;
            if(fidelityTier>2.5){
              vec3 ray=reflect(-eye,n);
              float fade=1.-smoothstep(130.,450.,length(world));
              float skyBand=smoothstep(-.12,.02,ray.y);
              if(terrainReflections)lamps+=roadSky(ray)*skyBand*(1.-seal)*fade*(.15+.19*uv.y);
              // The tinted upper strip follows the real window outline.
              paint*=1.-.42*smoothstep(.72,.94,uv.y)*nearDetail;
            }
          }
        }else if(kind>4.5){
          bool bridge=kind>6.37&&kind<6.39;
          float widening=bridge?1.:kind>6.3&&kind<6.4?1.-smoothstep(0.,86.,uv.y):0.;
          float lane=kind>5.5?5.05+5.58*widening:3.02;
          float a=abs(uv.x),grit=texture2D(earth,p.xz/9.).r;
          float fine=1.-smoothstep(.14,.79,w.x);
          float dust=texture2D(earth,p.xz/31.).g;
          // The road is a thin overlay. Reveal the excavated mesh through
          // its torn edges, but leave any elevated carriageway above it.
          float burn=bridge?0.:craterSample(p.xz).y;
          if(burn>.025&&p.y<field(p.xz,0.)+3.){
            if(burn>.18+.13*(grit-.5))discard;
            paint*=1.-.79*smoothstep(.025,.22,burn);
          }
          if(kind<4.9){
            float rut=1.-smoothstep(.25,.68,abs(a-.91));
            paint=mix(vec3(.116,.135,.074),vec3(.30,.24,.16),.49+.46*rut)*(.69+.63*grit);
            if(fidelityTier>1.5&&fine>0.){
              // A ragged grass crown and loose stone thrown up at the tyre edges.
              float fringe=smoothstep(1.69,2.63,a+.54*(dust-.5));
              float tread=smoothstep(.24,.34,abs(fract(uv.y*2.73+.57*a)-.5));
              paint*=1.+fine*(.23*smoothstep(.68,.94,grit)-.12*rut*tread*nearDetail-.19*fringe);
              paint.g+=.027*max(fringe,1.-smoothstep(.08,.63,a))*fine;
            }
          }else{
            bool junction=kind>5.3&&kind<5.5;
            float curb=junction?0.:smoothstep(lane,lane+.09,a);
            float line=junction?0.:1.-smoothstep(.065,.132+w.x*.41,abs(a-lane+.28));
            float marks=0.;
            if(kind>5.45&&kind<5.47){
              // A row of parking bays across the far side of a lookout.
              float divider=abs(mod(uv.x+1.42,2.84)-1.42);
              marks=(1.-smoothstep(.055,.11+w.x*.28,divider))*step(a,5.87)
                *smoothstep(8.9,9.,uv.y)*(1.-smoothstep(13.56,13.74,uv.y));
            }
            if(kind>6.4&&uv.x>0.)line*=step(.54,fract(uv.y/4.4));
            if(!junction&&fract(kind)>.09&&fract(kind)<.25){
              float crosswalk=step(.5,uv.y)*step(uv.y,3.2)*smoothstep(.32,.54,fract(uv.x/1.15));
              float stopBar=step(0.,uv.x)*(1.-smoothstep(.15,.25,abs(uv.y-4.25)));
              marks=max(crosswalk,stopBar)*step(a,lane-.48);
            }
            float stripe=kind>5.5&&fract(uv.y/14.)<.39&&marks==0.?1.-smoothstep(.072,.17+w.x*.3,a):0.;
            if(widening>0.){
              line=max(line,step(.68,fract(uv.y/16.))*smoothstep(.34,.78,widening)*
                (1.-smoothstep(.077,.16+w.x*.37,abs(a-lane*.5))));
              stripe=max(stripe,1.-smoothstep(.07,.22+w.x*.32,abs(a-.64*widening)));
            }
            float centre=mix(.45*lane,a>lane*.5?.75*lane:.25*lane,widening);
            float rut=abs(abs(a-centre)-.82);
            float worn=junction?0.:1.-smoothstep(.18,.58,rut);
            paint*=.64+.39*grit+.26*dust-.117*worn;
            float seam=step(.946,fract(uv.y*.45))*fine;
            float joint=1.-smoothstep(.04,.15,abs(a-lane-.25));
            vec3 sidewalk=vec3(.243,.226,.195)*(.81+.37*grit-.28*seam-.32*joint);
            if(kind>5.5)sidewalk*=1.-.49*smoothstep(lane+.44,lane+1.36,a);
            paint=mix(paint,sidewalk,curb);
            if(!junction&&fidelityTier>1.5&&fine>0.){
              // Drainage channels, iron slots, raised reflectors and bitumen
              // repairs live in road metres. Reuse the existing aggregate.
              float across=a-lane,station=uv.y+8.*sign(uv.x);
              float drain=abs(mod(station+15.,30.)-15.);
              float grate=aperture(vec2(across+.06,drain),vec2(.19,.54),max(w,vec2(.001)));
              float slot=smoothstep(.21,.37,abs(fract(uv.y*6.)-.5))*nearDetail;
              float channel=1.-smoothstep(.11,.27+w.x*.5,abs(across+.07));
              float repair=abs(abs(dust-.52)-.05);
              paint*=1.-fine*(.26*channel+(.29+.32*slot)*grate+
                .14*(1.-curb)*(1.-smoothstep(.001,.013,repair))*nearDetail);
              float lens=aperture(vec2(across+.48,mod(uv.y,12.)-6.),vec2(.069,.115),max(w,vec2(.001)));
              paint+=vec3(.42,.39,.26)*lens*fine;
              lamps+=vec3(.95,.74,.38)*lens*dusk*fine;
              if(bridge){
                float bay=abs(mod(uv.y+9.68806,19.37612)-9.68806);
                float plate=1.-smoothstep(.088,.16+w.y*.28,bay);
                float tooth=step(.5,fract(uv.x*3.5))*(1.-smoothstep(.018,.054,bay));
                paint=mix(paint,vec3(.167,.171,.163)*(.84-.55*tooth),plate*nearDetail);
              }
            }
            float intact=fine;
            if(fidelityTier>1.5)
              intact*=1.-.44*smoothstep(.62,.91,grit+.18*worn);
            paint=mix(paint,vec3(.68,.671,.598),max(line*.81,marks*.92)*intact);
            paint=mix(paint,vec3(.82,.59,.19),stripe*intact);
            float wet=surfaceFilm(p);
            float pool=wet*smoothstep(.48,.76,.64*dust+.36*grit+.2*worn);
            paint*=1.-.24*wet-.12*pool;
            shine=.012+.076*wet+.11*pool;
            if(terrainReflections&&fidelityTier>1.5&&wet>.005&&fine>.0&&burn<.13){
              vec3 ray=reflect(-eye,n);
              float rim=pow(1.-clamp(dot(n,eye),0.,1.),4.);
              float coat=wet*fine*(.021+.27*rim)*(.23+.77*pool);
              lamps+=roadSky(ray)*coat*smoothstep(.0,.14,ray.y)*(1.-smoothstep(.0,.13,burn));
            }
          }
        }
        float lambert=max(.0,dot(n,sun));
        vec3 lit=paint*(ambient*(.64+.24*n.y)+sunlight*(.06+.77*lambert));
        lit+=sunlight*shine*pow(max(0.,dot(n,normalize(sun+eye))),power);
        if(kind>8.5&&kind<10.5)lit+=paint*(.09+.78*dusk);
        gl_FragColor=vec4(atmosphere(lit+lamps,p),1.);
        #include <colorspace_fragment>
      }`
  });
}

// One indexed mesh per neighbourhood and detail level. Points in a lot are
// defined by frontage (u), height above the floor and setback from the road.
function batch(city=false){
  // A full survey emits millions of vertices. Write in the final precision
  // from the start and grow all three attributes together, once per face.
  let capacity=256,vertices=0,count=0;
  let xyz=new Float32Array(3*capacity),tint=new Float32Array(3*capacity);
  let surface=new Float32Array(3*capacity),indices=new Uint32Array(2*capacity);
  function grow(buffer,size){
    const next=new buffer.constructor(size);
    next.set(buffer);return next;
  }
  function reserve(n){
    if(vertices+n<=capacity)return;
    capacity=max(capacity*2,vertices+n);
    xyz=grow(xyz,3*capacity);tint=grow(tint,3*capacity);
    surface=grow(surface,3*capacity);
  }
  function vertex(x,y,z,r,g,b,u,v,type){
    const i=3*vertices++;
    xyz[i]=x;xyz[i+1]=y;xyz[i+2]=z;
    tint[i]=r;tint[i+1]=g;tint[i+2]=b;
    surface[i]=u;surface[i+1]=v;surface[i+2]=type;
  }
  function triangle(a,b,c){
    if(count+3>indices.length)indices=grow(indices,indices.length*2);
    indices[count++]=a;indices[count++]=b;indices[count++]=c;
  }
  const parts=[],interiors=[],roads=[];
  function markRoad(start,paved=true,span){
    if(start===count)return;
    const last=roads.at(-1);
    if(last&&last.end===start&&last.paved===paved&&last.span===span)last.end=count;
    else roads.push({start,end:count,paved,span});
  }
  // A probe may be created inside a wall volume (replay seek, camera
  // change). Store its floor and first wall index for a containment test.
  function interior(q,top){
    interiors.push({q,top,start:count});
  }
  const palette=new Map();
  function color(c){
    let col=palette.get(c);
    if(!col){col=new T.Color(c);palette.set(c,col)}
    return col;
  }
  function face(c,points,type=0,u=1,low=0,high=1,offset=0){
    const col=color(c);
    // City roof and cladding profiles use metres along the eave and up
    // the pitch, independent of the surveyed bearing of the street.
    if(city&&type<=-6){
      const [a,b,c]=points;
      u=hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      high=hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]);
    }else if(city&&type>0){
      const [a,b]=points;
      u=max(1,round(hypot(b[0]-a[0],b[2]-a[2])/2.8));
      offset=u*.5;
    }
    const start=vertices;
    reserve(points.length);
    for(let i=0;i<points.length;i++){
      const point=points[i];
      vertex(point[0],point[1],point[2],col.r,col.g,col.b,
        (i===0||i===3?-.5:.5)*u+offset,i<2?low:high,type);
    }
    triangle(start,start+1,start+2);
    if(points.length===4)triangle(start,start+2,start+3);
  }
  function solid(P,x,y,z,w,h,d,col,wall=0,top=col,base=0,lid=0,omit=0){
    if(omit===31)return;
    const a=x-w/2,b=x+w/2,u=z-d/2,v=z+d/2;
    const q=[P(a,y,u),P(b,y,u),P(b,y,v),P(a,y,v)];
    const r=[P(a,y+h,u),P(b,y+h,u),P(b,y+h,v),P(a,y+h,v)];
    if(w>=1&&h>=1&&d>=1)interior(q,r[0][1]);
    // The skyline computes its normals and window addresses in world
    // space. Reuse each corner across its two walls and, where the finish
    // matches, its top. Keep separate UVs for individually mapped panels.
    if(city&&wall>=-3){
      const start=vertices,paint=color(col);
      reserve(8);
      // Integral bay counts keep the sash away from the corners of a
      // rotated cottage. The two axes share the four corner vertices.
      const bays=max(1,round(w/2.8)),ends=max(1,round(d/2.8));
      for(const row of [q,r])for(let i=0;i<4;i++){
        const p=row[i];
        vertex(p[0],p[1],p[2],paint.r,paint.g,paint.b,(i===1||i===2?bays:0)+(i>=2?ends:0),0,wall);
      }
      for(let i=0;i<4;i++)if(!(omit&(1<<i))){
        const j=start+(i+1)%4,k=start+i;
        triangle(k,j,j+4);triangle(k,j+4,k+4);
      }
      if(!(omit&16)){
        if(top===col&&wall===lid){
          triangle(start+4,start+5,start+6);triangle(start+4,start+6,start+7);
        }
        else face(top,r,lid);
      }
      return;
    }
    for(let i=0;i<4;i++){
      if(omit&(1<<i))continue;
      const j=(i+1)%4;
      const windows=wall===1||wall===11||wall===12,door=wall===1&&i===0;
      const bays=windows?max(1,round((i%2?d:w)/3.05))|Number(door):1;
      face(col,[q[i],q[j],r[j],r[i]],door?2:wall,
        bays,windows?(y-base)/3:0,windows?(y+h-base)/3:1,windows&&bays%2?.5:0);
    }
    if(!(omit&16))face(top,r,lid);
  }
  // Split each road ribbon against the terrain tile boundaries and the
  // diagonal of each triangle. Every resulting face follows the real slope,
  // even as the road bends across a steep shoreline.
  function pavement(ground,quad,type,approach){
    const first=count;
    const offset=.15;
    const polys=[quad];
    for(let axis=0;axis<3;axis++){
      const level=p=>axis===2?p[0]+p[1]:p[axis];
      let lower=Infinity,upper=-Infinity;
      for(const p of quad){const a=level(p);lower=min(lower,a);upper=max(upper,a)}
      for(let line=(floor(lower/25)+1)*25;line<upper;line+=25){
        const count=polys.length;
        for(let i=0;i<count;i++){
          const poly=polys[i],left=[],right=[];
          let prev=poly[poly.length-1],a=level(prev)-line;
          for(const next of poly){
            const b=level(next)-line;
            if(a*b<0){
              const t=a/(a-b),q=[];
              for(let k=0;k<4;k++)q[k]=prev[k]+t*(next[k]-prev[k]);
              left.push(q);right.push(q);
            }
            if(b<=0)left.push(next);
            if(b>=0)right.push(next);
            a=b;prev=next;
          }
          if(left.length>=3&&right.length>=3){polys[i]=left;polys.push(right)}
        }
      }
    }
    // The same cut point belongs to both neighbouring terrain triangles.
    // Project it once. Never merge across a curb, driveway or paint change.
    const projected=polys.length>1?new Map():null;
    function project(point){
        const cached=projected?.get(point);
        if(cached!==undefined)return cached;
        const [x,z,u,v]=point;
        // The quay slab projects over the shoreline. Join the terminal
        // road at its actual deck level, then ease down to the survey.
        const quay=x<1075&&x>1000&&abs(z-1100)<12;
        const seat=type===6.36?.07*max(0,1-v/12):0;
        const apron=abs(z-810)<5&&abs(x-1450)<.001||abs(z-1150)<5&&abs(x-2529)<.001;
        let y=quay?3.15+.11*min(1,(1075-x)/4):ground(x,z)+(apron?.07:offset)+seat;
        if(approach){
          const {x:a,z:b,dx,dz}=approach;
          if(abs((x-a)*dx+(z-b)*dz)<.001)y=approachHeight(approach,(z-b)*dx-(x-a)*dz,ground);
        }
        const id=vertices;
        reserve(1);
        vertex(x,y,z,.086,.086,.082,u,v,type);
        projected?.set(point,id);
        return id;
    }
    for(const poly of polys){
      const a=poly[0],x=Math.fround(a[0]),z=Math.fround(a[1]);
      const start=project(a);
      let last=project(poly[1]);
      for(let i=2;i<poly.length;i++){
        const b=poly[i-1],c=poly[i],next=project(c);
        const area=(Math.fround(b[0])-x)*(Math.fround(c[1])-z)-
          (Math.fround(b[1])-z)*(Math.fround(c[0])-x);
        if(area!==0)triangle(start,last,next);
        last=next;
      }
    }
    // The unsealed farm tracks retain grass handling and texture.
    markRoad(first,type!==4.75);
  }
  function geometry(){
    if(!vertices)return null;
    const g=new T.BufferGeometry();
    const Index=vertices>65535?T.Uint32BufferAttribute:T.Uint16BufferAttribute;
    g.setIndex(new Index(indices.subarray(0,count),1));
    g.interiors=interiors;
    g.setAttribute('position',new T.Float32BufferAttribute(xyz.subarray(0,vertices*3),3));
    for(const part of parts){
      part.index=g.index;part.geometry=g;
      if(part.span)part.position=g.attributes.position;
    }
    g.setAttribute('color',new T.Float32BufferAttribute(tint.subarray(0,vertices*3),3));
    g.setAttribute('surface',new T.Float32BufferAttribute(surface.subarray(0,vertices*3),3));
    if(roads.length)indexRoads(g,roads);
    // Reuse the exact box centre for the sphere to avoid a third scan.
    g.computeBoundingBox();
    const sphere=g.boundingSphere=new T.Sphere();
    const {x,y,z}=g.boundingBox.getCenter(sphere.center);
    let radius2=0;
    for(let i=0;i<vertices*3;i+=3){
      const dx=xyz[i]-x,dy=xyz[i+1]-y,dz=xyz[i+2]-z;
      radius2=max(radius2,dx*dx+dy*dy+dz*dz);
    }
    sphere.radius=Math.sqrt(radius2);
    return g;
  }
  function mark(b,start){
    if(start===count)return;
    const part={start,count:count-start};
    b.parts.push(part);
    parts.push(part);
  }
  return {face,solid,interior,pavement,geometry,mark,markRoad,get cursor(){return count},get vertexCount(){return vertices}};
}

// Place each building inside its surveyed lot. A local seed decouples
// architectural choices from the placement sequence for adjacent streets.
function dwelling(lot,layers,ground,rand,pick,poles,plan){
  const [shell,yard,street,details=street]=layers;
  const {road,shop,block,paint,roof,city}=lot;
  let state=Math.imul(round(lot.x*19),31817)^Math.imul(round(lot.z*17),99181);
  const vary=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const w=lot.w*(shop?1:.73+.27*vary()),d=lot.d*(.8+.2*vary());
  const inset=(lot.d-d)*(.75*vary()-.29),front=lot.front+inset;
  const [x,,z]=lot.P((lot.w-w)*(vary()-.5)*.7,0,inset);
  const yaw=(vary()-.5)*(city||shop?.082:.29);
  const dx=lot.dx*Math.cos(yaw)-lot.dz*Math.sin(yaw),dz=lot.dz*Math.cos(yaw)+lot.dx*Math.sin(yaw);
  const y=ground(x,z)+.44,base=lot.y+lot.base-y;
  const P=(u,v,r)=>[x+dx*u-dz*r*lot.sign,y+v,z+dz*u+dx*r*lot.sign];
  const {storeys}=lot,h=3*storeys+.12,e=w*.5,s=d*.5;
  const endOn=!block&&!shop&&vary()<.39;
  const roofH=shop?.78:min(4.5,(endOn?w:d)*(.19+rand()*.157));
  // Make the shared placement draws before checking corners. A failed
  // setback here must never move the next town or its damage targets.
  const len=front-s-road+.86;
  const flueOffset=!block&&!shop?rand()-.5:0,solar=!block&&!shop&&rand()<.36;
  const sign=rand()>.5?1:-1,hedge=!shop&&rand()<.61;
  const tree=!shop&&rand()<.72,height=tree?4+rand()*5.6:0,seed=tree?rand():0;
  const parked=len>6.4&&rand()<.58?pick(cars):null,streetlight=rand()<.21;
  // The coarse street mask can miss a footway or farm track crossing a
  // corner. Check the yawed footprint, porch and parking against the mesh.
  const onStreet=(u,v)=>plan.obstructed(x+dx*u-dz*v*lot.sign,z+dz*u+dx*v*lot.sign);
  for(const k of sides){
    const edge=k*(e+.51);
    if(onStreet(edge,-s-.52)||onStreet(edge,s+.52)||onStreet(edge,0)||
       onStreet(k*(block?1.96:shop?e*.91:min(e-.38,3.91)),-s-2.17))return;
  }
  if(onStreet(0,-s-2.17)||onStreet(0,s+.52))return;
  const owner=endOn?register(x,z,d,w,y+h,roofH,-dz,dx):register(x,z,w,d,y+h,block?0:roofH,dx,dz);
  const finish=track(owner,y+base,shop?'shop':block?'apartment':'house',layers);
  // Projecting fittings share the shell's damage and replay record. Use
  // lot axes even when an end-on cottage has a transverse ridge.
  function fitting(point,width,depth,height){
    (owner.crown??=[]).push({x:point[0],z:point[2],bottom:point[1],dx,dz,
      w:width*.5,d:depth*.5,eaves:point[1]+height,rise:0});
  }
  const trimPaint=vary()<.37?0x464d50:trim;
  // Read an existing draw. Additional fittings must not advance either
  // the house sequence (roof, garden, car) or the street layout sequence.
  const detail=state>>>8;
  const accent=[0x355654,0x80503a,0x495366,0x6b352b][detail&3];
  function frontPanel(color,left,right,low,high,projection,type=0){
    const v=-s-projection;
    details.face(color,[P(left,low,v),P(right,low,v),P(right,high,v),P(left,high,v)],type);
  }
  function ledge(color,left,right,level,from,to){
    details.face(color,[P(left,level,-s-from),P(right,level,-s-from),
      P(right,level,-s-to),P(left,level,-s-to)]);
  }
  if(!block){
    // Four walls meet the actual roof planes. Leave out the hidden lid,
    // and reserve a blank width of wall for the industrial loading bays.
    const sill=[P(-e,base,-s),P(e,base,-s),P(e,base,s),P(-e,base,s)];
    const plate=[P(-e,h,-s),P(e,h,-s),P(e,h,s),P(-e,h,s)];
    shell.interior(sill,plate[0][1]);
    for(let i=0;i<4;i++){
      const j=(i+1)%4,bays=round((i%2?d:w)/3.05)|Number(i===0);
      shell.face(paint,[sill[i],sill[j],plate[j],plate[i]],i?1:shop?0:2,
        bays,base/3,h/3,bays%2?.5:0);
    }
    // A gabled cottage, a hipped roof or a clipped gable. At the wall the
    // drip edge always climbs back to exactly h, even on shallow sheds.
    const R=endOn?(u,v,r)=>P(r,v,u):P;
    const a=endOn?s:e,b=endOn?e:s,t=b+.49;
    const ridge=h+roofH,lip=h-.49*roofH/b;
    const style=shop?1:vary(),clipped=style>=.21&&style<.4;
    const hip=style<.4?min(a*.58,b*(.57+.41*vary())):0;
    const r=hip&&!clipped?a+.49*hip/b:a+.44;
    const cut=clipped?.43+.22*vary():1;
    const shoulder=h+(1-cut)*roofH,peak=r-cut*hip;
    // Fold a metal or clay cap over the ridge and return the fascia at
    // the actual hip, clipped gable or rake. Both pitches use roof axes.
    const clay=(roof>>>16)>(roof&255)+34;
    const flashing=shop?trim:clay?0x874437:slate;
    for(const k of sides){
      const v=t*k;
      if(clipped){
        const left=R(-r,shoulder,k*b*cut),right=R(r,shoulder,k*b*cut);
        shell.face(roof,[R(-r,lip,v),R(r,lip,v),right,left],3,a/1.5,0,(t-b*cut)*.5);
        shell.face(roof,[left,right,R(peak,ridge,0),R(-peak,ridge,0)],3,a/1.5,(t-b*cut)*.5,t*.5);
      }else shell.face(roof,[R(-r,lip,v),R(r,lip,v),R(peak,ridge,0),R(-peak,ridge,0)],3,a/1.5,0,t*.5);
      yard.face(trimPaint,[R(-r,lip,v),R(r,lip,v),R(r,lip-.19,v),R(-r,lip-.19,v)]);
      const ridgeLip=ridge-.16*roofH/b+.024;
      details.face(flashing,[R(-peak,ridgeLip,k*.16),R(peak,ridgeLip,k*.16),
        R(peak,ridge+.11,0),R(-peak,ridge+.11,0)]);
      details.face(0x69655c,[R(-r,lip-.19,v),R(r,lip-.19,v),R(a,lip-.19,k*b),R(-a,lip-.19,k*b)]);
      details.face(slate,[R(-r,lip,v-k*.097),R(r,lip,v-k*.097),R(r,lip-.09,v+k*.03),R(-r,lip-.09,v+k*.03)]);
      if(hip){
        const level=clipped?shoulder:lip,edge=clipped?b*cut:t;
        shell.face(roof,[R(k*r,level,-edge),R(k*r,level,edge),R(k*peak,ridge,0)],3,b/1.5,0,a/2);
        details.face(trimPaint,[R(k*r,level,-edge),R(k*r,level,edge),
          R(k*r,level-.19,edge),R(k*r,level-.19,-edge)]);
      }
      if(!hip||clipped){
        for(const j of sides){
          const top=clipped?shoulder:ridge,q=clipped?j*b*cut:0;
          details.face(trimPaint,[R(k*r,lip,j*t),R(k*r,top,q),
            R(k*r,top-.19,q),R(k*r,lip-.19,j*t)]);
        }
        if(clipped)shell.face(paint,[R(k*a,h,-b),R(k*a,h,b),R(k*a,shoulder,b*cut),R(k*a,shoulder,-b*cut)]);
        else shell.face(paint,[R(k*a,h,-b),R(k*a,h,b),R(k*a,ridge,0)]);
        const clearance=clipped?shoulder-h:roofH;
        if(!shop&&clearance>1.42){
          const u=k*(a+.035),g=clearance>2.8?.74:.48;
          yard.face(0x273338,[R(u,h+.38,-g),R(u,h+.38,g),R(u,h+1.14,g),R(u,h+1.14,-g)],8);
          street.face(trimPaint,[R(u,h+.38,-g-.1),R(u,h+.38,g+.1),R(u,h+.25,g+.1),R(u,h+.25,-g-.1)]);
          const m=u+k*.038;
          details.face(trimPaint,[R(m,h+.38,-.047),R(m,h+.38,.047),R(m,h+1.14,.047),R(m,h+1.14,-.047)]);
        }
      }
      // Keep the downpipe beside the outer bay and drain to local grade.
      const drain=(detail&4?k:-k)*(a-.22),foot=R(drain,0,k*(b+.11));
      const lo=ground(foot[0],foot[2])-y+.09;
      const pipe=(u,l,q)=>R(drain+u,l,k*q);
      details.face(slate,[pipe(-.068,lo,b+.11),pipe(.068,lo,b+.11),
        pipe(.068,lip-.48,b+.11),pipe(-.068,lip-.48,b+.11)]);
      details.face(slate,[pipe(-.068,lip-.48,b+.11),pipe(.068,lip-.48,b+.11),
        pipe(.068,lip-.08,t+.02),pipe(-.068,lip-.08,t+.02)]);
    }
    const panel=(u,v,stand=.056)=>R(u,ridge+stand-roofH*abs(v),b*v);
    function roofLight(u,k,half){
      const left=u-half,right=u+half;
      const glass=shop?yard:details;
      glass.face(0x455762,[panel(left,k*.68),panel(right,k*.68),
        panel(right,k*.28),panel(left,k*.28)],8);
      details.face(trimPaint,[panel(u-.055,k*.68,.098),panel(u+.055,k*.68,.098),
        panel(u+.055,k*.28,.098),panel(u-.055,k*.28,.098)]);
      details.face(flashing,[panel(left-.09,k*.68),panel(right+.09,k*.68),
        panel(right+.09,k*.73,.012),panel(left-.09,k*.73,.012)]);
    }
    if(shop){
      // Paired rows of roof lights above the loading bays.
      for(const i of [-1,0,1])for(const k of sides){
        roofLight(i*a*.56,k,1.24);
      }
    }else{
      const chimney=flueOffset*min(a*1.18,peak*1.58);
      const flue=ridge+.46+.65*vary();
      yard.solid(R,chimney,ridge-1.23,.72,.71,flue-ridge+1.23,.79,vary()<.5?0x705247:0x5d6160,0,0x989489);
      fitting(R(chimney,ridge-1.23,.72),endOn?.79:.71,endOn?.71:.79,flue-ridge+1.23);
      // Fold the lead apron down the pitch. A stone coping surrounds
      // the soot-dark opening rather than sealing the chimney top.
      street.face(slate,[panel(chimney-.54,.12/b),panel(chimney+.54,.12/b),
        panel(chimney+.54,1.43/b),panel(chimney-.54,1.43/b)]);
      street.face(0x989489,[R(chimney-.355,flue,1.115),R(chimney+.355,flue,1.115),
        R(chimney+.39,flue-.14,1.17),R(chimney-.39,flue-.14,1.17)]);
      street.face(0x181616,[R(chimney-.24,flue+.025,.44),R(chimney+.24,flue+.025,.44),
        R(chimney+.24,flue+.025,1),R(chimney-.24,flue+.025,1)]);
      if(solar){
        const u=min(a*.72,peak+.18*hip),v=u*(.43+vary()*.48);
        yard.face(0x223444,[panel(-u,-.82),panel(v,-.82),panel(v,-.24),panel(-u,-.24)],-1);
        for(const q of [-.82,-.24])details.face(0x929899,[panel(-u,q-.01,.087),panel(v,q-.01,.087),
          panel(v,q+.01,.087),panel(-u,q+.01,.087)]);
      }else if(!hip&&roofH>1.95&&vary()<.63){
        // Cut the cheeks, valleys and ridge into the parent pitch. The
        // rear vertices sit on its surface rather than floating above it.
        const count=a>5&&vary()<.52?2:1;
        const center=count===2?a*.44:(vary()-.5)*a*.92;
        const half=count===2?.94:1.1+vary()*.49;
        const toe=h+roofH*.15,top=h+roofH*.67,gable=h+roofH*.89;
        for(let j=0;j<count;j++){
          const u=j?-center:center,v=-b*.85;
          const left=R(u-half,top,v),right=R(u+half,top,v);
          const tip=R(u,gable,v),join=R(u,gable,-b*.11);
          yard.face(paint,[R(u-half,toe,v),R(u+half,toe,v),right,left],1,1,.08,.92,.5);
          yard.face(trimPaint,[left,right,tip]);
          for(const k of sides){
            const q=u+k*half,upper=k<0?left:right,lower=R(q,top,-b*.33);
            yard.face(paint,[R(q,toe,v),upper,lower]);
            yard.face(roof,[upper,tip,join,lower],3,1,0,b*.37);
            details.face(accent,[upper,tip,R(u,gable-.126,v-.094),R(q,top-.126,v-.094)]);
          }
        }
      }else if(detail&8){
        roofLight((detail&16?1:-1)*peak*.42,-1,min(.88,peak*.43));
      }
      // Return each corner board and dress windows on the shader's
      // odd-bay frontage. Leave the centre bay clear for the front door.
      for(const k of sides){
        const u=e*k;
        street.face(trimPaint,[P(u,0,-s-.035),P(u-k*.19,0,-s-.035),P(u-k*.19,h,-s-.035),P(u,h,-s-.035)]);
        const q=u+k*.035;
        details.face(trimPaint,[P(q,0,-s),P(q,0,-s+.19),P(q,h,-s+.19),P(q,h,-s)]);
      }
      const bays=round(w/3.05)|1,bay=w/bays;
      const shutters=detail&32,boxes=detail&64;
      for(let j=0;j<storeys;j++)for(let i=0;i<bays;i++){
        const u=(i-(bays-1)*.5)*bay,l=3*j;
        if(!u&&!j)continue;
        const left=u-bay*.253,right=u+bay*.253;
        if(shutters){
          frontPanel(accent,left-bay*.15,left,l+.74,l+2.28,.066);
          frontPanel(accent,right,right+bay*.15,l+.74,l+2.28,.066);
        }else{
          // Sloped head flashing and a projecting drip rail.
          const lft=left-.09,rgt=right+.09;
          details.face(roof,[P(lft,l+2.37,-s),P(rgt,l+2.37,-s),
            P(rgt,l+2.26,-s-.37),P(lft,l+2.26,-s-.37)]);
          frontPanel(trimPaint,lft,rgt,l+2.17,l+2.26,.37);
        }
        const box=boxes&&j===storeys-1,depth=box?.31:.17;
        if(shutters&&!box)continue;
        ledge(box?0x516036:trimPaint,left,right,l+.744,0,depth);
        frontPanel(box?accent:trimPaint,left,right,l+(box?.48:.652),l+.744,depth);
        if(box)for(const k of [left,right])details.face(accent,[P(k,l+.48,-s),P(k,l+.48,-s-depth),
          P(k,l+.744,-s-depth),P(k,l+.744,-s)]);
      }
    }
  }else{
    const tall=storeys>6,k=vary()>.5?1:-1;
    const glazing=tall&&vary()<.68?11:city||vary()<.54?12:1;
    const stepped=storeys>3&&vary()<.59;
    const terrace=stepped?h-3*(tall?2:1):h;
    const capW=stepped?w*(.61+vary()*.21):w,capD=stepped?d*.81:d;
    const center=k*(w-capW)*.38;
    shell.solid(P,0,base,0,w,terrace-base,d,paint,glazing,roof,0,-2);
    if(stepped)shell.solid(P,center,terrace,0,capW,h-terrace,capD,
      vary()<.5?paint:0x807d77,glazing===11?12:glazing,roof,0,-2);
    // A cast parapet, lift room and paired condenser fans. Vary which
    // service edge is occupied so successive roofs read differently.
    const roofEdge=vary()<.5?slate:0xa7a599;
    for(const i of sides){
      const z=capD*i*.5,u=center+i*capW*.5;
      yard.face(roofEdge,[P(center-capW*.5,h,z),P(center+capW*.5,h,z),P(center+capW*.5,h+.39,z),P(center-capW*.5,h+.39,z)]);
      yard.face(roofEdge,[P(u,h,-capD*.5),P(u,h,capD*.5),P(u,h+.39,capD*.5),P(u,h+.39,-capD*.5)]);
      // Mitre the coping so the corner triangles never fight each other.
      const rim=(p,q,t)=>P(center+p*(capW*.5+t),h+.39,q*(capD*.5+t));
      details.face(trimPaint,[rim(-1,i,.06),rim(1,i,.06),rim(1,i,-.17),rim(-1,i,-.17)]);
      details.face(trimPaint,[rim(i,-1,.06),rim(i,1,.06),rim(i,1,-.17),rim(i,-1,-.17)]);
      if(stepped){
        const top=terrace+.88;
        details.face(0x47535a,[P(-e,terrace,s*i),P(e,terrace,s*i),P(e,top,s*i),P(-e,top,s*i)],-6);
        details.face(0x47535a,[P(e*i,terrace,-s),P(e*i,terrace,s),P(e*i,top,s),P(e*i,top,-s)],-6);
      }
    }
    const lift=center+k*capW*.19;
    const condenser=center-k*capW*.22;
    if(tall||vary()<.63){
      const height=tall?2.68:1.96;
      fitting(P(lift,h,capD*.133),capW*.37,capD*.42,height+.17);
      yard.solid(P,lift,h,capD*.133,capW*.37,height,capD*.42,0x7e8380,0,0xaaa9a3,0,-2);
      street.solid(P,lift,h+height,capD*.133,capW*.37+.27,.17,capD*.42+.27,slate);
      const door=-capD*.077-.035;
      street.face(0x505959,[P(lift-.71,h,door),P(lift+.71,h,door),
        P(lift+.71,h+height-.12,door),P(lift-.71,h+height-.12,door)],-4);
      // Service louvers above the fans. The supply duct returns to the
      // lift room, leaving the front edge of the roof open for access.
      const end=lift-k*capW*.185;
      for(let j=0;j<4;j++){
        const l=h+height-.43-j*.19;
        details.face(slate,[P(end,l,.04*capD),P(end,l,.27*capD),
          P(end-k*.16,l-.085,.27*capD),P(end-k*.16,l-.085,.04*capD)]);
      }
      // Leave out sealed ends where the two branches join the trunk.
      const start=condenser+k*.84,joint=condenser+k*1.25,run=capD*.149;
      const duct=(a,b,q,l,omit)=>details.solid(P,(a+b)/2,h,q,abs(a-b),.36,l,0x858987,0,0x989e9d,0,0,omit);
      duct(start,joint+.18*k,-run,.36,k>0?8:2);
      duct(joint-.18*k,joint+.18*k,0,2*run-.36,5);
      duct(start,end,run,.36,10);
    }
    for(const i of sides){
      const q=capD*.149*i;
      yard.solid(P,condenser,h,q,1.68,.74,1.69,0x888782,0,0xb7b6af,0,-3);
      for(const j of sides){
        const u=condenser+j*.87;
        details.face(slate,[P(u,h+.09,q-.63),P(u,h+.09,q+.63),P(u,h+.59,q+.63),P(u,h+.59,q-.63)]);
      }
    }
    // Pavers or tilted panels, always below the front parapet.
    for(const i of sides){
      const u=center+i*capW*.224,a=capW*.202;
      const q=-capD*.45,v=-capD*.31;
      const pv=detail&8,edge=h+(pv?.32:.045);
      details.face(pv?0x243947:0xada899,[P(u-a,h+.045,q),P(u+a,h+.045,q),
        P(u+a,edge,v),P(u-a,edge,v)],pv?-1:13);
      if(pv)details.face(slate,[P(u-a,h,v),P(u+a,h,v),P(u+a,edge,v),P(u-a,edge,v)]);
    }
    // Curb-mounted rooflights behind the lift room fit inside even the
    // narrowest setback without crossing its cap or the parapet coping.
    const lights=detail&64?3:2;
    for(let j=0;j<lights;j++){
      const u=center+((j+.5)/lights-.5)*capW*.87;
      details.solid(P,u,h,capD*.414,capW*.56/lights,.22,capD*.083,roofEdge,0,0x364855,0,8);
    }
    if(tall||city){
      shell.solid(P,0,base,0,w+.8,3.08-base,d+.76,0x626864,11,0x908e87);
      yard.solid(P,0,3.09,-s-.97,w*.78,.23,2.27,0x544f46);
      frontPanel(accent,-w*.39,w*.39,3.09,3.32,2.14);
      for(const i of sides){
        const u=i*w*.324;
        details.face(slate,[P(u,3.32,-s-1.93),P(u,3.32,-s-1.76),P(u,4.72,-s),P(u,4.93,-s)]);
      }
    }
    // The lobby steps forward on blocks with a wider commercial base.
    const entry=(tall||city)?.43:.053;
    frontPanel(accent,-1.38,1.38,.16,2.38,entry);
    for(const i of sides){
      frontPanel(0x24333c,i*.062,i*.93,.28,2.23,entry+.048,8);
      frontPanel(0xb4ada2,i*.18,i*.24,.9,1.48,entry+.095);
      frontPanel(0xffdd98,i*1.06,i*1.22,1.65,2.12,entry+.085,9);
    }
    const shade=detail&16?.39:.18;
    const trimAt=(u,v,l)=>P(u*(e+.047),l,v*(s+.047));
    for(let i=tall||city?2:1;i*3<terrace-.5;i++){
      const level=i*3;
      // Wrap the back and side walls at the floor line between panes.
      details.face(roofEdge,[trimAt(-1,1,level-.14),trimAt(1,1,level-.14),
        trimAt(1,1,level+.08),trimAt(-1,1,level+.08)]);
      for(const j of sides){
        details.face(roofEdge,[trimAt(j,-1,level-.14),trimAt(j,1,level-.14),
          trimAt(j,1,level+.08),trimAt(j,-1,level+.08)]);
      }
      if(glazing===11){
        ledge(trimPaint,-e,e,level,0,shade);
        frontPanel(roofEdge,-e,e,level-.13,level,shade);
      }
    }
    if(glazing===11){
      const step=w/4;
      for(let i=-2;i<=2;i++)yard.solid(P,i*(step-.1),3.04,-s-.21,.31,terrace-2.85,.62,0xa19f96);
    }else{
      const a=w*.33,u=-k*w*.217;
      for(let i=1;i*3<terrace-.5;i++){
        const level=i*3;
        street.solid(P,u,level-.19,-s-.59,a,.19,1.39,0x898883);
        street.face(0x283637,[P(u-a*.5,level,-s-1.27),P(u+a*.5,level,-s-1.27),
          P(u+a*.5,level+.94,-s-1.27),P(u-a*.5,level+.94,-s-1.27)],-6);
        ledge(trimPaint,u-a*.5,u+a*.5,level+.94,1.19,1.34);
        for(const j of sides){
          const q=u+j*a*.5;
          details.face(0x283637,[P(q,level,-s),P(q,level,-s-1.27),
            P(q,level+.94,-s-1.27),P(q,level+.94,-s)],-6);
          frontPanel(trimPaint,q-.053,q+.053,level,level+.96,1.31);
        }
        if(detail&32&&level+3>terrace-.5){
          details.face(accent,[P(u-a*.5,level+2.58,-s),P(u+a*.5,level+2.58,-s),
            P(u+a*.5,level+2.24,-s-1.17),P(u-a*.5,level+2.24,-s-1.17)]);
          frontPanel(trim,u-a*.5,u+a*.5,level+2.06,level+2.24,1.17);
        }
      }
    }
  }
  // Project over the entry without blocking the nearest parking space.
  // Omit the rear faces against the house and the buried sides of steps.
  if(shop){
    // A clerestory follows the rolling bays across the blank wall. Keep
    // the structural head, side tracks and rubber seals separate in relief.
    frontPanel(accent,-w*.465,w*.465,4.91,5.89,.052);
    for(const i of [-1,0,1]){
      const u=i*w*.28;
      yard.face(0x47505a,[P(u-2,0,-s-.09),P(u+2,0,-s-.09),P(u+2,4.33,-s-.09),P(u-2,4.33,-s-.09)],-4);
      frontPanel(0x282c31,u-2.21,u+2.21,4.21,4.44,.19);
      frontPanel(0x222324,u-2,u+2,.03,.19,.145);
      frontPanel(0xfad9a3,u-.47,u+.47,4.28,4.39,.23,9);
      frontPanel(0x283941,u-w*.133,u+w*.133,5.02,5.78,.096,8);
      for(const q of [-1,0,1])frontPanel(trim,u+q*w*.066-.052,u+q*w*.066+.052,5.02,5.78,.138);
      for(const k of sides){
        const post=u+2.16*k;
        frontPanel(slate,u+k*1.94,u+k*2.19,0,4.21,.16);
        frontPanel(trimPaint,u+k*2.08,u+k*2.19,.03,4.21,.205);
        street.face(0xc2963f,[P(post-.1,0,-s-.41),P(post+.1,0,-s-.41),
          P(post+.1,1.23,-s-.41),P(post-.1,1.23,-s-.41)]);
        ledge(0x916e32,post-.1,post+.1,1.23,.41,.21);
        const edge=post-k*.1;
        details.face(0x916e32,[P(edge,0,-s-.41),P(edge,0,-s-.21),
          P(edge,1.23,-s-.21),P(edge,1.23,-s-.41)]);
        for(const v of [.39,.85])frontPanel(0x252a2d,post-.1,post+.1,v,v+.14,.446);
      }
    }
    yard.solid(P,0,4.47,-s-.83,w*.91,.23,1.69,0xad9b80,0,slate,0,3);
    fitting(P(0,4.47,-s-.83),w*.91,1.69,.23);
    for(const k of sides){
      const u=k*w*.43;
      street.face(slate,[P(u,3.5,-s),P(u,3.72,-s),P(u,4.47,-s-1.24),P(u,4.47,-s-1.55)]);
      const q=k*w*.478;
      frontPanel(accent,q-.156,q+.156,.04,5.92,.086);
    }
    // The wicket door fits entirely outside the last bumper.
    const wicket=(detail&16?1:-1)*(w*.379+1.08);
    frontPanel(accent,wicket-.54,wicket+.54,0,2.31,.098);
    frontPanel(0x334345,wicket-.39,wicket+.39,1.12,2.14,.139,8);
    frontPanel(0xd3ccc0,wicket+.33,wicket+.41,.83,1.09,.159);
    frontPanel(trimPaint,-w*.455,w*.455,4.47,4.57,1.703);
  }else{
    const porch=vary(),gabled=!block&&porch<.4;
    const a=block?1.74:porch>.73?min(e-.59,3.7):1.35+.32*vary();
    const cap=a+.21,end=-s-1.7,edge=end-.22;
    const stoop=gabled?0x918273:stone;
    street.face(stoop,[P(-a,.16,-s),P(a,.16,-s),P(a,.16,end),P(-a,.16,end)]);
    street.face(0x65605a,[P(-a,base,end),P(a,base,end),P(a,.16,end),P(-a,.16,end)]);
    for(const k of sides){
      const u=k*a;
      street.face(0x65605a,[P(u,base,-s),P(u,base,end),P(u,.16,end),P(u,.16,-s)]);
    }
    // The step height adapts to the actual slope beneath the front door.
    const toe=P(0,0,end-.47),rise=y+.16-ground(toe[0],toe[2])-.09;
    if(rise>.28){
      const level=.16-rise*.5;
      street.face(stoop,[P(-1,level,end),P(1,level,end),P(1,level,end-.47),P(-1,level,end-.47)]);
      street.face(0x65605a,[P(-1,base,end-.47),P(1,base,end-.47),P(1,level,end-.47),P(-1,level,end-.47)]);
    }
    if(gabled){
      const tip=P(0,2.97,edge);
      street.face(trimPaint,[P(-cap,2.39,edge),P(cap,2.39,edge),tip]);
      for(const k of sides)street.face(roof,[P(k*cap,2.39,-s),P(k*cap,2.39,edge),tip,P(0,2.97,-s)],3);
      for(const k of sides)details.face(accent,[P(k*cap,2.39,edge),tip,
        P(0,2.85,edge-.071),P(k*cap,2.27,edge-.071)]);
    }else if(!block||!city&&storeys<=6){
      street.face(roof,[P(-cap,2.54,edge),P(cap,2.54,edge),P(cap,2.87,-s),P(-cap,2.87,-s)],3,cap);
      street.face(trimPaint,[P(-cap,2.4,edge),P(cap,2.4,edge),P(cap,2.54,edge),P(-cap,2.54,edge)]);
    }
    if(!block){
      const frame=w/(round(w/3.05)|1)*.215;
      frontPanel(trimPaint,-frame-.094,frame+.094,2.245,2.36,.094);
      for(const k of sides)frontPanel(trimPaint,k*frame,k*(frame+.094),.16,2.245,.094);
      const lamp=(detail&128?-1:1)*(frame+.305);
      frontPanel(slate,lamp-.15,lamp+.15,1.62,2.09,.115);
      frontPanel(0xfdd7a2,lamp-.097,lamp+.097,1.69,2.02,.154,9);
      ledge(accent,lamp-.163,lamp+.163,2.09,0,.22);
    }
    for(const k of sides){
      const u=k*(a-.14),top=block&&(city||storeys>6)?3.1:gabled?2.39+.58*.35/cap:2.598;
      street.face(trimPaint,[P(u-.08,.16,end+.12),P(u+.08,.16,end+.12),
        P(u+.08,top,end+.12),P(u-.08,top,end+.12)]);
      // Return the inside face of the post and brace the header.
      const side=u-k*.08;
      street.face(trimPaint,[P(side,.16,end+.12),P(side,.16,end+.28),
        P(side,top,end+.28),P(side,top,end+.12)]);
      const joint=q=>P(u-k*q,top+(gabled?.58*q/cap:0),end+.17);
      street.face(trimPaint,[P(side,top-.66,end+.17),P(side,top-.44,end+.17),
        joint(.52),joint(.74)]);
      if(a>2.3){
        // Broad verandas have timber balustrades either side of the step.
        frontPanel(trimPaint,k*.98,k*1.1,.16,1.05,1.58);
        for(const v of [.28,.9])frontPanel(trimPaint,k*1.1,side,v,v+.104,1.53);
        ledge(accent,k*.98,u,1.054,1.46,1.64);
        const pickets=round((abs(side)-1.1)/.45);
        for(let i=1;i<pickets;i++){
          const at=k*1.1+(side-k*1.1)*i/pickets;
          frontPanel(trimPaint,at-.046,at+.046,.38,.92,1.5);
        }
      }
    }
  }

  finish();
  // Keep the upper drive square to the parked car, then flare the mouth
  // into the surveyed verge. A yawed house must not yaw the kerb as well.
  const groundPt=(u,v,extra=.086)=>{
    const p=P(u,0,v);p[1]=ground(p[0],p[2])+extra;return p;
  };
  const wide=city?e+.46:shop?5.67:2.09,mouth=city?wide:shop?6.2:2.6;
  const kerb=road-lot.front;
  plan.markDriveway(lot.P(0,0,kerb),mouth,city?null:lot);
  const fade=city?0:min(6.7,len*.67);
  const apron=(k,at)=>{
    if(at<=fade)return groundPt(k*wide,-s-at);
    const p=P(k*wide,0,-s-fade),q=lot.P(k*mouth,0,kerb-.86);
    const f=(at-fade)/(len-fade);
    p[0]+=(q[0]-p[0])*f;p[2]+=(q[2]-p[2])*f;
    p[1]=ground(p[0],p[2])+.086;
    return p;
  };
  let left=apron(-1,0),right=apron(1,0);
  const drive=city?block?0x98948d:0x787975:shop?0x868482:vary()<.42?0x807e77:0xa49c88;
  for(let i=0;i<len;){
    const j=min(i+(city?4:3),len);
    const a=apron(-1,j),b=apron(1,j);
    yard.face(drive,[left,right,b,a],city?13:0,w/5);
    left=a;right=b;i=j;
  }
  // Clipped hedges and front walls finish before the public right of way.
  if(hedge){
    const u=sign*(e+.94),wall=vary()<.24;
    const size=wall?.18:.35+.21*vary(),height=wall?.77:.86+.68*vary();
    const tint=wall?0x786f62:vary()<.52?0x3c5028:0x34432b;
    const reach=-s-len*(.51+.23*vary()),a=groundPt(u,reach),b=groundPt(u,s+.53);
    const q=(p,w,h)=>[p[0]+dx*w,p[1]+h,p[2]+dz*w];
    if(!onStreet(u-size,reach)&&!onStreet(u+size,reach)&&!onStreet(u-size,s+.53)&&!onStreet(u+size,s+.53)){
      for(const side of sides){
        const t=side*size;
        yard.face(tint,[q(a,t,-.39),q(b,t,-.39),q(b,t,height),q(a,t,height)]);
      }
      yard.face(wall?0x9c9185:0x526836,[q(a,-size,height),q(b,-size,height),q(b,size,height),q(a,size,height)]);
      street.face(tint,[q(a,-size,-.39),q(a,size,-.39),q(a,size,height),q(a,-size,height)]);
    }
  }
  if(tree){
    const px=-sign*(e*.79+.65),pz=-s-len*.43;
    const root=groundPt(px,pz),r=height*.31;
    gardenTrees.push([root[0],root[1],root[2],height,r*2.75,seed]);
  }
  const v=-s-4.53;
  if(parked!==null&&!onStreet(0,v+2.2)&&!onStreet(2,v+2.2)&&!onStreet(0,v-2.2)&&!onStreet(2,v-2.2)){
    const [cx,cy,cz]=groundPt(1,v);
    const car=register(cx,cz,1.82,4.28,cy+1.47,0,dx,dz);
    const park=track(car,cy,'car',[street]);
    const pitch=(groundPt(1,v+1.58)[1]-groundPt(1,v-1.58)[1])/3.16;
    const bank=(groundPt(1.92,v)[1]-groundPt(.08,v)[1])/1.84;
    const facing=vary()<.52?1:-1;
    parkedCar(street,(u,h,r)=>P(1+facing*u,cy-y+h+facing*(r*pitch+u*bank),v+facing*r),parked,car);
    park();
  }
  // Streetlamp at the far end of the lot, facing over the pavement.
  if(streetlight){
    const u=sign*max(e,mouth+.85),q=lot.P(u,0,kerb+.36);
    if(plan.obstructed(q[0],q[2])||!plan.clearVerge(q[0],q[2],.41))return;
    plan.markDriveway(q,.7);
    const dy=ground(q[0],q[2])-lot.y;
    street.solid(lot.P,u,dy,kerb+.36,.145,6.9,.145,slate);
    street.solid(lot.P,u,dy+6.78,kerb-.51,.45,.23,1.98,0x92918c);
    poles.push(lot.P(u,dy+6.91,kerb-1.22));
  }
}

// Each district is culled separately. The skyline stays in view while close
// details such as vehicles and streetlights are limited to the nearest blocks.
function district(x,z){
  if(z>3400&&x>1500)return z>5200?'South crofts':z>4320?'Vesterport heights':'Vesterport';
  if(x<0)return 'West shelf';
  if(z<-6100)return 'North channel';
  if(z<-3170)return 'Ridge road';
  if(x>2550)return z<0?'East terrace':'East landing';
  if(z>1800)return x<1950?'South point':'Harbour heights';
  if(z>-850)return 'Port road';
  if(z<-2490)return 'High pastures';
  if(x<680)return 'Old quay';
  if(x<1150)return z>-1850?'Westbank':'West ridge';
  return 'Market bend';
}

export function settlements(scene,ground,uniforms,common,roads,registerPort){
  clearRoads();
  buildings.clear();gardenTrees.length=0;
  detachDistricts?.();
  const townSolids=districtGrid();
  detachDistricts=registerSolids('building',townSolids.hit);
  registerPort?.(register);
  lighthouseLots.clear();
  for(const [x,z] of lighthouseSites){
    const base=ground(x,z)+4;
    const lot=register(x,z,9,9,base+37);
    lot.bottom=base;lot.kind='lighthouse';lot.parts=[];
    lot.crown=[{...lot,w:.36,d:.36,bottom:base+37,eaves:base+41}];
    lighthouseLots.set(x,lot);
  }
  let seed=312925;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[floor(rand()*list.length)];
  const groups=new Map(),cells=new Map(),poles=[];
  const {data,width}=uniforms.street.value.image;
  const index=(x,z)=>floor((x+4100)/5)+floor((z+11800)/5)*width;
  const roadAt=(x,z)=>data[2*index(x,z)]>85;
  function zone(key){
    if(!groups.has(key))groups.set(key,[batch(),batch(),batch()]);
    return groups.get(key);
  }
  const layers=(x,z)=>zone(district(x,z));
  // A hamlet can stretch kilometres along one road. Keep the smallest
  // fittings in local tiles so a pass over one cottage doesn't submit
  // every porch along the coast. The shell still owns the damage spans.
  const houseTrim=new Map();
  function placeDwelling(lot,parts,...args){
    const key=floor(lot.x/460)*65536+floor(lot.z/460);
    if(!houseTrim.has(key))houseTrim.set(key,batch());
    dwelling(lot,[...parts,houseTrim.get(key)],...args);
  }
  function stamp(x,z,r,level){
    const x0=(x+4100)/5-.5,z0=(z+11800)/5-.5,s=r*.2;
    for(let i=floor(z0-s);i<=z0+s;i++)for(let j=floor(x0-s);j<=x0+s;j++){
      const u=(j-x0)**2+(i-z0)**2;
      if(u>s*s)continue;
      const p=2*(i*width+j),val=level*(1-.67*u/(s*s));
      if(val>data[p])data[p]=val;
    }
  }
  function clear(x,z,r){
    const u=floor(x/40),v=floor(z/40);
    for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
      const list=cells.get(i*10000+j);
      if(!list)continue;
      for(const p of list)if((p.x-x)**2+(p.z-z)**2<(p.r+r)**2)return false;
    }
    const id=u*10000+v;
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push({x,z,r});
    return true;
  }
  function develop(a,b,dx,dz,sign,local){
    const city=a>1600&&b>3400&&b<5130;
    const farms=a>680&&b<-3060&&b>-5180||a>1650&&b>5200;
    const busy=city||a>780&&a<1660&&b<-1420&&b>-2490;
    const fishing=a<680||b>2050||b<-3100;
    const sparse=a<0||b<-4400;
    if(rand()<(farms?.87:sparse?.36:busy?.093:fishing?.23:.156))return;
    const shop=(busy||a>2600||a>1000&&abs(b)<970)&&rand()<.115;
    const block=!shop&&!sparse&&(busy||a>2620)&&rand()<(city?.83:busy?.52:.126);
    const w=shop?18+rand()*7:block?17+rand()*4:8.45+rand()*6.6;
    const d=shop?13+rand()*4:block?10.5+rand()*4:7.31+rand()*4.45;
    const road=local?4.6:9.65,front=road+d/2+8.5+rand()*5.8;
    const x=a-dz*sign*front,z=b+dx*sign*front;
    if(reserved(x,z)||reservedLot(x,z)||belowRunway(x,z,35))return;
    // Reserve both ends of the runway, the terminal, approach lights, and
    // the existing quays and lighthouses. The road stays outside every lot.
    if(x>1408&&x<2583&&abs(z)<1950||abs(x-2000)<144&&abs(z)<2510||
      x>1254&&x<1403&&z>-550&&z<844||x<1150&&x>850&&z>940&&z<1520||
      x>0&&x<150&&z<-1540&&z>-1750||x<0&&x>-1210&&abs(z-1750)<66||
      abs(x-1390)<45&&abs(z+7570)<45||abs(x-2090)<49&&abs(z+9500)<49)return;
    const mid=ground(x,z);
    if(mid<4.4||mid>220||roadAt(x,z))return;
    const y=mid+.46;
    const P=(u,v,r)=>[x+dx*u-dz*r*sign,y+v,z+dz*u+dx*r*sign];
    let lo=y,hi=y;
    for(const i of sides)for(const j of sides){
      const [u,,v]=P(i*(w/2+1.2),0,j*(d/2+1.1)),q=ground(u,v);
      if(q<2.8||roadAt(u,v))return;
      lo=min(lo,q);hi=max(hi,q);
    }
    if(hi-lo>(sparse?4.74:3.7)||abs(ground(a,b)-mid)>.226*front)return;
    if(!clear(x,z,hypot(w,d)*.5+2.55))return;
    const rise=city&&x>2140&&b<4700?14:busy?6:3;
    const storeys=shop?2:block?2+floor(rand()**1.32*rise):1+Number(rand()<(busy?.68:.37));
    const paint=shop?pick([0x96948b,0xc7c1ae,0x7b888b]):pick(block&&(city||floor(x)%3)?masonry:timber);
    const roof=shop||block?pick([slate,0x73777a,0x6b6e6b]):pick(roofing);
    stamp(x,z,hypot(w,d)*.5+9,city&&block?139:84);
    // A graded apron recorded in the terrain mask remains at long range.
    for(let k=d/2;k<front-road;k+=3.3){
      const p=P(0,0,-k);stamp(p[0],p[2],shop?7.2:5.36,145);
    }
    placeDwelling({P,x,z,dx,dz,sign,road,front,w,d,y,base:lo-y-1.25,storeys,shop,block,paint,roof,city},layers(x,z),ground,rand,pick,poles,plan);
  }

  const plan=streetPlan(),streets=new Map();
  for(const road of [...roads,...lanes]){
    if(road===span)continue;
    const curve=roadCurve(road);
    plan.survey(road,curve);streets.set(road,curve);
  }
  // Allocate lots from the public right of way outwards. Use actual arc
  // length so the tighter bends have the same frontage as straight roads.
  for(const [road,curve] of streets){
    const local=lanes.includes(road),length=curve.getLength();
    const p=new T.Vector3(),t=new T.Vector3();
    if(!tracks.includes(road))for(const sign of sides){
      for(let s=11+rand()*7;s<length-3;s+=20+rand()*10){
        curve.getPointAt(s/length,p);curve.getTangentAt(s/length,t);
        develop(p.x,p.z,t.x,t.z,sign,local);
      }
    }
    if(!local){
      // Slender road lamps alternate verges along the arterial roads. Blue
      // directional panels mark the approaches, outside the runway corridor.
      for(let s=44,j=0;s<length-26;s+=79,j++){
        curve.getPointAt(s/length,p);curve.getTangentAt(s/length,t);
        if(belowRunway(p.x,p.z,30)||reservedLot(p.x,p.z)||p.x<0||p.z< -3520||p.z>2580||abs(p.x-2000)<211)continue;
        const side=j%2?1:-1,rx=-side*t.z,rz=side*t.x;
        const x=p.x+rx*9.08,z=p.z+rz*9.08,y=ground(x,z);
        if(y<3||abs(ground(p.x,p.z)-y)>2.7||plan.obstructed(x,z,road))continue;
        const P=(u,v,d)=>[x+rx*u+t.x*d*side,y+v,z+rz*u+t.z*d*side];
        const signs=layers(x,z)[2],metal=0x757575;
        if(j%7){
          signs.solid(P,0,-.32,0,.17,8.42,.17,metal);
          signs.solid(P,-1.05,7.88,0,2.32,.19,.29,metal);
          signs.solid(P,-2.04,7.68,0,.9,.2,.53,0xbeb7a7);
          poles.push(P(-2.04,7.79,0));
        }else{
          signs.solid(P,0,-.28,0,.14,2.99,.14,metal);
          signs.solid(P,0,1.92,0,2.28,1.13,.1,trim);
          signs.solid(P,0,1.98,-.068,2.16,1.01,.07,0x23547a);
          const arrow=(u,v)=>P(u,v,-.112);
          signs.face(trim,[arrow(-.79,2.29),arrow(-.79,2.62),arrow(-.28,2.455)]);
          for(const y of [2.29,2.57])signs.face(trim,[arrow(-.12,y),arrow(.81,y),arrow(.81,y+.071),arrow(-.12,y+.071)]);
        }
      }
    }
  }
  plan.emit((poly,type,tile)=>layers(tile.x0,tile.z0)[2].pavement(ground,poly,type,tile.approach));
  streetFurniture(plan,ground,layers,register);
  addRoadNetwork({ground,zone,register,gardenTrees,stamp,poles,parkedCar});
  buildLandmarks({ground,zone,register,gardenTrees,stamp,poles,tracks,roadCurve});
  plantCrops(data,width,ground,gardenTrees,zone);
  buildHamlets(ground,zone,placeDwelling,poles,plan.turns);
  // The green channel of the street atlas stores roof height, including
  // industrial buildings. The ground shader projects this in the direction
  // of the current sun. No additional scene render or shadow map is needed.
  const plotted=new Set();
  for(const group of buildings.values())for(const b of group){
    if(plotted.has(b))continue;
    plotted.add(b);
    if(b.kind==='car')continue;
    if(b.x< -4050||b.x>6090||b.z< -11750||b.z>8630)continue;
    const y=ground(b.x,b.z);
    const x=(b.x+4100)/5-.5,z=(b.z+11800)/5-.5,r=ceil(hypot(b.w,b.d)/5)+1;
    for(let i=floor(x-r);i<=x+r;i++)for(let j=floor(z-r);j<=z+r;j++){
      const a=(i-x)*5,c=(j-z)*5;
      const u=abs(a*b.dx+c*b.dz),v=abs(c*b.dx-a*b.dz);
      if(u>b.w+.3||v>b.d+.3)continue;
      const h=b.eaves-y+b.rise*max(0,1-v/b.d);
      const n=2*(j*width+i)+1;
      data[n]=max(data[n],min(255,round(255*h/24)));
      if(b.parts)(b.shadow??=[]).push(n);
    }
  }
  uniforms.street.value.needsUpdate=true;
  // One mutable value is shared by houses, downtown, cars and street
  // batches. Retain moisture after the sun returns. A rewind, scene
  // change or jump starts from that frame's weather.
  const film={value:0};
  let previous;
  uniforms={...uniforms,urbanDamp:film};
  const mat=material(uniforms,common),zones=[];
  const settlements=new T.Group();settlements.name='Coastal settlements';
  scene.add(settlements);
  function commit(name,level,b){
    const g=b.geometry();if(!g)return;
    // The moving bridge spans have a separate provider. Decorative
    // trim follows the existing wall hits without adding new obstacles.
    if(level<3&&name!=='Skala Bridge')townSolids.add(g);
    const mesh=new T.Mesh(g,mat);
    mesh.name=name+' · '+['houses','yards','street detail','house trim'][level];
    // Damage edits the geometry. Keep local placement fixed and let the parent move.
    mesh.matrixAutoUpdate=false;
    mesh.visible=false;settlements.add(mesh);
    zones.push({mesh,level,bounds:g.boundingBox});
  }
  for(const [name,parts] of groups)parts.forEach((b,level)=>commit(name,level,b));
  for(const b of houseTrim.values())commit('Coastal settlements',3,b);
  groups.clear();houseTrim.clear();
  const moving=vehicleDamage(settlements,batch,mat);
  const traffic=createTraffic(settlements,ground,uniforms,roads,lanes,roadCurve,batch,mat,poles,moving,plan.portals);
  const crossing=bridgeTraffic(settlements,batch,mat,chassis,moving);
  const train=harborTrain(settlements,batch,mat,moving);
  const updateSkyline=createSkyline(settlements,uniforms,common,batch,register,townSolids.add,gardenTrees);
  const updateRoads=createCauseways(settlements,ground,uniforms,common,batch,register,townSolids.add);
  const updatePort=createMountainPort(settlements,uniforms,common,ground,batch,register,townSolids.add,mat);
  const updateCars=drivewayTrim(settlements,buildings,batch,mat);
  const updateDamage=connectDamage(buildings,settlements,ground,uniforms,common,batch,mat);
  return (camera,worldTime=0,startTime=0)=>{
    const time=worldTime-startTime;
    const rain=min(1,max(0,(uniforms.storm.value-.18)/.68));
    const dt=worldTime-previous;
    previous=worldTime;
    if(!(dt>=0&&dt<=1)||time===0)film.value=rain;
    else film.value+=(rain-film.value)*(1-Math.exp(-dt*(rain>film.value ? .93 : .075)));
    crossing(camera,time);
    traffic(camera,time);
    train(camera,time);
    moving.update(camera,time);
    updateDamage(camera,time);
    updateCars(camera);
    updateSkyline(camera,time);
    updatePort(camera);
    updateRoads(camera);
    const q=uniforms.quality.value;
    const districtRange=q===0?11600:q===1?15800:20400;
    mat.uniforms.districtRange.value=districtRange;
    const yardRange=q===0?935:q===1?2030:2290;
    const streetRange=q===0?430:q===1?960:1100;
    const trimRange=q===0?230:q===1?420:590;
    const {x,y,z}=camera.position;
    for(const {mesh,level,bounds} of zones){
      const range=level===0?districtRange:level===1?yardRange:level===2?streetRange:trimRange;
      const {min:lo,max:hi}=bounds;
      const dx=max(0,lo.x-x,x-hi.x),dz=max(0,lo.z-z,z-hi.z),dy=max(0,lo.y-y,y-hi.y);
      mesh.visible=dx*dx+dy*dy+dz*dz<range*range;
    }
  };
}
