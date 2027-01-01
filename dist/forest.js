// Compact forest tiles in a ring around the aircraft. Each tree is anchored
// to the same diagonal of the elevation mesh used for ground contact.
import * as T from './three.module.js';
import {gardenTrees} from './settlements.js';
import {connectForestDamage} from './blowdown.js';
import {scatterStones,clearStoneRoots,seaDatum} from './scree.js';
import {crosswindEdge} from './field.js';
import {nearRoute} from './regional-roads.js';
import {atPort} from './port-site.js';
import {onLevee} from './levee.js';
import {inCity} from './skyline-plan.js';
import {biomeWeights,forestCeiling,treelineLift} from './biomes.js';
import {forestSite,sampleForest,surveyedCover,glacierSurvey,valleyShelter} from './forest-survey.js';
import {groveSeason} from './forest-palette.js';
const {sqrt,floor,min,max,sin,cos,abs,round}=Math;
const tau=Math.PI*2,span=144,grovePad=42;
// Keep every surveyed tree and its height. The tiers change where a
// specimen gives way to a grove and how finely its boughs bend nearby.
const crowns=[780,1030,2060,2280,2500],woods=[2710,3450,7210,8040,8860];
const branchesReach=[0,156,274,332,382],shadowReach=[0,245,510,574,669];
const stoneRange=[2000,3200,4200];
const chipSize=2.25,blockSize=5.5,chipReach=.45,blockReach=.68;
const advance=seed=>(Math.imul(seed,1664525)+1013904223)>>>0;
function random(seed){
  return ()=>(seed=advance(seed))/4294967296;
}
const clamp=x=>max(0,min(1,x));
function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}

// Use the actual banks of every waterfall, including the wider splash
// pool. Each transverse row runs from flow.x = 0 to flow.x = 1.
function spillway(geometry){
  const {position,flow}=geometry.attributes,rows=[];
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  let x,z;
  for(let i=0;i<flow.count;i++){
    if(flow.getX(i)===0){
      x=position.getX(i);z=position.getZ(i);
    }else if(flow.getX(i)===1){
      const dx=position.getX(i)-x,dz=position.getZ(i)-z;
      rows.push({x,z,dx,dz,inverse:1/(dx*dx+dz*dz)});
    }
  }
  const bounds=geometry.boundingBox;
  return {bounds,rows};
}
function clearSpillway(tile,waterfall){
  const {bounds,rows}=waterfall,{box,data}=tile;
  if(!data.length||bounds.max.x<box.min.x-6||bounds.min.x>box.max.x+6||
     bounds.max.z<box.min.z-6||bounds.min.z>box.max.z+6)return;
  // Compact after planting so the random sequence and all neighbouring
  // trees stay fixed. Include crown radius, wind sway and row spacing.
  let count=0;
  tree:for(let i=0;i<data.length;i+=10){
    const x=data[i],z=data[i+2],r=.5*data[i+4]+2.5;
    if(x>=bounds.min.x-r&&x<=bounds.max.x+r&&z>=bounds.min.z-r&&z<=bounds.max.z+r){
      for(const row of rows){
        const dx=x-row.x,dz=z-row.z;
        const t=clamp((dx*row.dx+dz*row.dz)*row.inverse);
        if((dx-row.dx*t)**2+(dz-row.dz*t)**2<r*r)continue tree;
      }
    }
    if(i!==count)data.copyWithin(count,i,i+10);
    count+=10;
  }
  tile.data=data.subarray(0,count);
}
function clearCrossing(tile,s){
  if(!tile.data.length||tile.box.distanceToPoint(s.origin)>460)return;
  const {origin,spans,right,forward}=s;
  const bridge=s.kind==='bridge',data=tile.data;
  let count=0;
  for(let i=0;i<data.length;i+=10){
    const x=data[i]-origin.x,z=data[i+2]-origin.z,edge=x*right.x+z*right.z;
    const along=x*forward.x+z*forward.z;
    const r=data[i+4]*.45;
    if(abs(along)<r+(bridge?10:18)&&
       min(abs(edge-spans[0]),abs(edge-spans[1]))<r+(bridge?37:23))continue;
    if(i!==count)data.copyWithin(count,i,i+10);
    count+=10;
  }
  tile.data=data.subarray(0,count);
}

