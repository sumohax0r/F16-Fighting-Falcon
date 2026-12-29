import {clamp,FT,KTS,headingText} from './flight.js';
import {descentTime,rescueSurface} from './rescue.js';
import {drawControlHint} from './control-hint.js';

const {min,max,round,abs,sin,cos,PI}=Math;
const white='#f1f8ff',muted='#c5d8e5',green='#96ffc9',gold='#ffcc68',red='#ff937b';
const hazards={water:'Water',slope:'Steep slope',tree:'Trees',structure:'Structure'};
const scans=new WeakMap();

// Project the current glide into a fan of possible headings. The centre cell
// follows actual drift. Recheck the surface at the revised touchdown range
// so a slope or an intervening ridge can cut the approach short.
function survey(r,ground){
  let scan=scans.get(r);
  if(scan&&r.time>=scan.at&&r.time-scan.at<.14&&abs(r.heading-scan.heading)<.12)return scan;
  const {pos,vel}=r;
  const speed=Math.hypot(vel.x,vel.z),sink=r.sink;
  const course=speed>.5?Math.atan2(vel.x,-vel.z):r.heading;
  const reach=speed*descentTime(r.agl,sink);
  const below=rescueSurface(pos.x,pos.z,ground);
  const sectors=[];
  for(let i=-4;i<=4;i++){
    const angle=course+i*PI/8,dx=sin(angle),dz=-cos(angle);
    let d=reach;
    // One intermediate elevation sample is sufficient for this advisory.
    const ridge=max(0,ground(pos.x+dx*d*.5,pos.z+dz*d*.5));
    if(speed*descentTime(max(0,pos.y-ridge),sink)<d*.5)d*=.5;
    let site=rescueSurface(pos.x+dx*d,pos.z+dz*d,ground);
    const revised=speed*descentTime(max(0,pos.y-site.y),sink);
    if(abs(d-revised)>2&&site.hazard!=='tree'&&site.hazard!=='structure'){
      d=clamp(revised,d*.55,d*1.4);
      site=rescueSurface(pos.x+dx*d,pos.z+dz*d,ground);
    }
    sectors.push(site.hazard);
  }
  // Prefer a wider opening over an isolated gap in the tree line.
  let best=-1,cost=Infinity;
  for(let i=0;i<sectors.length;i++)if(!sectors[i]){
    const isolated=sectors[i-1]!==''&&sectors[i+1]!=='';
    const score=abs(i-4)+(isolated?1.1:0);
    if(score<cost){best=i;cost=score}
  }
  scan={at:r.time,heading:r.heading,below:below.hazard,sectors,best};
  scans.set(r,scan);
  return scan;
}

