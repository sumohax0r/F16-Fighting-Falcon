// Loose rock beyond the Glacier Pass survey. The forest, contact shadows,
// collisions and blast fragments all use this same immutable tile list.
import {crosswindEdge} from './field.js';
import {nearRoute} from './regional-roads.js';
import {atPort} from './port-site.js';
import {onLevee} from './levee.js';
import {inCity} from './skyline-plan.js';
import {carrier} from './airfields.js';
import {reserved} from './landmarks.js';
import {lighthouseSites} from './vessels.js';

const {floor,round,min,max,abs,cos,sin}=Math;
const bare=new Float32Array();
// form.w normally holds a river's water elevation. Reserve a value above
// the relief range for sea level, since 0..1 already denotes tree tint.
export const seaDatum=4096;

// The outer mesh loses the 6.25 m relief grain. Avoid perching thin
// spalls on a peak of that grain where the coarser triangles fall away.
function coarseGround(field,x,z){
  x=x/25+1608;z=z/25+2448;
  const i=floor(x),j=floor(z),u=x-i,v=z-j;
  const a=i*4,b=a+4,c=j*16384,d=c+16384;
  const height=k=>(field[k]<<4)+(field[k+1]>>4)-224;
  return u+v<=1?height(a+c)*(1-u-v)+height(b+c)*u+height(a+d)*v:
    height(b+d)*(u+v-1)+height(b+c)*(1-v)+height(a+d)*(1-u);
}

function clear(streets,x,z,size){
  const pad=size*1.7+3;
  if(max(abs(x-2000)-685,abs(z)-2110)<pad||crosswindEdge(x,z)<pad+90||
     max(abs(x-carrier.x)-90*carrier.scale,abs(z-carrier.z)-carrier.halfLength-180)<pad||
     max(abs(x-7100)-70,abs(z-850)-60)<pad||
     (x+10100)**2+(z+11650)**2<(120+pad)**2||
     nearRoute(x,z,pad)||atPort(x,z,pad)||onLevee(x,z,pad)||inCity(x,z,pad))return false;
  if(x> -4300&&x<6200&&z> -11900&&z<8900){
    if(reserved(x,z))return false;
    for(const [u,v] of lighthouseSites)if((x-u)**2+(z-v)**2<(pad+17)**2)return false;
  }
  // The two-channel ground plan includes the small farm tracks, gardens
  // and yards. Test the whole footprint, not just the centre of the slab.
  const a=max(0,floor((x+4100-pad)/5)),b=max(0,floor((z+11800-pad)/5));
  const c=min(streets.width-1,floor((x+4100+pad)/5)),d=min(streets.height-1,floor((z+11800+pad)/5));
  if(c<a)return true;
  for(let j=b;j<=d;j++)for(let i=a;i<=c;i++){
    const p=(i+j*streets.width)*2;
    if(streets.data[p]>23||streets.data[p+1])return false;
  }
  return true;
}