// Draw each specimen from the front, side and overhead using the same
// three-dimensional branch whorls. No DOM, external images or GPU readback.
// R is local light, G a lateral normal, B holds leaf porosity or bark.
// RGB is associated with coverage so mipmaps keep the fine branches.
// Keep the ten planting IDs independent of the silhouette. Each species
// has a typical, young and mature specimen, each with three projections.
const speciesCount=10,growthForms=3,atlasColumns=speciesCount*growthForms;
function specimens(){
  const w=128*atlasColumns,h=640,data=new Uint8Array(w*h*4),depth=new Float32Array(w*h);
  depth.fill(-1000);
  for(let column=0;column<atlasColumns;column++){
    const k=column%speciesCount,form=floor(column/speciesCount);
    const young=form===1,mature=form===2;
    const x0=128*column+64,r=random(374454+8191*column);
    function stamp(x,y,d,rad,light,nx,bark,lo,hi){
      const rr=rad+.45;
      const x1=max(floor(x-rr),x0-63),x2=min(floor(x+rr),x0+62);
      const y1=max(floor(y-rr),lo),y2=min(floor(y+rr),hi);
      for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
        const a=i-x,b=j-y,dist=a*a+b*b;
        if(dist>rr*rr)continue;
        const index=i+j*w;
        if(depth[index]>d)continue;
        const u=index*4,alpha=clamp(rr-sqrt(dist));
        depth[index]=d;
        const m=1-alpha;
        data[u]=data[u]*m+255*alpha*clamp(light-.046*b);
        data[u+1]=data[u+1]*m+255*alpha*clamp(.5+.44*nx+.066*a);
        data[u+2]=data[u+2]*m+255*alpha*bark;
        data[u+3]=data[u+3]*m+255*alpha;
      }
    }
    function dab(x,y,z,rad,light,bark=0){
      const shade=light*(.48+.52*y/255);
      const radX=k>=8?50:max(12,53-y*.172);
      // Keep long, windward shoots in their own atlas view. A stray
      // branch crossing a row edge otherwise hovers above the next tree.
      stamp(x0+x,y,z,rad,shade,x/radX,bark,1,254);
      stamp(x0-z,256+y,x,rad,shade,-z/radX,bark,257,510);
      stamp(x0+x,576+z,y,rad,shade,x/radX,bark,513,638);
    }
    function twig(a,b,rad,light,bark=0){
      const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],n=max(1,round(sqrt(u*u+v*v+w*w)/max(1,rad*.77)));
      for(let j=0;j<=n;j++){
        const t=j/n;
        dab(a[0]+u*t,a[1]+v*t,a[2]+w*t,rad*(1.05-.59*t),light*(.85+.15*t),bark);
      }
    }
    if(k>=8){
      // Ringed stems with two tiers of pinnate fronds. Older outer
      // leaves hang low while the younger spears curl up at the heart.
      const lean=(k===8?1:-1)*(young?3:mature?13:k===8?9:6);
      for(let y=4;y<=200;y++){
        const t=y/200;
        dab(lean*t*(2-t),y,4*sin(t*3),3.6-1.16*t,.68+.21*cos(y*1.4),1);
      }
      // Overlapping leaf bases wrap the crownshaft. Pendant fruit stalks
      // emerge below the live fronds, tucked against the curved stem.
      for(let j=0;j<12;j++){
        const a=j*2.39996,u=cos(a),v=sin(a),y=181+j*1.55;
        const base=[lean+2*u,y,1+2*v];
        twig(base,[lean+4*u,y+5,1+4*v],2.1,.48+.032*j,.74);
        if(j===5||j===8){
          const tip=[lean+8*u,y-7,1+8*v];
          twig(base,tip,1.4,.59,1);
          for(let i=0;i<7;i++)dab(tip[0]+2*cos(i*2.4),tip[1]-i,tip[2]+2*sin(i*2.4),1.9-i*.12,.84-.05*i,1);
        }
      }
      const fronds=young?13:mature?22:19;
      for(let j=0;j<fronds;j++){
        const angle=j*2.39996+k,u=cos(angle),v=sin(angle);
        const age=j/fronds,reach=19+(young?21:29)*sqrt(age)+4*r();
        const rise=37-(young?53:mature?94:71)*age;
        const shade=.93-.47*age+.16*r();
        for(let n=0;n<=32;n++){
          const t=n/32,d=t*reach;
          const x=lean+u*d,z=v*d,y=200+rise*t+94*t*(1-t);
          dab(x,y,z,2.2-1.12*t,shade);
          const length=(6+6*r())*sin(Math.PI*t);
          const light=shade+.1*r();
          // Each pinna folds along the rib, then falls away at the tip.
          // Offset the two ranks so gaps survive the side projection.
          if(n%2===0&&n>0&&n<32)for(const side of [-1,1]){
            const l=length*(1+side*.12),fall=l*(.64+age);
            const fold=[x+(.29*u-.49*side*v)*l,y-.28*fall,z+(.29*v+.49*side*u)*l];
            twig([x,y,z],fold,1.64,light+.07*side);
            twig(fold,[x+(u-side*v)*l*.7,y-fall,z+(v+side*u)*l*.7],1.18,light-.09);
          }
        }
      }
      continue;
    }
    // Wind-shaped firs, blue spruce, an open pine and two broadleaf
    // trees. Each species has its own leader, first live bough and taper.
    const birch=k>5,pine=k===5;
    const sway=k===2?(mature?21:14):(r()-.5)*14,lean=r()*16-8;
    // Older alders and birches fork low into two independent leaders.
    // Angle the fork so both views retain the split crown.
    const split=mature&&birch;
    const axis=(t,fork=0)=>{
      const offset=fork*max(0,t-.29);
      return [t*sway+2.33*sin(t*6+k)+offset*22,5+243*t,t*lean+1.56*sin(t*7)+offset*17];
    };
    const tiers=round([32,25,24,36,31,21,32,37][k]*(young?.8:mature?.86:1));
    const base=[.17,.24,.15,.135,.19,.39,.26,.18][k]+(young?-.035:mature?(pine?.12:.072):0);
    const taper=[.88,.71,1.,1.24,.67,.42][k],hang=[.49,.33,.64,.69,.41,.13][k];
    const wind=r()*tau;
    for(let j=0;j<(birch?207:244);j++){
      const t=j/244,radius=(2.19-j/138)*(young?.81:mature?1.23:1);
      const bark=k===6?.94+.19*cos(j*1.8):.54+.31*r();
      dab(...axis(t,split?1:0),radius,bark,1);
      if(split&&t>.29)dab(...axis(t,-1),radius*.82,bark,1);
    }
    // Buttress ridges merge into the stem just above the card's soil line.
    for(let j=0;j<5;j++){
      const a=k+j*tau/5,foot=axis(.032);
      twig([foot[0]+6*cos(a),foot[1],foot[2]+6*sin(a)],axis(.103),2.48,.57+.12*cos(a),1);
    }
    // Broken lower limbs trace the old crown even after self-pruning.
    for(let j=0;j<base*38;j++){
      const a=axis(.07+(base-.07)*r()),theta=j*2.39996,len=3+12*r();
      twig(a,[a[0]+len*cos(theta),a[1]-len*r(),a[2]+len*sin(theta)],.74,.41,1);
    }
    for(let j=0;j<tiers;j++){
      const f=(j+.8*r())/tiers,t=base+((birch?.862:.986)-base)*f;
      const trunk=axis(t,split?(j%2?1:-1):0),dir=j*2.39996;
      const envelope=birch?.93*sqrt(max(.04,1-(1.95*f-.96)**2)):
        (1-f)**(taper*(young?1.17:mature?.71:1))*(.87+.13*sin(f*Math.PI));
      const size=envelope*(.77+.35*r())*(young?.88:split?.79:1);
      const arms=birch?3:3+floor(r()*5);
      for(let i=0;i<arms;i++){
        const angle=dir+(i+r()*.49)*tau/arms;
        // A sheltered side carries older growth. In the exposed fir the
        // leader and the surviving branch tips lean in the same direction.
        const shelter=k===2?.76+.29*cos(angle):mature?.87+.17*cos(angle-wind):.94+.09*cos(angle-wind);
        const u=cos(angle),v=sin(angle),reach=(32+r()*26)*size*shelter;
        const bend=(r()-.5)*12,dihedral=(r()-.5)*.40+(pine?.12:0);
        function point(step,side,dy){
          const l=reach*step,b=bend*step*step+side;
          const rise=birch?l*(.40+.28*f):l*(.34*step-hang*(1.-.85*f)+dihedral+(young?.14:0));
          return [trunk[0]+l*u-b*v,min(249,trunk[1]+rise+dy),trunk[2]+l*v+b*u];
        }
        const elbow=point(.55,0,0);
        twig(trunk,elbow,1.22,.34,1);
        twig(elbow,point(1,0,0),.66,.45,1);
        if(birch){
          // Split the leader into overlapping sprays with independent
          // lighting across each cluster of leaves.
          for(let m=0;m<(young?3:4);m++){
            const b=point(.45+.52*r(),(r()-.5)*21,5+r()*15);
            twig(elbow,b,.81,.42,1);
            const l=.42+.32*r(),spread=5+6*r();
            for(let s=0;s<12;s++){
              const a=s*2.39996,d=r()*spread,dy=(r()-.44)*19;
              const leaf=[b[0]+cos(a)*d,min(248,b[1]+dy),b[2]+sin(a)*d];
              const radius=1.24+1.16*r(),light=l+dy*.016+.1*r();
              if(s%3===0){
                twig(b,leaf,.76,l*.84,.64);
                // Slender hanging shoots on birches, upright terminal
                // pairs on the broader, rounder alder.
                const lift=k===6?-(mature?10:5)-6*(1-f):3.5;
                const tip=[leaf[0]+3*u,min(249,leaf[1]+lift),leaf[2]+3*v];
                twig(leaf,tip,1.12,light-.08);
                dab(...tip,1.36,light+(k===6?-.12:.16));
              }
              dab(...leaf,radius,light);
            }
          }
        }else{
          if(f<.27&&r()<.17)continue;
          const needles=3+floor(reach*.27),ray=.39+.32*r();
          const droop=hang*(.74+.70*r())*(1.-.79*f)*(young?.72:mature?1.26:1);
          for(let m=0;m<needles;m++){
            const s=(m+.5)/needles,side=(m%2?1:-1)*(1-s*.47)*(4+9*r())*min(1,3.6*size);
            const drop=1.8*f-droop*(7+17*r())*(1-s*.32);
            const light=ray*(.78+.41*r())+.23*s;
            const a=point(s,0,0),b=point(min(1.07,s+.21),side,drop);
            twig(a,b,1.61+.76*r(),light);
            twig(b,point(min(1.11,s+.31),side*.85,drop+6*r()+1),.93,light+.18);
            // A second rank branches off the outer sprays. Pine candles
            // turn up, spruce forms hanging curtains and fir spreads flat.
            if(m%3===1&&reach>12){
              const lift=pine?7:k===2||k===3?-6*(1-f):1;
              twig(b,point(s+.13,side*1.29,drop+lift),1.21,light+.08);
              twig(b,point(s+.23,side*.63,drop+lift*.64),1.03,light+.17);
            }
            if(m%3===0)twig(a,point(s+.12,.51*side,3+5*r()),1.3,light+.11);
          }
        }
      }
    }
  }
  // The original depth of each bough is still available here. Capture
  // relief and the contrast between dense foliage and translucent tips
  // before building the mip chain. Sample only inside this specimen's
  // cell so a palm cannot shade its neighbour across an atlas seam.
  for(let y=1;y<h-1;y++){
    const row=y<256?y:y<512?y-256:y-512;
    const ceiling=y<512?255:127;
    for(let x=1;x<w-1;x++){
      const i=y*w+x,u=4*i,a=data[u+3];
      if(!a)continue;
      const col=x&127,z=depth[i];
      // A closer branch shadows a recess. A large step back admits light
      // between sprays. Broader offsets keep that light over several mips.
      const l=col<3?0:clamp(.54+(depth[i-3]-z)*.052);
      const r=col>124?0:clamp(.54+(depth[i+3]-z)*.052);
      const t=row>ceiling-5?0:clamp(.54+(depth[i+5*w]-z)*.052);
      const b=row<5?0:clamp(.54+(depth[i-5*w]-z)*.052);
      const openings=clamp(1.-.41*(l+r+t+b));
      const shade=clamp(.56*t+.22*(l+r));
      // A second, broader shadow under overhanging limbs gives each
      // whorl a lit upper rim and a pocket of shade even at low mips.
      const overhang=row>ceiling-12?0:clamp(.18+(depth[i+12*w]-z)*.058);
      // Light entering from the sides separates the outer tufts from
      // the deep interior. Long samples retain whole branch masses as
      // the needle detail averages away, including in the grove strips.
      const west=col<11?0:clamp(.34+(depth[i-11]-z)*.038);
      const east=col>116?0:clamp(.34+(depth[i+11]-z)*.038);
      const sky=1.-.5*(west+east);
      const relief=1.21-.38*shade+.13*(b-t)-.17*overhang+.32*(sky-.64);
      data[u]=min(a,data[u]*relief);
      data[u+1]=min(a,max(0,.82*data[u+1]+(.09+.28*(l-r)+.13*(west-east))*a));
      // The lower part of the blue channel is available on leaves.
      // Branches and the trunk stay at the upper end of the range.
      data[u+2]+=(a-data[u+2])*(.34*openings+.10*sky);
    }
  }
  const atlas=new T.DataTexture(data,w,h);
  atlas.magFilter=T.LinearFilter;atlas.minFilter=T.LinearMipmapLinearFilter;
  atlas.generateMipmaps=atlas.needsUpdate=true;
  return atlas;
}

// At a few pixels per crown, preserve the serrated silhouette with clumps
// of the same firs. Build this small atlas once from the full-size sprites.
function groves(source){
  // Each strip has a fixed pitch. 0–7 and 20–21 are full width,
  // 8–19 half width for narrow ledges. Palm stands start at 16.
  const w=2048,h=64,rgba=new Uint8Array(w*h*4),r=random(680427);
  const {data:fir,width:stride}=source.image,leaders=[];
  for(let strip=0;strip<22;strip++)for(let j=0;j<(strip<8||strip>=20?17:8);j++){
    const palms=strip>=16;
    const count=strip<8||strip>=20?8:4,size=count*16;
    const start=strip<8?strip*128:strip<20?1024+(strip-8)*64:1792+(strip-20)*128;
    // Give each skyline uneven gaps. Shorter trees cluster around a
    // randomly chosen leader, leaving some openings all the way to ground.
    let center;
    if(j<count){
      if(!j)leaders.length=0;
      do center=9+r()*(size-18);while(leaders.some(x=>abs(center-x)<7));
      leaders.push(center);
    }else center=leaders[floor(count*r())]+(r()-.5)*31;
    // A woodland edge with scattered alder and a dense floodplain stand.
    // Retain the wind-cut outline on the narrow alpine shelves.
    const leaves=strip===6?.43:strip===7?.83:0;
    const species=palms?(j<count?8:6)+floor(2*r()):leaves&&r()<leaves?6+floor(2*r()):floor(6*r());
    const broadleaf=species===6||species===7;
    const top=floor((j<count?58:44)*(.63+.43*r())*(broadleaf?.76:1));
    const width=floor(top*((broadleaf&&!palms?.68:.41)+.24*r())),left=floor(center-width/2);
    const tone=.71+r()*.44;
    // Share the near silhouettes at long range. Average the footprint
    // at bake time so a single thin twig cannot become a solid blob.
    const column=species+speciesCount*((j+strip)%growthForms);
    const stepX=128/width,stepY=256/top;
    const dx=4*floor(stepX*.5),dy=4*stride*floor(stepY*.5);
    for(let y=0;y<top;y++)for(let x=0;x<width;x++){
      if(x+left<2||x+left>=size-2)continue;
      const p=4*(start+left+x+w*y);
      const s=4*(128*column+floor(stepX*(x+.25))+stride*floor(stepY*(y+.25)));
      const alpha=(fir[s+3]+fir[s+dx+3]+fir[s+dy+3]+fir[s+dx+dy+3])*.25;
      const f=1-alpha/255;
      rgba[p+3]=f*rgba[p+3]+alpha;
      for(let k=0;k<3;k++){
        const v=s+k;
        const mean=(fir[v]+fir[v+dx]+fir[v+dy]+fir[v+dx+dy])*.25;
        rgba[p+k]=min(rgba[p+3],f*rgba[p+k]+(k?mean:tone*mean));
      }
    }
  }
  const atlas=new T.DataTexture(rgba,w,h);
  atlas.magFilter=T.LinearFilter;atlas.minFilter=T.LinearMipmapLinearFilter;
  atlas.generateMipmaps=atlas.needsUpdate=true;
  return atlas;
}