// Canvas coordinates are CSS pixels, matching the stick and pause button.
export function drawRescueHud(c,W,H,f,m,u,touch,ground){
  const r=m.rescue;
  if(!r||W<1||H<1)return;
  const active=r.status==='descending',safe=r.status==='safe',cut=r.status==='cut';
  const open=r.deploy>=1,free=!!r.freefall&&!open,low=r.agl<24;
  const bounds=touch&&u.bounds;
  const margin=clamp(min(W,H)*.033,10,40);
  const left=max(margin,bounds?.left||0),right=max(margin,bounds?.right||0);
  const top=max(margin,bounds?.top||0),bottom=max(margin,bounds?.bottom||0);
  const space=max(1,W-left-right);
  const scale=min(clamp(min(W/1220,H/780),.82,1.5),space/300);
  const color=active?(open?green:gold):safe?green:cut?gold:red;
  c.save();
  c.textAlign='left';c.textBaseline='middle';c.lineJoin='round';c.lineCap='round';
  function label(text,x,y,size,fill,width,font='Cond'){
    c.font=(font==='Mono'?'500 ':'700 ')+size+'px '+font+',sans-serif';
    c.fillStyle=fill;c.fillText(text,x,y,width);
  }
  function panel(x,y,w,h,accent){
    c.save();c.translate(round(x),round(y));c.scale(scale,scale);
    c.beginPath();c.moveTo(0,0);c.lineTo(w,0);c.lineTo(w,h-12);
    c.lineTo(w-12,h);c.lineTo(0,h);c.closePath();
    c.fillStyle='#061623e0';c.fill();c.fillStyle=accent;c.fillRect(0,0,3,h);
  }
  if(active){
    const scan=open?survey(r,ground):null;
    panel(left,top,222,open||free?108:86,color);
    c.lineWidth=1.8;c.strokeStyle=color;
    c.beginPath();
    if(free){
      for(const y of [15,23]){
        c.moveTo(15,y);c.lineTo(24,y+8);c.lineTo(33,y);
      }
      c.stroke();
    }else{
      c.arc(24,23,10,PI,2*PI);
      c.lineTo(24,34);c.lineTo(14,23);c.lineTo(34,23);
      c.moveTo(24,13);c.quadraticCurveTo(17,20,24,34);c.quadraticCurveTo(31,20,24,13);c.stroke();
    }
    const brake=round(clamp(r.brake||0)*100);
    const style=r.flare>.1?'SPREAD':r.dive>.1?'DIVE':'TRACK';
    label(free?'FREEFALL  /  '+style:!open?r.deploy?'DEPLOYING':'EJECT':brake?'AIRBRAKE  '+brake+'%':'CANOPY OPEN',46,23,16,color,164,'Raj');
    label(round(max(0,r.agl)*FT)+' FT AGL',13,49,26,white,132);
    label(headingText(r.heading)+'°',157,49,17,muted,55,'Mono');
    const under=scan?.below;
    if(open||free){
      const speed=round(Math.hypot(r.vel.x,r.vel.z)*KTS),sink=round(max(0,-r.vel.y)*FT);
      label(speed+' KT   ·   ↓ '+sink+' FT/S',14,72,15,white,194,'Mono');
    }
    label(free?'Automatic chute armed':under?hazards[under]+' below':'Land on clear, level ground',14,open||free?94:71,16,under?gold:muted,194);
    c.restore();
    // The guidance stays aligned with the two 54 px holds, which stack
    // beside the stick on compact phones. Both phases use the same row.
    const width=294,controls=touch&&W<500?122:62;
    function steering(){
      const hint=(x,w,label,...keys)=>drawControlHint(c,x,free?43:70,w,15,label,...keys);
      if(touch&&!u.gamepad){
        hint(14,103,free?'Stick to steer':'Turn with stick');
        hint(121,70,'Up dives');
        hint(195,88,free?'Down slows':'Down brakes');
      }else if(u.gamepad){
        hint(14,119,'Turn','Left stick');
        hint(137,62,'Dive','Up');
        hint(203,80,free?'Slow':'Brake','Down');
      }else{
        hint(14,92,'Turn','←','→');
        hint(116,69,'Dive','↑');
        hint(197,82,free?'Slow':'Brake','↓');
      }
    }
    if(free){
      panel(W-right-width*scale,H-bottom-controls-62*scale,width,62,gold);
      label('Steer toward clear ground',14,17,19,white,width-26);
      steering();
      c.restore();
    }
    if(scan){
      const {sectors,best}=scan;
      const hazard=sectors[4];
      const bank=abs(r.bank)>.5;
      const fast=r.sink>7||Math.hypot(r.vel.x,r.vel.z)>16;
      let cue='Open ground ahead',tone=green;
      if(hazard){
        tone=red;
        const steer=best<0?'Find a clearing':best<4?'Turn left':'Turn right';
        cue=hazards[hazard]+' ahead  ·  '+(best<0&&hazard==='water'?'Find shore':steer);
      }else if(low&&(bank||fast)){
        tone=gold;cue=bank?'Level the canopy':'Brake for landing';
      }else if(low)cue='Hold steady for landing';
      const height=88;
      panel(W-right-width*scale,H-bottom-controls-height*scale,width,height,tone);
      label(cue,14,18,21,tone,width-28);
      for(let i=0;i<9;i++){
        c.fillStyle=sectors[i]?red:green;
        c.globalAlpha=i===4?1:.64;
        c.fillRect(14+30*i,38,26,i===4?8:5);
      }
      c.globalAlpha=1;
      // White index marks current track. A chevron marks a possible turn.
      const x=14+4*30+13;
      c.fillStyle=white;
      c.beginPath();c.moveTo(x-5,30);c.lineTo(x+5,30);c.lineTo(x,36);c.fill();
      if(hazard&&best>=0){
        const mark=27+30*best;
        c.strokeStyle=green;c.lineWidth=2;
        c.beginPath();c.moveTo(mark-5,54);c.lineTo(mark,49);c.lineTo(mark+5,54);c.stroke();
      }
      steering();
      c.restore();
    }
    if(u.drag){
      const {x,y,dx,dy,radius}=u.drag;
      c.strokeStyle='#f3fbffbd';c.lineWidth=1.5;
      c.beginPath();c.arc(x,y,radius,0,2*PI);c.stroke();
      c.fillStyle=white;c.beginPath();c.arc(x+dx*radius,y+dy*radius,5,0,2*PI);c.fill();
    }
  }else{
    const width=300;
    panel(W-right-width*scale,H-bottom-(m.online?108:80)*scale,width,m.online?108:80,color);
    if(safe){
      const pulse=(r.elapsed||0)%1;
      c.fillStyle=color;c.beginPath();c.arc(24,25,3,0,2*PI);c.fill();
      c.globalAlpha=1-pulse;c.strokeStyle=color;c.lineWidth=2;
      c.beginPath();c.arc(24,25,5+10*pulse,0,2*PI);c.stroke();c.globalAlpha=1;
    }
    label(safe?'BEACON ACTIVE':cut?(r.deploy<1?'RECOVERY SKIPPED':'CHUTE CUT'):'PILOT LOST',safe?46:15,25,23,color,238);
    label(safe?'Safe landing  ·  Rescue signal sent':cut?'Recovery abandoned':r.reason||'Unsuccessful landing',15,56,17,white,width-30);
    if(m.online){
      const time=Number.isFinite(m.respawn)?' in '+Math.ceil(max(0,m.respawn))+' s':'';
      label('Return to '+(m.returnBase||'base')+time,15,85,18,muted,width-30);
    }
    c.restore();
  }
  c.restore();
}