export function scatterStones(u,i,j,span,ground){
  const x0=i*span,z0=j*span,field=u.relief.value.image.data;
  const river=u.runoff?.value?.image,streets=u.street.value.image,earth=u.earth.value.image.data;
  const a=floor(x0/25)+1608,b=floor(z0/25)+2448;
  const c=Math.ceil((x0+span)/25)+1608,d=Math.ceil((z0+span)/25)+2448;
  if(a<0||b<0||c>=4096||d>=4096)return bare;
  let low=Infinity,high=-Infinity;
  survey:for(let v=b;v<=d;v++)for(let h=a;h<=c;h++){
    const k=(h+v*4096)*4;
    const y=(field[k]<<4)+(field[k+1]>>4)-224;
    low=min(low,y);high=max(high,y);
    if(low<19&&high>=-2)break survey;
  }
  if(high< -2)return bare;
  let seed=Math.imul(i,0x1f1f1f1f)^Math.imul(j,0x71e531cb)^0x68c70e67;
  const rand=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const stones=[],shore=low<19;
  const tries=shore?34:11;
  for(let k=0;k<tries;k++){
    const x=x0+span*rand(),z=z0+span*rand();
    const p=4*(round(x/25)+1608+4096*(round(z/25)+2448));
    const y=(field[p]<<4)+(field[p+1]>>4)-224;
    if(y< -5)continue;
    const sx=(field[p+2]-128)/50,sz=(field[p+3]-128)/50;
    const rise=sx*sx+sz*sz;
    // A shared fractured band follows several neighbouring slopes. Let
    // it outcrop around headlands, then peter out into occasional erratics
    // on flatter ground. Keep open beaches between the rocky stretches.
    const band=earth[4*((floor((x+.37*z)/18)&511)+512*(floor((z-.37*x)/18)&511))];
    const joint=earth[4*((floor((x-.51*y)/5)&511)+512*(floor((z+.28*y)/5)&511))+1];
    const patch=min(1,max(0,(band*.67+joint*.33-62)/117));
    // Inside bends and flat, depositional bars carry low cobbles and
    // open sand. Larger ledges collect against a steeper cut bank.
    const cut=min(1,3.5*Math.sqrt(rise));
    const bank=shore?max(0,1-abs(y-3)/17)*(.37+.63*cut):0;
    const slope=min(1,rise*3.8);
    const rate=(.009+.167*slope)*(11/tries)+.33*bank;
    if(rand()>=rate*(.16+1.58*patch*patch))continue;
    // Leave the glacial channel, its falls and crossings to the detailed
    // river survey. This includes the elevated water beyond the wet mask.
    if(river){
      const rx=round((x-10200)/25),rz=round((z+18400)/25);
      if(rx>=0&&rz>=0&&rx<river.width&&rz<river.height&&river.data[4*(rx+rz*river.width)+3])continue;
    }
    const base=ground(x,z);
    if(base< -1.8||base>3800)continue;
    // The packed gradients are west minus east and north minus south.
    const bearing=rise>.0001?Math.atan2(sz,sx):rand()*Math.PI*2;
    const angle=bearing+Math.PI*.5+(rand()-.5)*1.1;
    const radius=1.38+(3.6+5.7*patch+5.1*max(slope,bank))*(.65+.35*cut)*rand()**1.35;
    if(!clear(streets,x,z,radius))continue;
    // Larger faces break across the contour. Their chips spread downslope
    // in a broken fan, gradually losing thickness towards the water.
    const count=2+floor(radius*.29+3.9*rand());
    const aspect=.42+.56*rand()+.17*slope;
    // Sometimes a second section of the seam remains in place. These
    // paired ledges break the coast silhouette even from high altitude.
    const shelf=radius>6&&max(slope,bank)>.23&&rand()<.68?(rand()<.5?1:-1):0;
    for(let n=0;n<count;n++){
      const ledge=n===1&&shelf;
      const w=ledge?radius*(.62+.23*rand()):n?radius*(.12+.53*rand()**1.42):radius;
      const theta=ledge?angle+.47*(rand()-.5):bearing+(rand()-.5)*(bank>.45?4.8:3.7);
      const r=ledge?shelf*min(18,radius+.62*w):n?min(18,radius*(.67+.97*rand())+.31*w):0;
      const xx=r?x+r*cos(theta):x,zz=r?z+r*sin(theta):z;
      const h=w*aspect*(n?.46+.48*rand():1);
      const yy=n?ground(xx,zz):base;
      if(yy< -1.8||yy+h*.8<.05||yy>3800||n&&!clear(streets,xx,zz,w))continue;
      const gap=yy<=24?0:h<5.5?yy-coarseGround(field,xx,zz):5.5;
      if(gap>h)continue;
      const dx=(ground(xx+w,zz)-ground(xx-w,zz))*.5/w;
      const dz=(ground(xx,zz+w)-ground(xx,zz-w))*.5/w;
      if(dx*dx+dz*dz>2.95)continue;
      const tilt=angle+(n?(rand()-.5)*(ledge?.31:1.49):0);
      const depth=w*(.38+.68*rand());
      stones.push(xx,yy,zz,w,h,depth,tilt,seaDatum,dx,dz);
    }
  }
  return stones.length?new Float32Array(stones):bare;
}

// Reject trunks rooted through the cap, retaining the overhanging canopy
// on either side. Called at creation, including fans across tile seams.
export function clearStoneRoots(tile,bands,x0,z0,span){
  if(!bands||!tile.data.length)return;
  const {box,near:{rocks}}=bands;
  if(box.min.x>x0+span||box.max.x<x0||box.min.z>z0+span||box.max.z<z0)return;
  const {data}=tile;
  let end=data.length;
  for(let k=0;k<rocks.length;k+=10){
    const x=rocks[k],z=rocks[k+2],w=rocks[k+3]+.45,d=rocks[k+5]+.45,r=max(w,d)*1.5;
    if(x+r<x0||z+r<z0||x-r>x0+span||z-r>z0+span)continue;
    const c=cos(rocks[k+6]),s=sin(rocks[k+6]);
    // Move whole runs of surviving roots. A single overlap near the
    // start of a dense grove otherwise moves each later trunk separately.
    let count=0,start=0;
    for(let n=0;n<end;n+=10){
      const dx=data[n]-x,dz=data[n+2]-z;
      if(abs(dx)>=r||abs(dz)>=r||((dx*c+dz*s)/w)**2+((dz*c-dx*s)/d)**2>=1.23)continue;
      if(count<start&&start<n)data.copyWithin(count,start,n);
      count+=n-start;
      start=n+10;
    }
    if(start){
      if(start<end)data.copyWithin(count,start,end);
      end=count+end-start;
    }
  }
  if(end<data.length)tile.data=data.subarray(0,end);
}
