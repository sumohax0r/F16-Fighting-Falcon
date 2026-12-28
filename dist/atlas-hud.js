import {clamp,position,headingText,FT,NM,RAD} from './flight.js';
import {waypoint,waypointCue} from './navigation.js';

const {min,max,round,abs}=Math;
const ray=position(),threat=position();
const cyan='#86eeff',green='#aaffbf';

// The map owns the pilot's mark. A new destination must immediately
// remove tanker cues, even before the next fuel-system update.
export function activeTanker(f,m){
  const r=m.refueling;
  return r?.target&&r.mark&&r.mark===waypoint(f)?r:null;
}

// A cyan pair of arcs is the predicted join point, not a weapon lock.
// The open centre leaves the real tanker and its lights visible.
function flyTo(c,W,H,f,r,camera,scale,contact,top){
  const dx=r.mark.x-f.pos.x,dz=r.mark.z-f.pos.z;
  const relative=Math.atan2(dx,-dz)-f.heading;
  const turn=Math.atan2(Math.sin(relative),Math.cos(relative));
  ray.copy(r.mark).applyMatrix4(camera.matrixWorldInverse);
  const focal=H/(2*Math.tan(camera.fov*RAD/2));
  const cue=waypointCue(ray,turn,focal,W*.235,min(.175*H,max(10,H/2-top-18)));
  const x=W/2+cue.x,y=H/2+cue.y;
  if(contact){
    threat.copy(contact).project(camera);
    if(abs(threat.z)<1&&abs(threat.x*W/2-cue.x)<44*scale&&abs(threat.y*H/2+cue.y)<60*scale)return;
  }
  c.save();c.translate(x,y);
  const a=max(10,scale*14);
  c.beginPath();
  if(cue.angle!==null){
    c.rotate(cue.angle);
    for(const d of [0,-.65*a]){
      c.moveTo(d-.57*a,-.65*a);c.lineTo(d+.13*a,0);c.lineTo(d-.57*a,.65*a);
    }
  }else{
    for(const side of [0,Math.PI]){
      const start=side-.92;
      c.moveTo(a*Math.cos(start),a*Math.sin(start));c.arc(0,0,a,start,side+.92);
      const sign=side?-1:1;
      c.moveTo(a*sign,0);c.lineTo(a*sign*1.53,0);
    }
  }
  c.strokeStyle='#031619ce';c.lineWidth=3.4;c.stroke();
  c.strokeStyle=cyan;c.lineWidth=1.75;c.stroke();
  c.restore();
}

// In the last few metres the bearing to a point directly beneath the
// receiver can swing through 180 degrees. Replace it with a fly-to dot.
// The dot moves toward the correction the pilot needs to make.
function director(c,x,y,a,r){
  const dx=clamp(r.dx/15,-1,1),dy=clamp(r.dy/10,-1,1);
  c.strokeStyle='#b6dce980';c.lineWidth=1;
  c.beginPath();c.moveTo(x-a,y);c.lineTo(x+a,y);c.moveTo(x,y-a);c.lineTo(x,y+a);
  c.stroke();c.strokeRect(x-a*.26,y-a*.26,a*.52,a*.52);
  c.fillStyle=abs(dx)<.26&&abs(dy)<.26?green:cyan;
  c.beginPath();c.arc(x+dx*a,y-dy*a,max(2.2,a*.2),0,Math.PI*2);c.fill();
}

export function drawTankerGuide(c,W,H,f,r,camera,{cockpit,bounds,scale,readability,contact,headingY,headingTape}){
  const t=r.target,phase=r.phase,compact=H<530||W<730;
  const connected=phase==='connected'||phase==='complete',color=connected?green:cyan;
  const range=r.distance??f.pos.distanceTo(t.pos);
  const close=range<150||phase==='joining'||phase==='deploying'||connected;
  const align=close&&!connected&&Number.isFinite(r.dx)&&Number.isFinite(r.dy);
  const portrait=bounds&&W<=H;
  const gutter=bounds&&!portrait?max(bounds.left+min(.27*W,320),bounds.right+bounds.nav)+7:12;
  const mid=W/2,span=W-2*gutter;
  // At narrow landscape sizes, the radio and fuel widget occupy opposite
  // sides of the screen. Drop below them if there is no centre channel.
  const stacked=span<186;
  const size=round((compact?12:max(13,16*scale))*(readability===2?1.1:1));
  const width=round(min(stacked?W*.55:span,26*size));
  const height=size*2+10;
  const x=round(mid-width/2),right=x+width;
  const top=round(cockpit?(portrait?bounds.top+bounds.bar+72:bounds?.top??max(10,H*.021)):
    headingY+(headingTape?27:17));
  const y=stacked?max(top,(bounds?.top??0)+(bounds?.bar??0)*2+12):top;
  c.save();
  if(!close)flyTo(c,W,H,f,r,camera,scale,contact,y+height);
  const inset=align?height:0,left=x+8+inset,room=width-16-inset;
  c.fillStyle=readability?'#020a10':'#061721cc';
  c.beginPath();c.moveTo(x,y);c.lineTo(right,y);c.lineTo(right,y+height-7);
  c.lineTo(right-7,y+height);c.lineTo(x,y+height);c.closePath();c.fill();
  c.fillStyle=color;c.fillRect(x,y,2,height);
  if(align)director(c,x+height*.55,y+height/2,height*.32,r);
  const bearing=close?t.heading:Math.atan2(r.mark.x-f.pos.x,f.pos.z-r.mark.z);
  const distance=range<1000?round(range)+' M':(range/NM).toFixed(1)+' NM';
  const altitude=round(t.pos.y*FT)+' FT',speed=round(t.ias)+' KT';
  const course=headingText(bearing)+'°';
  const label=room<221?t.name.toUpperCase().replace('ATLAS ','A'):t.name.toUpperCase();
  const heading=close?'HDG '+course:course+'  '+distance;
  c.textAlign='left';c.textBaseline='middle';c.font='600 '+size+'px Cond,sans-serif';
  c.fillStyle=color;
  c.fillText(label+'   '+altitude+'   '+speed,left,y+size*.5+3,room*.63);
  c.textAlign='right';
  c.fillText(heading,right-8,y+size*.5+3,room*.35);
  const fuel=phase==='complete'?1:clamp(f.fuel/max(1,f.fuelCapacity||1));
  const command=r.command||'Join from behind';
  const commandY=y+size*1.5+5;
  c.textAlign='left';c.fillStyle='#f4fbff';
  c.fillText(command,left,commandY,room*(connected?.63:1));
  if(connected){
    c.fillStyle=green;c.textAlign='right';
    c.fillText('+'+round(r.delivered||0)+' KG   '+Math.floor(100*fuel)+'%',right-8,commandY,room*.35);
  }
  if(connected||phase==='deploying'){
    c.fillStyle='#c1dced45';c.fillRect(x+2,y+height-2,width-10,2);
    c.fillStyle=color;c.fillRect(x+2,y+height-2,(width-10)*(connected?fuel:clamp(t.boom)),2);
  }
  c.restore();
}