// Each world cell has a 50% chance of supplying a candidate. Two ten-bit
// offsets span the cell, with the high bits setting priority. Only the three
// cells across the closest corner can put a rival within half a cell.
// Recomputing those priorities also works across unloaded tile edges.
function treeSeed(i,j){
  let n=Math.imul(i,0x1f123bb5)+Math.imul(j,0x5f356495)|0;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}
function crowded(seed,other,dx,dz){
  if(seed<other)return false;
  const x=(other&1023)-(seed&1023)+dx*1024,z=(other>>10&1023)-(seed>>10&1023)+dz*1024;
  return x*x+z*z<512*512;
}
// The far cards can be over 70 m across. Test their whole footprint,
// including the outside crowns on a bend, against the existing atlases.
// Street RG stores pavement intensity and roof height. Runoff R is water.
function blocked(map,x,z,r,channels){
  const {width,height,data}=map;
  const left=max(0,floor(x-r)),right=min(width-1,floor(x+r));
  const end=min(height-1,floor(z+r));
  for(let j=max(0,floor(z-r));j<=end;j++){
    let k=(j*width+left)*channels;
    for(let i=left;i<=right;i++,k+=channels){
      if(channels===2?data[k]>121||data[k+1]:data[k]>75)return true;
    }
  }
  return false;
}
function wetness(data,x,z){
  const tx=(x-10200)/25,tz=(z+18400)/25;
  const u=tx-floor(tx),v=tz-floor(tz),a=4*(floor(tx)+floor(tz)*1024);
  return ((data[a]*(1-u)+data[a+4]*u)*(1-v)+
    (data[a+4096]*(1-u)+data[a+4100]*u)*v)/255;
}
const airfieldEdge=(x,z)=>min(max(abs(x-2000)-560,abs(z)-1940),crosswindEdge(x,z));
function plantTile(u,i,j,gardens,ground,distant=false,stonesOnly=false){
  const field=u.relief.value.image.data,earth=u.earth.value.image.data;
  const streets=u.street.value.image,river=u.runoff?.value?.image;
  const side=distant?span*3:span,count=distant?23:32;
  const x0=i*side,z0=j*side,pitch=side/count;
  const left=floor(x0/25)+1608,top=floor(z0/25)+2448;
  const right=Math.ceil((x0+side)/25)+1608,bottom=Math.ceil((z0+side)/25)+2448;
  // The ocean margin is wider than the largest grove tile. Even a
  // partial tile at the survey edge is entirely open water.
  if(left<0||top<0||right>=4096||bottom>=4096)return {box:new T.Box3(),data:new Float32Array(),rocks:new Float32Array()};
  let seed;
  const rand=()=>(seed=advance(seed))/4294967296;
  const noise=(x,z,period,channel=0)=>{
    const a=x*512/period-.5,b=z*512/period-.5;
    const ix=floor(a),iz=floor(b),f=a-ix,g=b-iz;
    const xx=ix&511,xp=(ix+1)&511,zz=(iz&511)*512,zp=((iz+1)&511)*512;
    return ((earth[(xx+zz)*4+channel]*(1-f)+earth[(xp+zz)*4+channel]*f)*(1-g)
      +(earth[(xx+zp)*4+channel]*(1-f)+earth[(xp+zp)*4+channel]*f)*g)/255;
  };
  const height=(x,z)=>{
    const k=(x+z*4096)*4;
    return (field[k]<<4)+(field[k+1]>>4)-224;
  };
  // Biome transitions are kilometres wide. Sample once per tile, then
  // dither the species boundary per root with an independent seed.
  // A distant cluster beside a street can reach into the opposite
  // corner of a 432 m tile. Test the half diagonal, not half the side.
  const cityEdge=inCity(x0+side*.5,z0+side*.5,side*Math.SQRT1_2+grovePad);
  const regionWeights=biomeWeights(x0+side*.5,z0+side*.5);
  const {tropical,desert,frozen,forest,alpine}=regionWeights;
  const lift=treelineLift(regionWeights),ceiling=1100+lift;
  // Reject open sea and high peaks before scattering. The base surface
  // is triangular, so its extrema must occur at the survey vertices.
  if(!gardens){
    let lo=Infinity,hi=-Infinity;
    survey:for(let z=top;z<=bottom;z++)for(let x=left;x<=right;x++){
      const h=height(x,z);
      lo=min(lo,h);hi=max(hi,h);
      if(hi>=6&&lo<=ceiling)break survey;
    }
    if(hi<6||lo>ceiling)return {box:new T.Box3(),data:new Float32Array(),rocks:new Float32Array()};
  }
  const instances=[],rocks=[];
  const site=forestSite(x0+side*.5,z0+side*.5,side*.5);
  const survey=site>=0?{stock:0,height:0,leaf:0,weight:0}:null;
  const stocking=(1+.15*forest)*(1-.97*desert)*(1-.65*frozen)*(1-.30*alpine);
  const scatter=random(Math.imul(i,38279)^Math.imul(j,17491));
  let low=Infinity,high=-Infinity;
  // A fall from a cliff leaves a slab and a fan of smaller pieces.
  // Choose one cleavage direction for the group. Re-seat each fragment
  // on the fine ground mesh, including those across the next survey cell.
  function rockfall(x,z,k,rise,edge){
    const patch=smooth(.32,.66,.52*noise(x,z,623,1)+.48*noise(x,z,163));
    const rate=(.018+.51*patch*patch)*(1-.84*smooth(5,19,rise))*(1-.88*smooth(.59,.99,edge));
    if(scatter()>rate)return;
    const stream=(river.data[k+1]-34)*.025;
    const angle=stream+(scatter()-.5)*1.54-(scatter()<.66?tau*.25:0);
    const radius=1.12+(4.1+7.88*patch)*scatter()**1.54;
    const num=2+floor(4*scatter()+radius*.28),start=scatter()*tau;
    for(let l=0;l<num;l++){
      const size=l?radius*(.138+scatter()**1.54*.55):radius;
      const bearing=start+l*2.39996+.63*scatter();
      const reach=l?(radius+.5*size)*(.68+.8*scatter()):0;
      const xx=x+cos(bearing)*reach,zz=z+sin(bearing)*reach;
      const idx=4*(round((xx-10200)/25)+1024*round((zz+18400)/25));
      const level=river.data[idx+3]-32;
      if(level<4||river.data[idx+2]>67)continue;
      const base=ground(xx,zz);
      if(base-level< -1.8||base-level>23)continue;
      const dx=(ground(xx+size,zz)-ground(xx-size,zz))*.5/size;
      const dz=(ground(xx,zz+size)-ground(xx,zz-size))*.5/size;
      if(dx*dx+dz*dz>2.95)continue;
      const tilt=angle+(l?(scatter()-.5)*1.23:0);
      const depth=size*(.39+.63*scatter()),height=size*(.21+.69*scatter());
      rocks.push(xx,base,zz,size,height,depth,tilt,level,dx,dz);
      low=min(low,base-size);high=max(high,base+height+size);
    }
  }
  for(let a=i*count;a<(i+1)*count;a++)for(let b=j*count;b<(j+1)*count;b++){
    const rank=treeSeed(a,b);
    if(rank>=0x80000000)continue;
    const ox=rank&1023,oz=rank>>10&1023;
    const x=(a+(ox+.5)/1024)*pitch,z=(b+(oz+.5)/1024)*pitch;
    const ix=x/25+1608,iz=z/25+2448;
    const gx=floor(ix),gz=floor(iz),tx=ix-gx,tz=iz-gz;
    const second=tx+tz>1;
    const start=height(gx+(second?1:0),gz+(second?1:0));
    const a1=height(gx+1,gz),b1=height(gx,gz+1);
    const sx=(second?start-b1:a1-start)/25,sz=(second?start-a1:b1-start)/25;
    const y=start+25*(second?(tx-1)*sx+(tz-1)*sz:tx*sx+tz*sz);
    const grade=sx*sx+sz*sz;
    if(y<6||y>ceiling||grade>5.4||(x+10100)**2+(z+11650)**2<14400)continue;
    const dx=ox<512?-1:1,dz=oz<512?-1:1;
    if(crowded(rank,treeSeed(a+dx,b),dx,0)||crowded(rank,treeSeed(a,b+dz),0,dz)||
       crowded(rank,treeSeed(a+dx,b+dz),dx,dz))continue;
    seed=rank;
    const mx=(x+4100)/5,mz=(z+11800)/5;
    const town=mx>=0&&mx<streets.width&&mz>=0&&mz<streets.height;
    if(town){
      const n=(floor(mx)+floor(mz)*streets.width)*2;
      if(streets.data[n]>23||streets.data[n+1])continue;
    }
    let gorge=false,bank=0,datum=0;
    if(river){
      const rx=floor((x-10187.5)/25),rz=floor((z+18412.5)/25);
      if(rx>=0&&rz>=0&&rx<river.width&&rz<river.height){
        const k=(rx+rz*river.width)*4;
        gorge=river.data[k+3]>0;
        if(gorge){
          const level=river.data[k+3]-32,rise=y-level;
          // Compare the interpolated wet perimeter as well as the height.
          // A single nearest sample would allow trees just inside a bend.
          const edge=wetness(river.data,x,z);
          if(!distant&&grade<2.2&&level>4&&rise> -2&&rise<19&&river.data[k+2]<65)
            rockfall(x,z,k,rise,edge);
          if(edge>.012||rise<5.3||river.data[k]>12)continue;
          bank=1-smooth(8,37,rise);
          datum=level;
        }else if(river.data[k]>4)continue;
      }
    }
    if(stonesOnly)continue;
    const fieldEdge=airfieldEdge(x,z);
    const fieldFade=smooth(0,210,fieldEdge);
    if(!fieldFade)continue;
    // Each root resets its own seed. Draw the density roll once, after
    // the independent river scatter. Every remaining multiplier is at
    // most one, including the survey blend. Leave slack for rounding.
    const chance=rand(),shore=smooth(5,29,y);
    if(chance>shore*fieldFade*stocking+1e-9)continue;
    const nx=x+410*(noise(x,z,24318)-.5),nz=z+410*(noise(x,z,24318,1)-.5);
    const region=noise(nx,nz,3540),line=1-smooth(620,1140,y+region*335-lift);
    const regionCover=smooth(.061,.385,region);
    if(chance>shore*line*fieldFade*regionCover*stocking+1e-9)continue;
    const stand=noise(x,z,311),grove=noise(x,z,109);
    const up=1/sqrt(1+grade);
    // On the face of the gorge only sheltered clefts support groves.
    // Cluster them along the grain of the hillside, with bare rock in
    // between. The same field drives the distant stand silhouettes.
    const cleft=gorge?smooth(.39,1.45,grade)*(.71*(stand-.45)+.27*(grove-.44)):0;
    const outcrop=smooth(.373,.712,up+.53*(grove-.47)+cleft);
    const cover=outcrop*shore*line*fieldFade*regionCover;
    if(survey&&chance>cover*stocking+1e-9)continue;
    // Only gorge thickets need the second channel before acceptance.
    const riverPatch=gorge?noise(nx,nz,3540,1):0;
    const thicket=gorge?smooth(.16,.61,.46*stand+.29*grove+.25*riverPatch):smooth(.20,.54,.45*stand+.55*grove);
    // Taper the crowns around openings. The same stand, grove and
    // elevation-shifted grain set the evergreen tint on the terrain.
    if(survey){
      sampleForest(x,z,survey,site,stand,grove);
      if(site===glacierSurvey&&survey.weight)valleyShelter(survey,y,grade);
    }
    const weight=survey?survey.weight:0;
    const density=cover*(weight?surveyedCover(thicket,survey):thicket)*stocking;
    if(chance>=density)continue;
    if(nearRoute(x,z,distant?grovePad:6)||atPort(x,z,distant?grovePad:7)||onLevee(x,z,distant?grovePad:8)||cityEdge&&inCity(x,z,distant?grovePad:12))continue;
    const patch=gorge?riverPatch:noise(nx,nz,3540,1);
    const grain=noise(x+.32*y+62*(region-.5),z-.43*y+62*(patch-.5),367);
    // Use the crest-to-hollow variation on both sides of the impostor
    // transition. Avoid uniform mid-green canopies on broad plateaux.
    const baseTone=clamp(.5+1.24*(.43*stand+.34*grove+.23*grain-.5));
    const tone=weight?clamp(baseTone+weight*(.15*survey.leaf+.16*(.46-survey.height/31))):baseTone;
    // Wind-cut shoulders carry shorter, narrow firs. In sheltered bowls
    // the same moisture field favours taller stands and mixed broadleaf
    // crowns. Neighbours share an age bias without sharing a height.
    const exposed=clamp(.81*(1-line)+.69*smooth(.17,1.72,grade)+.52*(.53-stand));
    const moisture=.51*grain+.29*patch+.20*grove;
    const age=.855+.28*moisture-.09*exposed;
    const growth=(.72+.28*smooth(.08,.82,density))*(.78+.22*line)*age;
    const sheltered=(1-smooth(168,498,y))*(1.-exposed);
    const localLeaf=sheltered*smooth(.36,.72,moisture);
    const leaf=weight?survey.leaf:0;
    const mixedLeaf=localLeaf+.83*weight*(leaf*sheltered-localLeaf);
    const estuary=gorge?0:(1-smooth(21,112,y))*sheltered;
    const deciduous=mixedLeaf+.46*estuary*(1-mixedLeaf);
    // Negative pigments encode the sheltered larch and willow stands.
    // The matching macro field continues on the painted mountain slopes.
    const flush=gorge?smooth(.45,.70,.5*patch+.32*stand+.18*grove+.043*bank)*(1-smooth(305,583,y)):
      groveSeason(y,up,regionWeights,patch,stand,grove,leaf,weight);
    const season=flush>.08?flush:0;
    // The ordinary pigment range is [-1,1]. Keep positive values above
    // one reserved for talus shadow heights, and reuse the lower bands
    // for both close and distant regional foliage.
    const pick=treeSeed(b,a)/4294967296;
    const jungle=pick<tropical,arid=pick<desert;
    const frost=pick<max(frozen,alpine*smooth(280,800,y));
    const palette=jungle?2:arid?4:frost?6:0;
    const alder=frost?0:clamp(deciduous*((gorge?.14+.19*season:.31+.24*estuary+.16*season)+.40*weight));
    // The height survey describes a stand, not a single tree. Keep
    // variation between neighbours and give the far group its dominant
    // crown rather than the average (which includes young understory).
    const maturity=weight?max(4,survey.height):0;
    if(distant){
      const size=rand(),local=18+9*size;
      const crown=local+.72*weight*(maturity*(.96+.27*size)-local);
      const h=min(27,crown*(.69+.31*line)*(.57+.43*outcrop)*growth*(arid?.19:1+.11*forest));
      // A long row on an escarpment cuts through multiple ledges. Limit
      // the elevation change across each group to two crown heights.
      const spread=rand(),aspect=min(2.16+.84*spread,(1.68+.32*spread)/sqrt(max(.01,grade)));
      const w=h*aspect,r=w*.5+.4;
      if(fieldEdge<r||town&&blocked(streets,mx,mz,r/5,2))continue;
      if(gorge&&blocked(river,(x-10187.5)/25,(z+18412.5)/25,r/25,4))continue;
      const narrow=aspect<1.89;
      let strip;
      if(jungle)strip=narrow?16+floor(4*rand()):20+floor(2*rand());
      else if(narrow)strip=8+floor(8*rand());
      else if(arid)strip=6+floor(2*rand());
      else{
        // Each strip spans several crowns. Choose the mix of broadleaf
        // and fir silhouettes, including the edge of the willow belt.
        const fraction=alder+(1-alder)*bank*.86;
        const dense=smooth(.11,.76,fraction);
        const mixed=min(1,fraction/(.43+.40*dense));
        const pick=rand();
        strip=pick>=mixed?floor(6*(pick-mixed)/(1-mixed)):pick<mixed*dense?7:6;
      }
      instances.push(x,y,z,h,w,strip,rand(),palette?-palette-tone:season?-season:tone,sx,sz);
      low=min(low,y-15);high=max(high,y+h+15);
      continue;
    }
    const scrub=!palette&&bank>.15&&rand()<bank*.86;
    const palm=jungle&&rand()<.37+.39*(1-smooth(35,180,y));
    const birch=arid||(jungle?!palm:!frost&&(scrub||rand()<alder));
    const roll=rand();
    let species;
    if(palm)species=8+floor(roll*2);
    else if(birch)species=6+floor(roll*2);
    else if(roll<.5)species=floor(roll*12);
    else if(exposed>.22+.38*(roll-.5))species=grain>.47?2:3;
    else if(moisture<.43)species=stand>.53?1:5;
    else species=grove>.49?0:4;
    const size=rand(),local=6+size*18.5;
    const crown=local+.72*weight*(maturity*(.49+.77*size)-local);
    const h=arid?1.2+size*3.5:scrub?1.95+5.35*size:min(31,crown*(.67+.34*line)*(.69+.56*stand)*(birch?.67:1)*(.67+.33*outcrop)*growth*(1+.16*forest));
    const breadth=species===2||species===3?.37:species===5?.50:.42;
    const w=h*(scrub||arid?1.05+.56*rand():birch?.71+.29*rand():palm?.59+.23*rand():breadth+.26*rand()),r=w*.5+.4;
    if(fieldEdge<r||town&&blocked(streets,mx,mz,r/5,2)||weight&&r>6&&nearRoute(x,z,r))continue;
    const tint=rand();
    // Keep the same stand pigment at both distances. Different crowns
    // modulate it in the shader, after the near and far fields agree.
    const pigment=palette?-palette-tone:season?-season:clamp(tone+.23*(rand()-.5));
    const base=grade>.39?ground(x,z):y;
    instances.push(x,base,z,h,w,species,tint,pigment,sx,sz);
    // Low, irregular clumps of willow follow the dry contour of the
    // shingle, rather than placing a row of identical isolated shrubs.
    if(scrub&&tint>.31){
      const xx=x+cos(tint*tau)*w*.58,zz=z+sin(tint*tau)*w*.58;
      const yy=ground(xx,zz);
      if(yy-datum>5.8&&abs(yy-y)<2.9&&wetness(river.data,xx,zz)<=.012){
        instances.push(xx,yy,zz,h*.65,w*.87,13-species,1-tint,season?-season*.73:tone,sx,sz);
        low=min(low,yy);high=max(high,yy+h*.65);
      }
    }
    low=min(low,base);high=max(high,base+h);
  }
  if(gardens)for(const [x,y,z,h,w,seed] of gardens){
    if(airfieldEdge(x,z)<w*.5+.4)continue;
    // Garden roots are fixed by the parcel planner. Use neighbourhood
    // colour so warm avenues transition into the neighbouring woodland.
    const local=noise(x,z,311),grove=noise(x,z,109);
    const warm=groveSeason(y,1,regionWeights,noise(x,z,3540,1),local,grove,.79,.48)*(.61+.5*seed);
    const tone=.23+.30*local+.36*seed;
    instances.push(x,y,z,h,w,6+floor(seed*2),seed,warm>.14?-min(1,warm):tone,0,0);
    low=min(low,y);high=max(high,y+h);
  }
  const pad=distant?grovePad:rocks.length?33:13;
  const box=new T.Box3(new T.Vector3(x0-pad,low-2,z0-pad),new T.Vector3(x0+side+pad,high+2,z0+side+pad));
  return {box,data:new Float32Array(instances),rocks:new Float32Array(rocks)};
}

