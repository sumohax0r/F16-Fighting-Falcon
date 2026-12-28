import {Vector3} from './three.module.js';
import {carrierFixtures} from './carrier-solids.js';
import {onStrike} from './worldDamage.js';

let detach;
const kind=key=>typeof key==='number'?'tractor':key==='island'?'tower':'mast';

// Capture only struck vertex ranges. Always fold from the original
// coordinates so a seek cannot accumulate distortion or darkening.
function fold(hit,phase){
  if(hit.phase===phase)return;
  hit.phase=phase;
  hit.fixture.broken=phase>=0;
  const island=hit.key==='island';
  for(const {position,color,start,xyz,rgb,light} of hit.pieces){
    const p=position.array,c=color.array;
    if(phase<0){
      p.set(xyz,start);c.set(rgb,start);
    }else for(let i=0;i<xyz.length;i+=3){
      const x=xyz[i],y=xyz[i+1],z=xyz[i+2],n=i+start;
      const seam=Math.sin(1.7*x+.83*z)*Math.cos(2.1*z-y);
      // Buckle the bridge into the service strip. The lattice mast
      // folds aft while the lower decks compact onto their footings.
      const lean=island?Math.max(0,y-14)*.47:y*.46;
      const height=island?Math.min(y*.23,.84+y*.024):y*.19;
      p[n]=x+phase*Math.min(y,1)*(.13*seam+.11*hit.dx);
      p[n+1]=y+phase*(height*(1+.29*seam)-y);
      p[n+2]=z+phase*(lean*(island?1:hit.dz)+.13*seam*Math.min(y,1));
      const soot=light?0:.046+.026*seam;
      for(let j=0;j<3;j++)c[n+j]=rgb[i+j]*soot+soot*.12;
    }
    for(const attr of [position,color]){
      attr.addUpdateRange(start,xyz.length);
      attr.needsUpdate=true;
    }
  }
}

export function carrierDamage(hull,lamps,spans){
  detach?.();
  const hits=new Map();
  function reset(){
    for(const hit of hits.values())fold(hit,-1);
    hits.clear();
  }
  const off=onStrike({
    reset,
    trace(a,b){
      let best=Infinity,target;
      for(const [key,fixture] of carrierFixtures){
        const t=fixture.query(a,b,0);
        if(t<best){best=t;target=key}
      }
      if(best<=1)return Object.assign(new Vector3().lerpVectors(a,b,best),{kind:kind(target)});
    },
    strike(p,radius,time,store,report){
      if(!(radius>=0)||!Number.isFinite(time))return 0;
      let count=0;
      for(const [key,fixture] of carrierFixtures){
        if(fixture.broken)continue;
        const box=fixture.bounds.find(([l,y,a,r,h,b])=>
          Math.max(0,l-p.x,p.x-r)**2+Math.max(0,y-p.y,p.y-h)**2+
          Math.max(0,a-p.z,p.z-b)**2<=radius*radius+1e-8);
        if(!box)continue;
        const pieces=spans.get(key).map(([start,end],i)=>{
          const {position,color}=(i?lamps:hull).attributes;
          return {position,color,start,light:i===1,xyz:position.array.slice(start,end),
            rgb:color.array.slice(start,end)};
        });
        const hit={pieces,time,key,fixture,dx:Math.sign(box[0]+box[3]-2*p.x),
          dz:Math.sign(box[2]+box[5]-2*p.z)||1};
        hits.set(key,hit);
        fold(hit,0);
        report?.(kind(key));count++;
      }
      return count;
    }
  });
  detach=()=>{off();reset()};
  return time=>{
    for(const hit of hits.values()){
      const t=(time-hit.time)/(hit.key==='island'?1.47:.46);
      fold(hit,t<0?-1:Math.min(1,t*t));
    }
  };
}