// Only a narrow strip of the runoff survey can contain river stones.
// Index it once and reuse the exact same placement as near-bank shadows.
// Extending this strip does not extend the forest or its planting work.
function stoneBanks(river){
  const bank=new Set();
  if(!river)return bank;
  const {data,width}=river;
  for(let k=0;k<data.length;k+=4){
    if(data[k+3]<=36||data[k+2]>=65)continue;
    const x=10200+(k/4%width)*25,z=-18400+floor(k/(4*width))*25;
    for(let i=floor((x-12.5)/span);i<=floor((x+12.5)/span);i++){
      for(let j=floor((z-12.5)/span);j<=floor((z+12.5)/span);j++){
        bank.add(i*65536+j);
      }
    }
  }
  return bank;
}
function stoneBands(rocks){
  if(!rocks.length)return null;
  const box=new T.Box3(),blocks=[],slabs=[];
  const low=box.min,high=box.max;
  for(let i=0;i<rocks.length;i+=10){
    const x=rocks[i],y=rocks[i+1],z=rocks[i+2],r=rocks[i+3];
    low.x=min(low.x,x-2*r);low.y=min(low.y,y-5*r);low.z=min(low.z,z-2*r);
    high.x=max(high.x,x+2*r);high.y=max(high.y,y+3*r);high.z=max(high.z,z+2*r);
    if(r>=chipSize)for(let j=i;j<i+10;j++)blocks.push(rocks[j]);
    if(r>=blockSize)for(let j=i;j<i+10;j++)slabs.push(rocks[j]);
  }
  return {box,near:{box,rocks},mid:{box,rocks:new Float32Array(blocks)},far:{box,rocks:new Float32Array(slabs)}};
}

// The first card always faces the observer, turning into a plan view of
// the same crown for steep overflights. Two crossed, world-locked cards
// retain branch depth in the foreground and on low passes between trees.
const vertex=`
attribute vec4 root,form;
attribute vec2 grade;
uniform float rangeM;
uniform float crownRange;
uniform float halfSize;
varying vec2 firUV,topUV;
varying vec3 shade,light,shape;
varying float sunlightLevel;
#ifdef CANOPY
varying float topCenter;
#endif
#ifndef SHADOW
varying vec3 mist;
#endif
void main(){
  vec3 center=root.xyz;
  float h=root.w,w=form.x,seed=form.z;
#ifndef GROVES
  // The same immutable seed selects the form for the profile, overhead
  // view, both crossed cards and the shadow, independent of detail tier.
  float specimen=form.y+${speciesCount}.0*floor(fract(seed*29.)*${growthForms}.0);
#endif
  vec3 delta=cameraPosition-center;
  float d=length(delta);
  float fade=1.-smoothstep(.65*rangeM,rangeM,d);
  vec3 eye=delta/max(d,.001);
#ifndef SHADOW
  mist=vec3(0.);
#endif
#ifdef GROVES
  // Interleave stands and individual crowns over a broad, irregular band.
  // Preserve the skyline while the base recedes into the painted canopy.
  fade=1.-smoothstep(rangeM*(.49+.18*seed),rangeM*(.85+.15*seed),d);
  fade*=smoothstep(crownRange*(.40+.16*seed),crownRange*(.72+.12*seed),d);
  fade*=1.-smoothstep(.49,.91,eye.y);
#elif defined(CANOPY)
  topCenter=(specimen+.5)/${atlasColumns}.0;
  fade=1.-smoothstep(rangeM*(.50+.18*seed),rangeM*(.84+.16*seed),d);
#elif defined(CROSS)
  fade*=1.-smoothstep(.76,.995,eye.y);
#endif
  // The tile intersects the visible range, but this particular instance
  // can already be entirely faded. All its vertices use the same root.
  if(fade<=.012){
    firUV=topUV=vec2(0.);shade=light=shape=vec3(0.);sunlightLevel=0.;
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
#ifdef SHADOW
  // Rock contact follows the local riverbed. Share the projected shadow
  // pass with the forest. A stone carries its bank datum in place of tint.
  if(form.w>1.){
    float a=form.z;
    vec2 local=vec2(position.x*2.,position.y*2.-1.);
    vec2 offset=mat2(cos(a),sin(a),-sin(a),cos(a))*(local*vec2(root.w,form.y))*1.87;
    offset-=sun.xz*form.x*.42;
    vec3 p=center+vec3(offset.x,.145+dot(grade,offset),offset.y);
    if(d<225.)p.y=mix(p.y,fineElevation(p.xz)+.165,.8*(1.-smoothstep(149.,225.,d)));
    firUV=local;topUV=local;
    shape=vec3(0.,fade,0.);sunlightLevel=-1.;
    shade=vec3(p.xz,p.y-(form.w>=${seaDatum}.0 ? 0. : form.w));light=vec3(0.);
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(p-cameraPosition),1.);
    return;
  }
#endif
  vec2 right=normalize(vec2(eye.z,-eye.x)+vec2(.000001,0.));
  vec2 away=vec2(right.y,-right.x);
  vec3 n=normalize(vec3(-grade.x,1.,-grade.y));
  float sunSlope=dot(sun,n);
  float exposure=smoothstep(-.08,.27,sunSlope);
  if(fidelityTier>1.5&&exposure>0.){
    float blocked=field(center.xz+sun.xz*196.,1.4)-center.y-sun.y*196.;
    float farHill=field(center.xz+sun.xz*813.,3.)-center.y-sun.y*813.;
    exposure*=1.-smoothstep(-25.,20.,max(blocked,farHill*.26));
    if(fidelityTier>2.5&&exposure>.01)exposure*=cloudShadow(center);
  }
  sunlightLevel=exposure*(1.-.73*storm);
  vec3 p=center;
  // Distance affects branch coverage, never the tree's dimensions.
  // Keep the individual and the whole stand at their surveyed height
  // while they overlap. The leading edge no longer grows out of the hill.
  float upView=smoothstep(.47,.95,eye.y);
  float slot=step(.5,fract(seed*17.));
  vec2 sway=vec2(0.);
#ifndef GROVES
  // Bend from the root. The front travels with the low cloud deck, so
  // adjacent trees react together but their tips recover at different
  // speeds. Use the same offset on the projected silhouette.
  if(fidelityTier>.5&&d<1030.){
    float height=position.y;
    #ifdef CANOPY
      height=mix(position.y,.81,upView);
    #endif
    float gust=sin(dot(center.xz,vec2(.042,.072))+clock*.876);
    float bend=.55*gust-.36;
    if(fidelityTier>1.5){
      float twig=sin(clock*(1.38+seed*.67)+seed*13.+gust);
      bend+=twig*(.31+.14*step(5.5,form.y));
    }
    float amplitude=min(1.17,h*.063)*(.135+.49*storm)*(1.-smoothstep(480.,1030.,d));
    sway=vec2(.96,.28)*(height*height*amplitude*bend);
  }
#endif
#ifdef SHADOW
  float reach=min(34.,h/max(.22,sun.y-dot(sun.xz,grade)));
  vec2 lateral=normalize(vec2(sun.z,-sun.x)+vec2(.001,0.));
  // A passing cloud dims the shadow without moving it across the slope.
  // Only contract its footprint when the sun dips behind this ridge.
  float sunProjection=smoothstep(-.08,.27,sunSlope);
  float along=mix((position.y-.47)*w,(position.y-.121)*reach,sunProjection);
  p.xz+=lateral*position.x*w-sun.xz*along+sway;
  p.y=(d<240.?fineElevation(p.xz):field(p.xz,0.))+.14;
  upView=0.;
#else
  #ifdef GROVES
    p.xz+=right*position.x*w;
    // Match the terrain ring mip. A radial estimate undershoots ridges
    // at the diagonal edges of the square clipmap.
    float radius=max(abs(delta.x),abs(delta.z));
    float lod=clamp(log2(max(1.,radius/(halfSize*25.)))-.87,0.,2.7);
    float y=field(p.xz,lod);
    float anchor=center.y+dot(grade,p.xz-center.xz);
    p.y=min(y,anchor+7.)+h*(position.y-.184);
    upView=0.;
  #elif defined(CROSS)
    float phase=6.283185*seed+position.z*1.570796;
    right=vec2(cos(phase),sin(phase));
    p.xz+=right*position.x*w;
    p.y+=h*(position.y-.061);
    if(fidelityTier>1.5){
      // The centre column follows the trunk. Facing arcs cup each side
      // of the crown in opposite directions, anchored at the base.
      float arch=4.*position.y*(1.-position.y);
      float edge=abs(position.x)*2.;
      float fan=(.24+.09*seed)*w*edge*arch;
      p.xz+=vec2(-right.y,right.x)*fan*(1.-2.*position.z);
      p.y-=arch*edge*h*(.026+.041*seed);
      if(fidelityTier>2.5){
        float ripple=sin(seed*63.+clock*3.64+position.y*9.+position.z*1.8);
        p.xz+=right*position.x*arch*min(.36,w*.05)*(.33+.67*storm)*ripple;
      }
    }
    slot=position.z;
    upView=0.;
  #else
    vec2 crown=position.xy-vec2(0.,.5);
    float crownHeight=.65+.075*seed+.071*step(7.5,form.y);
    p.y+=h*mix(.439+crown.y,crownHeight,upView);
    p.xz+=right*crown.x*w+away*crown.y*w*upView;
  #endif
  p.xz+=sway;
#endif
  // Vary the projected specimen without a second atlas or texture fetch.
  // Mirror the lateral normal with the branches so the sun stays fixed.
  float flip=1.-2.*step(.5,fract(seed*5.));
  vec2 uv=vec2(flip*position.x+.5,position.y);
#ifdef GROVES
  float cell=form.y<8.?form.y+uv.x:form.y<20.?8.+.5*(form.y-8.+uv.x):form.y-6.+uv.x;
  firUV=vec2(cell/16.,uv.y);
#else
  firUV=vec2((specimen+uv.x)/${atlasColumns}.0,(slot+uv.y)*.4);
#endif
  topUV=vec2(firUV.x,.8+.2*uv.y);
#ifdef CANOPY
  // A vertical overflight reverses the viewer-facing axis. Anchor the
  // plan-view texture to the original tree, otherwise the whole crown
  // spins in place as the camera passes the root.
  if(upView>0.){
    float phase=6.283185*seed;
    vec2 axis=vec2(cos(phase),sin(phase));
    vec2 planar=right*crown.x+away*crown.y;
    topUV=vec2(topCenter,.9)+vec2(flip*dot(planar,axis)/${atlasColumns}.0,dot(planar,vec2(-axis.y,axis.x))*.2);
    right=mix(right,axis,upView);
  }
#endif
  shape=vec3(upView,fade,flip*dot(right,sun.xz));
#ifdef SHADOW
  // Independent soft occlusion under the crown survives when the sun
  // falls behind a neighbouring ridge. Project it onto the local slope.
  topUV=(position.xy-vec2(0.,mix(.47,.121,sunProjection)))*vec2(1.94,1.93+3.7*sunProjection);
  shade=light=vec3(0.);
#else
  float palette=floor(max(0.,-form.w)*.5);
  float leaf=palette==0.?max(0.,-form.w):0.;
  float tone=palette>0.?-form.w-2.*palette:leaf>0. ? .38+.24*seed : form.w;
  vec3 spruce=conifer(tone);
  vec3 wood=spruce;
  #ifdef GROVES
    float rounded=(.43*step(5.5,form.y)+.40*step(6.5,form.y))*(1.-step(7.5,form.y));
  #else
    float rounded=step(5.5,form.y);
  #endif
  vec3 alder=mix(vec3(.018,.061,.036),vec3(.138,.161,.037),tone);
  wood=mix(wood,alder,rounded);
  if(palette==1.)wood=mix(vec3(.006,.052,.036),vec3(.098,.214,.038),tone);
  if(palette==2.)wood=mix(vec3(.061,.070,.036),vec3(.254,.198,.068),tone);
  if(palette==3.){
    float snow=mix(smoothstep(.14,.92,position.y),.89,upView);
    wood=mix(vec3(.016,.046,.043),vec3(.43,.56,.65),snow*(.56+.44*tone));
  }
  float crest=mix(smoothstep(.2,.97,position.y),.86,upView);
  wood=autumn(wood,leaf*(.62+.23*seed+.16*crest+.19*rounded))*(.72+seed*.56);
  // Copper tips and gold crowns are sparse amongst moss-green foliage.
  // Keep the variation rooted in the tree, independent of camera and sun.
  wood*=mix(vec3(1.),vec3(1.11,.64,.73),smoothstep(.57,.94,leaf)*seed);
  wood*=mix(vec3(.83,.93,1.07),vec3(1.12,1.03,.89),crest);
  // Cool, waxy needles catch the skylight. Conifer groups retain their
  // own tint even where individual needles are smaller than a pixel.
  wood*=mix(vec3(.88,1.,1.23),vec3(1.11,1.,.84),fract(form.y*.38));
  float canopyLight=mix(.53+.58*smoothstep(.03,.95,position.y),1.,upView);
  float transmission=exp(-fog*max(0.,d-180.));
  // Skylight between the pilot and the tree must survive local shading
  // on both sides of the grove transition. Only the thin upper shoots
  // catch the warm light transmitted through a backlit crown.
  mist=atmosphere(vec3(0.),center);
  float rim=smoothstep(.47,.995,-dot(eye,sun))*(1.-storm);
  sunlightLevel=rim*mix(.23+.77*position.y,.93,upView);
  shade=wood*(ambient*.82+sunlight*.039)*canopyLight*transmission;
  light=sunlight*wood*exposure*(.46+.41*max(0.,sunSlope))*transmission;
#endif
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(p-cameraPosition),1.);
}`;
const fragment=`
uniform sampler2D firs;
uniform float fidelityTier;
#ifdef CANOPY
varying float topCenter;
#endif
#ifdef SHADOW
uniform sampler2D earth;
uniform float clock;
#endif
varying vec2 firUV,topUV;
varying vec3 shade,light,shape;
varying float sunlightLevel;
#ifndef SHADOW
varying vec3 mist;
#endif
void main(){
#ifdef SHADOW
  // Derivatives must be taken before the branch. Scaling the footprint
  // by 2^bias preserves the atlas mip bias for explicit gradients.
  vec4 uv=vec4(firUV,(shade.xy+clock*vec2(.32,.67))/13.);
  vec4 bias=vec4(exp2(-.45),exp2(-.45),1.,1.);
  vec4 dx=dFdx(uv)*bias,dy=dFdy(uv)*bias;
  float opacity;
  vec3 color=vec3(.003,.008,.014);
  if(sunlightLevel<0.){
    float r=dot(firUV,firUV);
    opacity=.78*(1.-smoothstep(.145,.96,r))*shape.y;
    if(shade.z<1.12&&r<1.){
      // Broken foam whipped up against the exposed upstream faces.
      vec2 n=textureGrad(earth,uv.zw,dx.zw,dy.zw).rg;
      float spray=smoothstep(.48,.84,n.x+.35*(n.y-.5));
      spray*=1.-smoothstep(.045,.29,abs(r-.39+.31*(n.y-.5)));
      spray*=1.-smoothstep(.25,1.12,shade.z);
      color=mix(color,vec3(.61,.77,.83),spray);
      opacity=max(opacity,.67*spray*shape.y);
    }
  }else{
    float alpha=textureGrad(firs,firUV,dx.xy,dy.xy).a;
    float projected=smoothstep(.08,.78,alpha)*(.07+.41*sunlightLevel);
    float contact=.57*(1.-smoothstep(.036,.86,dot(topUV,topUV)));
    opacity=max(contact,projected)*shape.y;
  }
  if(opacity<.024)discard;
  gl_FragColor=vec4(color,opacity);
#else
  #ifdef CANOPY
    // Only the transition between profile and plan view needs both.
    vec4 uv=vec4(firUV,topUV),bias=exp2(vec4(-.45,-.45,-.36,-.36));
    vec4 dx=dFdx(uv)*bias,dy=dFdy(uv)*bias;
    vec4 tree=vec4(0.);
    if(shape.x<1.)tree=textureGrad(firs,firUV,dx.xy,dy.xy);
    if(shape.x>0.){
      // Rotating a square can expose texels from its neighbours. The
      // projected plan is round, so clip against the empty outer gutter.
      vec2 edge=abs(topUV-vec2(topCenter,.9))*vec2(${2*atlasColumns}.0,10.);
      float inside=1.-smoothstep(.94,.993,max(edge.x,edge.y));
      tree=mix(tree,textureGrad(firs,topUV,dx.zw,dy.zw)*inside,shape.x);
    }
  #else
    vec4 tree=texture2D(firs,firUV,-.45);
  #endif
  // Opaque foliage with coverage cutouts. The stem and the inner boughs
  // remain solid when the atlas moves into its coarser mip levels.
  float threshold=.395+.615*(1.-shape.y)*(1.-shape.y);
  #ifdef GROVES
    threshold=.27+.74*(1.-shape.y)*(1.-shape.y);
  #endif
  if(tree.a<threshold)discard;
  vec3 surface=tree.rgb/max(tree.a,.01);
  float side=clamp(.57+(surface.g-.5)*shape.z*1.72,.04,1.);
  float ao=.046+1.79*surface.r;
  vec3 c=ao*(shade+light*side);
  float bark=smoothstep(.46,.97,surface.b);
  // Thin leaves transmit warm light from behind. Thicker parts of the
  // crown keep a cool sheen, and wood stays opaque even against the sun.
  if(fidelityTier>1.5){
    float porous=min(1.,2.27*surface.b)*(1.-bark);
    float through=sunlightLevel*porous*(.57+.54*ao);
    c+=light*(vec3(1.38,1.,.34)*through+vec3(.07,.13,.155)*porous*side);
  }else c+=light*sunlightLevel*vec3(.39,.29,.13)*(1.-bark);
  // Keep woody stems neutral under autumn leaves and dark evergreens.
  vec3 timber=vec3(1.04,.76,.57)*dot(c,vec3(.29,.57,.14));
  c=mix(c,timber,bark);
  gl_FragColor=vec4(c+mist,1.);
#endif
  #include <colorspace_fragment>
}`;

// The stream has cut through old talus. Small angular blocks and their
// exposed wet faces share the same placement cache as the forest, but
// their silhouettes are solid at all angles, including vertical passes.
const talusVertex=`
attribute vec4 root,form;
attribute vec2 grade;
uniform float rangeM;
varying vec3 surface,slab;
varying vec4 lighting;
varying vec2 strata;
varying float coverage;
void main(){
  float d=distance(cameraPosition,root.xyz);
  float reach=rangeM*(root.w<${chipSize}?${chipReach}:root.w<${blockSize}?${blockReach}:1.);
  coverage=1.-smoothstep(.77*reach,reach,d);
  if(coverage==0.){
    surface=slab=vec3(0.);lighting=vec4(0.);strata=vec2(0.);
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float angle=form.z;
  mat2 axis=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vec3 q=position;
  float seed=fract(root.w*3.121+form.x*1.45);
  vec2 joint=fract(vec2(form.x,form.y)*vec2(1.33,1.71))-.5;
  // Rock strata fracture into wedges. Shear each column, break the lip
  // and tilt the upper bedding plane, keeping the base deeply embedded.
  float ridge=sin(dot(q.xz,vec2(6.4,4.85))+seed*42.);
  float cap=max(q.y,0.);
  q.xz*=1.+.129*ridge-cap*(.143+.19*joint.y);
  q.xz+=joint*cap*.31;
  q.y+=dot(q.xz,joint)*.63+.115*ridge;
  // Carry two cutting planes with the block through its rotation and
  // slope adjustment. Beds follow the cap, cross joints cut across it.
  strata=vec2((q.y-dot(q.xz,joint)*.47)*form.x/(.48+.51*seed),
              (q.x+.29*q.z+.17*q.y)*root.w/(1.9+1.4*seed))+joint;
  q.xz=axis*(q.xz*vec2(root.w,form.y));
  q.y=(q.y-.218)*form.x+mix(.68,.39,cap)*dot(q.xz,grade);
  // One 8–10 m granite plate with an independent offset on each axis.
  // Isotropic scale preserves the face normal reconstructed below.
  slab=q*(.096+.027*seed)+vec3(joint,seed);
  surface=root.xyz+q;
  float blocked=field(root.xz+sun.xz*282.,1.25)-root.y-sun.y*282.;
  float hill=field(root.xz+sun.xz*710.,2.)-root.y-sun.y*710.;
  // Decode before interpolation so tiny perspective errors cannot turn
  // individual dry pixels into whitewater on an upland rock.
  float datum=form.w>=${seaDatum}.0 ? -1. : form.w;
  lighting=vec4(seed,datum,1.-smoothstep(-23.,20.,max(blocked,hill*.4)),q.y/form.x);
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(surface-cameraPosition),1.);
}`;
const talusFragment=`
uniform sampler2D graniteMap;
varying vec3 surface,slab;
varying vec4 lighting;
varying vec2 strata;
varying float coverage;
void main(){
  // Fade only the outermost pixels with a stable screen-door pattern.
  // Even the first visible silhouette has its final position and size.
  if(coverage<1.&&coverage<fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))))discard;
  // Keep millimetre-scale derivatives local to the block even at the
  // survey limits. The wet line and weathering still span whole banks.
  vec3 n=normalize(cross(dFdx(slab),dFdy(slab)));
  vec3 planes=n*n;
  planes*=planes;
  planes/=dot(planes,vec3(1.));
  // Skew the mirrored edges across each face after finding its normal.
  vec3 q=slab+.27*slab.zxy;
  vec2 uv=surface.xz+vec2(.44,-.71)*surface.y;
  vec4 grains=texture2D(earth,uv/19.);
  vec3 stoneCut=texture2D(graniteMap,q.zy).rgb*planes.x+
    texture2D(graniteMap,q.xz).rgb*planes.y+texture2D(graniteMap,q.xy).rgb*planes.z;
  float seam=stoneCut.g-.405;
  float vein=abs(grains.g-.33+seam*.77);
  float quartz=1.-smoothstep(.006,.052,vein);
  n=normalize(n+vec3(grains.b-.5,seam,grains.a-.5)*.72);
  bool upland=lighting.y<0.;
  float height=surface.y-max(0.,lighting.y)+.65*(grains.r-.5);
  float dry=smoothstep(.33,4.46,height+2.3*(grains.r-.5));
  float occlusion=.25+.75*smoothstep(-.09,.83,lighting.w);
  vec3 stone=mix(vec3(.049,.063,.082),vec3(.292,.327,.348),lighting.x);
  stone*=clamp(.93+3.46*seam+.54*(grains.g-.5)+.365*quartz,.22,1.93)*(.24+.76*dry);
  if(upland){
    // Warm oxidized sandstone, darker island basalt, moss in the north
    // and frost on exposed ledges. Share the terrain's biome transitions.
    vec4 region=biomeAt(surface.xz);
    stone*=mix(vec3(1.),vec3(1.71,1.02,.59),region.g);
    stone*=mix(vec3(1.),vec3(.57,.61,.64),region.r);
    float moss=region.a*dry*smoothstep(.35,.84,n.y+.57*seam)*smoothstep(.34,.67,grains.r);
    stone=mix(stone,vec3(.113,.143,.055)*(.55+grains.g),.7*moss);
    float frost=max(region.b,smoothstep(1360.,2280.,height));
    float drift=smoothstep(.55,.95,n.y+.54*seam+.4*(grains.r-.5));
    stone=mix(stone,vec3(.67,.74,.81)*(.75+.43*grains.g),frost*drift*dry);
  }else{
    // A cool band of algae collects below the high water line. Broken
    // pale deposits pick out ledges above the darker damp stone.
    float wash=height+1.45*seam+.64*(grains.g-.5);
    float algae=1.-smoothstep(.13,1.24,wash);
    float film=(1.-smoothstep(.05,.54,abs(wash-1.57)))*grains.r;
    stone*=1.+vec3(-.21,.21,-.09)*algae+vec3(.48,.41,.26)*film;
  }
  // Resolve fine edges only on approach. Use the existing stone samples
  // for variation so no extra texture lookups are needed along the river.
  vec2 span=fwidth(strata);
  vec2 resolved=1.-smoothstep(vec2(.035,.016),vec2(.19,.093),span);
  float closeRock=1.-smoothstep(145.,510.,distance(cameraPosition,surface));
  if(closeRock>0.){
    vec2 cut=fract(strata+vec2(.21*seam,.094*(grains.r-.5)))-.5;
    float bed=resolved.x*(1.-smoothstep(.018,.083,abs(cut.x)));
    float lip=resolved.x*(1.-smoothstep(.01,.062,abs(cut.x-.092)));
    float split=resolved.y*(1.-smoothstep(.004,.031,abs(cut.y)))*
      (1.-smoothstep(.23,.67,grains.g));
    // Short splinters peel off between the main joints. Fade out by
    // their projected width before the cuts become a moving pinstripe.
    if(fidelityTier>1.5){
      float fine=1.-smoothstep(.048,.21,3.73*span.y+.17*span.x);
      float chip=fract(3.73*strata.y-.17*strata.x+.39*seam+.22*grains.g)-.5;
      float flake=fine*clamp(.48-4.2*seam,0.,1.);
      split=max(split,.71*flake*(1.-smoothstep(.009,.078,abs(chip))));
      lip=max(lip,.86*flake*(1.-smoothstep(.01,.094,abs(chip-.103))));
    }
    stone*=1.+closeRock*(.23*lip-.37*bed-.49*split);
    // Iron staining in leached joints, a pale high-water mark and
    // crustose lichen confined to dry, sky-facing ledges.
    float oxide=smoothstep(.023,.102,stoneCut.r-stoneCut.b);
    float rust=max(.76*oxide,smoothstep(.42,.79,grains.r)*max(bed,split));
    stone*=mix(vec3(1.),vec3(1.38,.84,.61),closeRock*rust);
    float tide=1.-smoothstep(.038,.205,abs(height-.78-.28*seam));
    stone+=vec3(.045,.042,.032)*closeRock*tide*(1.-split);
    float crust=smoothstep(.57,.76,grains.r+.32*seam-.24*grains.g);
    float ledge=smoothstep(.36,.91,n.y)*dry*(1.-max(split,bed));
    stone=mix(stone,vec3(.21,.232,.128)*(.65+grains.g),.69*closeRock*crust*ledge);
  }
  vec3 light=ambient*(.47+.35*n.y)+sunlight*lighting.z*max(0.,dot(sun,n));
  vec3 view=normalize(cameraPosition-surface);
  float glint=pow(max(0.,dot(normalize(view+sun),n)),31.)*(1.-dry);
  vec3 c=stone*light*occlusion+sunlight*glint*lighting.z*.27;
  float foam=(1.-smoothstep(.041,.32,height))*smoothstep(.28,.73,grains.g);
  c=mix(c,vec3(.26,.38,.42),foam*.69);
  gl_FragColor=vec4(atmosphere(c,surface),1.);
  #include <colorspace_fragment>
}`;

// Tile data is uploaded only when the visible tile set actually changes.
// Interleaving the root, crown and terrain gradient keeps each tier to one
// instanced draw and avoids allocating individual scene nodes per tree.
function tier(scene,uniforms,common,kind,capacity,scopeLayer){
  const cross=kind==='CROSS',shadow=kind==='SHADOW',talus=kind==='TALUS';
  const g=new T.InstancedBufferGeometry();
  const p=[],index=[],grids=[];
  if(talus){
    // Seven joint faces, a chamfer interrupted by two long chips and
    // a roughly planar crown. No radial fan or rounded top silhouette.
    const slab=[[-1,-.48],[-.62,-1],[.78,-.82],[1,.13],[.76,.98],[-.48,.81],[-.91,.64]];
    const lip=[.59,.90,.46,.78,.55,.31,.79];
    for(let j=0;j<3;j++)for(let i=0;i<7;i++){
      const [x,z]=slab[i],r=j===2?.54+.38*lip[i]:1;
      p.push(x*r,j===0?-1.63:j===1?lip[i]:1,z*r);
      const a=j*7+i,b=j*7+(i+1)%7;
      if(j>0)index.push(a-7,b-7,a,b-7,b,a);
    }
    index.push(14,15,19,15,16,19,16,18,19,16,17,18,14,19,20);
  }else if(kind==='GROVES'){
    for(let k=0;k<=2;k++){
      const i=p.length/3;
      p.push(k/2-.5,0,0,k/2-.5,1,0);
      if(k>0)index.push(i-2,i,i-1,i-1,i,i+1);
    }
  }else if(cross||shadow){
    // Reuse one template and one draw per tier. Switching presets only
    // selects a different index range, including for the targeting camera.
    const faces=cross?2:1,cols=cross?2:1,rows=cross?4:6;
    for(let k=0;k<faces;k++)for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++)
      p.push(x/cols-.5,y/rows,k);
    for(const [nx,ny] of cross?[[1,1],[2,2],[2,4]]:[[1,2],[1,3],[1,6]]){
      const start=index.length,dx=cols/nx,dy=(cols+1)*rows/ny;
      for(let k=0;k<faces;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const a=k*(cols+1)*(rows+1)+j*dy+i*dx;
        index.push(a,a+dx,a+dy,a+dy,a+dx,a+dx+dy);
      }
      grids.push({start,count:index.length-start});
    }
  }else{
    p.push(-.5,0,0,.5,0,0,-.5,1,0,.5,1,0);
    index.push(0,1,2,2,1,3);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(index);
  const buf=new T.InstancedInterleavedBuffer(new Float32Array(capacity*10),10);
  buf.setUsage(T.DynamicDrawUsage);
  g.setAttribute('root',new T.InterleavedBufferAttribute(buf,4,0));
  g.setAttribute('form',new T.InterleavedBufferAttribute(buf,4,4));
  g.setAttribute('grade',new T.InterleavedBufferAttribute(buf,2,8));
  g.instanceCount=0;
  const rangeM={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,rangeM},defines:{[kind]:1},side:T.DoubleSide,
    transparent:shadow,depthWrite:!shadow,forceSinglePass:true,
    polygonOffset:shadow,polygonOffsetFactor:-1.21,polygonOffsetUnits:-1,
    vertexShader:common+(talus?talusVertex:vertex),fragmentShader:talus?common+talusFragment:fragment
  });
  const mesh=new T.Mesh(g,material);
  mesh.frustumCulled=false;mesh.visible=false;
  mesh.name=talus?'River talus':shadow?'Forest shadows':cross?'Near branches':kind==='GROVES'?'Distant groves':'Coastal forest';
  mesh.renderOrder=shadow?2:1;
  scene.add(mesh);
  let visible=[],last=[];
  const key=talus?'rocks':'data';
  // A narrow secondary view can reject whole tiles from the main batch.
  // Keep the original batch for wide views instead of truncating it or
  // allocating a second full forest. Never repack the pilot's buffers.
  if(scopeLayer!==undefined)mesh.layers.set(scopeLayer);
  else{
    const selected=[],budget=Math.ceil(capacity/4);
    let scope;
    mesh.userData.sensorForest=(frustum,layer)=>{
      if(scope)scope.hide();
      if(!mesh.visible)return false;
      selected.length=0;
      let count=0;
      for(const tile of last)if(frustum.intersectsBox(tile.box)){
        count+=tile[key].length+(shadow?tile.rocks.length:0);
        if(count>budget*10)return false;
        selected.push(tile);
      }
      if(selected.length===last.length)return false;
      if(selected.length){
        scope??=tier(scene,uniforms,common,kind,budget,layer);
        scope.update(selected,rangeM.value);
      }
      return true;
    };
  }
  return {
    hide(){mesh.visible=false},
    update(tiles,range){
      if(grids.length){
        const level=uniforms.fidelityTier.value;
        const grid=grids[level<2?0:level<4?1:2];
        g.setDrawRange(grid.start,grid.count);
      }
      rangeM.value=range;visible.length=0;
      let offset=0,first=-1,start=0;
      for(const tile of tiles){
        const count=tile[key].length+(shadow?tile.rocks.length:0);
        if(tile.distance>range||!count||offset+count>buf.array.length)continue;
        if(first<0&&tile!==last[visible.length]){
          first=visible.length;start=offset;
        }
        visible.push(tile);offset+=count;
      }
      mesh.visible=offset>0;
      const previous=10*g.instanceCount;
      g.instanceCount=offset/10;
      // Immutable tiles remain in near-to-far order. Losing only trailing
      // tiles shortens the draw without changing a single instance.
      if(first<0){last.length=visible.length;return}
      let end=visible.length;
      if(previous===offset){
        let j=last.length;
        while(end>first&&visible[end-1]===last[j-1]){end--;j--}
      }
      let i=start;
      for(let k=first;k<end;k++){
        const tile=visible[k];
        buf.array.set(tile[key],i);i+=tile[key].length;
        if(shadow){
          buf.array.set(tile.rocks,i);i+=tile.rocks.length;
        }
      }
      const tmp=last;last=visible;visible=tmp;
      // Keep any outstanding writes if another camera update arrives
      // before Three has uploaded this buffer.
      const pending=buf.updateRanges[0];
      if(pending){start=min(start,pending.start);i=max(i,pending.start+pending.count)}
      buf.clearUpdateRanges();buf.addUpdateRange(start,i-start);buf.needsUpdate=true;
    }
  };
}
export function createForest(scene,uniforms,common,ground){
  const u={...uniforms,fidelityTier:uniforms.fidelityTier??{value:2},
    crownRange:{value:crowns[2]},firs:{value:specimens()}};
  const canopy=tier(scene,u,common,'CANOPY',91600),branches=tier(scene,u,common,'CROSS',16100);
  const shade=tier(scene,u,common,'SHADOW',21000);
  const talus=tier(scene,u,common,'TALUS',6400);
  const groups=tier(scene,{...u,firs:{value:groves(u.firs.value)}},common,'GROVES',54000);
  const cache=new Map(),gardens=new Map(),visible=[],order=[];
  const outerCache=new Map(),waterfalls=new Map(),deposits=new Map();
  let sceneSize=-1,crossings,banks;
  const radius=Math.ceil(Math.max(crowns[4],woods[4]/3)/span+1.45);
  const stoneRadius=Math.ceil(stoneRange[2]/span+1.75);
  for(let i=-stoneRadius;i<=stoneRadius;i++)for(let j=-stoneRadius;j<=stoneRadius;j++)order.push([i,j,Math.hypot(i,j)*span]);
  order.sort((a,b)=>a[2]-b[2]);
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),box=new T.Box3();
  // Cache only a conservative shortlist. Keep the exact box, distance,
  // damage and capacity tests below live on every frame. The plane
  // displacement bound covers the entire search disk and relief column,
  // so even a quick bank or zoom cannot uncover an omitted tile.
  function shortlist(side,margin){
    const saved=new T.Frustum(),list=[];
    let x,z,reach;
    return (cx,cz,range)=>{
      const ox=cx*side,oz=cz*side,extent=range+3*side+128;
      if(cx===x&&cz===z&&reach===range){
        let valid=true;
        for(let k=0;k<6;k++){
          const a=saved.planes[k],b=frustum.planes[k];
          const dx=b.normal.x-a.normal.x,dz=b.normal.z-a.normal.z;
          const rise=abs(b.normal.y-a.normal.y)*4300;
          if(b.constant-a.constant+dx*ox+dz*oz+extent*(abs(dx)+abs(dz))+rise>128){
            valid=false;break;
          }
        }
        if(valid)return list;
      }
      x=cx;z=cz;reach=range;
      saved.copy(frustum);
      list.length=0;
      // Include leaning crowns, rock fans and chips across tile edges.
      // Planes are normalized, so 128 m of slack applies in every axis.
      for(const plane of saved.planes)plane.constant+=128;
      for(const entry of order){
        if(entry[2]*side/span>range+side*margin)break;
        const left=(cx+entry[0])*side,top=(cz+entry[1])*side;
        box.min.set(left-96,-200,top-96);
        box.max.set(left+side+96,4300,top+side+96);
        if(saved.intersectsBox(box))list.push(entry);
      }
      for(const plane of saved.planes)plane.constant-=128;
      return list;
    };
  }
  const nearList=shortlist(span,1.45),farList=shortlist(span*3,1.45);
  const rockList=shortlist(span,1.75);
  function prepare(){
    banks??=stoneBanks(u.runoff?.value?.image);
    // The cascades are constructed after terrain loading. A camera can
    // have populated its visible tiles while that load was in progress.
    if(crossings!==scene.userData.crossingLayouts){
      crossings=scene.userData.crossingLayouts;
      cache.clear();outerCache.clear();
    }
    if(sceneSize!==scene.children.length){
      sceneSize=scene.children.length;
      const before=waterfalls.size;
      for(const mesh of scene.children){
        if(mesh.name==='Glacier spillway'&&!waterfalls.has(mesh)){
          waterfalls.set(mesh,spillway(mesh.geometry));
        }
      }
      if(before!==waterfalls.size){cache.clear();outerCache.clear()}
    }
    if(!gardens.size)for(const tree of gardenTrees){
      const key=floor(tree[0]/span)*65536+floor(tree[2]/span);
      if(!gardens.has(key))gardens.set(key,[]);
      gardens.get(key).push(tree);
    }
  }
  // The same immutable stone list feeds both long-range silhouettes and
  // near collisions. Do not plant a forest to inspect a distant rock.
  function bandsFor(i,j,id){
    let bands=deposits.get(id);
    if(bands===undefined){
      const stones=banks.has(id)?
        (cache.get(id)??plantTile(u,i,j,null,ground,false,true)).rocks:
        scatterStones(u,i,j,span,ground);
      deposits.set(id,bands=stoneBands(stones));
    }
    return bands;
  }
  // Sampling an off-camera strike uses the exact same seeds, garden trees
  // and clearances as drawing it. Never edit a tile already held by a tier.
  function readTile(i,j,distant,changes){
    const pool=distant?outerCache:cache,id=i*65536+j;
    const existing=(changes.size&&changes.get(id))||pool.get(id);
    if(existing)return existing;
    const tile=plantTile(u,i,j,distant?null:gardens.get(id),ground,distant);
    if(!distant){
      if(!banks.has(id)){
        const bands=bandsFor(i,j,id);
        if(bands){
          tile.rocks=bands.near.rocks;
          tile.box.union(bands.box);
        }
      }
      if(tile.data.length)for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
        const key=a*65536+b;
        if(!banks.has(key))clearStoneRoots(tile,bandsFor(a,b,key),i*span,j*span,span);
      }
    }
    for(const waterfall of waterfalls.values())clearSpillway(tile,waterfall);
    if(crossings)for(const crossing of crossings)if(crossing)clearCrossing(tile,crossing);
    tile.i=i;tile.j=j;
    pool.set(id,tile);
    return tile;
  }
  const damage=connectForestDamage(scene,u,common,ground,span,prepare,readTile);
  return function update(camera,time,weather,quality=1){
    const pos=camera.position;
    if(!uniforms.fidelityTier)u.fidelityTier.value=quality*2;
    const level=u.fidelityTier.value;
    const far=u.crownRange.value=crowns[level],limit=woods[level];
    damage.seek(time-(weather?.startTime||0),pos);
    const reach=stoneRange[quality];
    if(!u.relief.value||pos.y>max(forestCeiling+limit,3900+reach)){
      canopy.hide();branches.hide();shade.hide();talus.hide();groups.hide();return;
    }
    prepare();
    if(camera.projectionMatrix)frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    function collect(pool,range,distant){
      const side=distant?span*3:span,cx=floor(pos.x/side),cz=floor(pos.z/side);
      const changes=distant?damage.far:damage.near;
      visible.length=0;
      for(const [dx,dz,dist] of (distant?farList:nearList)(cx,cz,range)){
        const i=cx+dx,j=cz+dz,id=i*65536+j;
        let tile=(changes.size&&changes.get(id))||pool.get(id);
        if(!tile){
          box.min.set(i*side-grovePad,0,j*side-grovePad);
          // Above the treeline nearby rock contacts still use this batch.
          const ceiling=!distant&&level&&dist<shadowReach[level]+span*1.75?3900:forestCeiling;
          box.max.set(i*side+side+grovePad,ceiling,j*side+side+grovePad);
          if(!frustum.intersectsBox(box)||box.distanceToPoint(pos)>range)continue;
          tile=readTile(i,j,distant,changes);
        }
        if((!tile.data.length&&!tile.rocks.length)||!frustum.intersectsBox(tile.box))continue;
        const distance=tile.box.distanceToPoint(pos);
        if(distance>=range||distant&&distance<=far*.4-side*1.5)continue;
        tile=damage.trees(tile);
        tile.distance=distance;
        visible.push(tile);
      }
      if(pool.size>1103){
        for(const [key,tile] of pool){
          if(abs(tile.i-cx)>radius||abs(tile.j-cz)>radius)pool.delete(key);
        }
      }
    }
    collect(outerCache,limit,true);
    groups.update(visible,limit);
    collect(cache,far,false);
    canopy.update(visible,far);
    if(level){
      branches.update(visible,branchesReach[level]);
      shade.update(visible,shadowReach[level]);
    }else{
      branches.hide();shade.hide();
    }
    if(pos.y>reach+3900){
      talus.hide();return;
    }
    visible.length=0;
    const cx=floor(pos.x/span),cz=floor(pos.z/span);
    for(const [dx,dz] of rockList(cx,cz,reach)){
      const i=cx+dx,j=cz+dz,id=i*65536+j;
      let bands=deposits.get(id);
      if(bands===undefined){
        box.min.set(i*span-42,-84,j*span-42);
        box.max.set((i+1)*span+42,3900,(j+1)*span+42);
        if(!frustum.intersectsBox(box)||box.distanceToPoint(pos)>reach)continue;
        bands=bandsFor(i,j,id);
      }
      if(!bands)continue;
      // Preserve the original long-range survey across rewind. Each
      // damaged tile lazily owns its own near, mid and far fragment lists.
      const changed=damage.near.get(id);
      if(changed?.intactEnd!==undefined){
        if(changed.fractureBands===undefined)changed.fractureBands=stoneBands(changed.rocks);
        bands=changed.fractureBands;
        if(!bands)continue;
      }
      const {box:bounds,near,mid,far}=bands;
      if(!frustum.intersectsBox(bounds))continue;
      const distance=bounds.distanceToPoint(pos);
      if(distance>reach)continue;
      const tile=distance<chipReach*reach?near:distance<blockReach*reach?mid:far;
      if(!tile.rocks.length)continue;
      tile.distance=distance;
      visible.push(tile);
    }
    if(deposits.size>4200)for(const id of deposits.keys()){
      const i=round(id/65536),j=id-i*65536;
      if(abs(i-cx)>stoneRadius||abs(j-cz)>stoneRadius)deposits.delete(id);
    }
    talus.update(visible,reach);
  };
}
