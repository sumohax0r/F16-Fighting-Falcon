import {clamp,damp,FT} from './flight.js';
import {drawControlHint} from './control-hint.js';

const {abs,atan2,cos,hypot,max,min,sin,sqrt,round,PI}=Math;
const signed=x=>clamp(x,-1,1);
const directors=new WeakMap();

// Switching back to the jet lets the pilot check the approach without
// disturbing the selected ground point. The run ends at the mission cue.
export function toggleStrikeView(m){
  const s=m.strike;
  if(!s?.optics)return false;
  s.pilotView=!s.pilotView;
  return true;
}

// The camera is stabilized along the initial run, including as the aircraft
// crosses overhead. Slew on the ground, in the same axes as the live image.
// Screen y is positive down regardless of the stick's pitch preference.
function slew(s,d,input,dt){
  const {aim,target,screenUp:r}=s;
  const x=input.slewX??0,y=(input.slewY??0)-(input.throttle||0);
  const length=max(1,hypot(x,y));
  const range=min(hypot(target.x-aim.x,target.z-aim.z),s.hatch?aim.distanceTo(s.hatch):Infinity);
  const rate=((s.refining?19:30)+89*clamp((range-20)/115))*(input.level?.36:1)/length;
  d.dx=damp(d.dx,x*rate,18,dt);
  d.dy=damp(d.dy,y*rate,18,dt);
  aim.x+=(-r.z*d.dx-r.x*d.dy)*dt;
  aim.z+=( r.x*d.dx-r.z*d.dy)*dt;
  // A finite search area keeps a lost target recoverable with the edge cue.
  const dx=aim.x-target.x,dz=aim.z-target.z,k=425/max(425,hypot(dx,dz));
  aim.x=target.x+dx*k;
  aim.z=target.z+dz*k;
  const wide=clamp((range-18)/152);
  const tight=s.refining?(s.plan?.kind==='ship'?162:99):252;
  s.span=damp(s.span??560,tight+(560-tight)*wide*wide*(3-2*wide),2.6,dt);
}

// Command the normal flight model with stick and lever inputs. The camera
// only slews the sensor, never the airframe or the bomb. Stop turning toward
// the aim area just before overflight to avoid chasing a point behind us.
export function strikeControls(f,m,input,dt,assist=false){
  const s=m.strike;
  if(!s?.optics||!s.target||!s.aim||!s.runIn||f.crashed||f.grounded||f.failure)return null;
  let d=directors.get(s);
  if(!d||d.aim!==s.aim){
    d={aim:s.aim,dx:0,dy:0,heading:f.heading,survey:-1,floor:0,stick:{}};
    directors.set(s,d);
    s.screenUp=s.runIn.clone();
    s.span=560;
  }
  // An oblique entry otherwise rolls the image sharply as the aircraft
  // crosses the initial run. Keep the horizon horizontal until the camera
  // looks steeply down, then return to a fixed axis before overflight.
  const along=(s.aim.x-f.pos.x)*s.runIn.x+(s.aim.z-f.pos.z)*s.runIn.z;
  const tilt=clamp(along/max(1,f.alt-s.aim.y)-.45);
  s.screenUp.subVectors(s.aim,f.pos).setY(0).normalize()
    .lerp(s.runIn,1-tilt*tilt*(3-2*tilt)).normalize();
  if(!s.pilotView&&s.review==null)slew(s,d,input,dt);
  else d.dx=d.dy=0;
  const x=s.target.x-f.pos.x,z=s.target.z-f.pos.z;
  const ahead=x*s.runIn.x+z*s.runIn.z;
  if(ahead>max(430,f.speed*2))d.heading=atan2(x,-z);
  const error=atan2(sin(d.heading-f.heading),cos(d.heading-f.heading));
  const bank=clamp(error*1.5,-.76,.76);
  const u=d.stick;
  u.roll=assist?bank/1.19:signed((bank-f.bank)*1.45-.16*f.roll);
  u.yaw=clamp(error*5.8-.3*f.bank,-.83,.83);
  // Preview the ground periodically rather than issuing dozens of samples
  // per frame. A late entry over a ridge takes priority over survey altitude.
  if(f.time>=d.survey){
    d.survey=f.time+.2;
    d.floor=180;
    if(f.alt<4400||s.altitude<4400)for(let t=1;t<=9;t++){
      const r=f.speed*t;
      d.floor=max(d.floor,f.ground(f.pos.x+r*f.forward.x,f.pos.z+r*f.forward.z)+190);
    }
  }
  const climb=clamp((max(d.floor,s.altitude)-f.alt)*.39,-48,55);
  const lift=9.81*clamp(f.speed/181,.57,1.25)*max(.55,f.response)*(1-.64*f.gear);
  const pull=lift*(climb>=f.climb?6.8:4.75);
  const loss=.137*u.yaw*f.speed*sin(f.bank);
  const load=9.81*(f.g*cos(f.bank)-cos(f.elevation));
  u.pitch=clamp((1.58*(climb-f.climb-.19*f.pitch*pull-.12*load)+loss)/pull,-.69,.76);
  const speed=max(s.speed,95/sqrt(max(.18,f.density)));
  const trim=(.32+.0000072*speed*speed)*(.82+.18*f.density);
  const difference=speed-f.speed;
  u.throttle=signed(3.5*(clamp(trim+difference*.045+.44*f.forward.y)-f.lever));
  u.burner=difference>20&&f.ias<510;
  u.brake=difference< -18&&f.ias<500;
  return u;
}

export function drawStrikeOptics(c,W,H,f,m,input,touch){
  const s=m.strike;
  if(!s?.optics||s.pilotView||!m.inset||!s.frame)return false;
  const {x,y,size}=m.inset,half=size*.5;
  const shot=s.frame,compact=size<380,ui=clamp(size/532,.68,1.42);
  const small=max(10,round(13*ui)),large=max(12,round(17*ui));
  const white='#effaf8',mint='#8af7bf',amber='#ffd280',ink='#041519';
  const locked=clamp(m.aim||0),tracked=locked>=.99;
  const launched=!!m.bomb,review=s.review!=null;
  const accent=review?s.hits?mint:amber:m.ready||launched&&tracked?mint:amber;
  const quarry=!!s.hatch;
  const tol=s.tolerance||20,near=hypot(s.aim.x-s.target.x,s.aim.z-s.target.z)<=tol||quarry&&s.aim.distanceTo(s.hatch)<=tol;
  const label=String(s.targetLabel||'Target').toUpperCase();
  const recording=launched&&(m.id===11&&s.impactIn<=10||quarry&&s.impactIn<=8);
  const status=review?s.hits?'TARGET DOWN':'MISSED':m.code==='FUSE'?'DELAYED FUSE':
    recording&&quarry?s.evidence>=1?'SAVED':'REC '+(Math.floor(s.evidence*60)/10).toFixed(1)+' / 6 s':
    recording?s.evidence>=1?'RECORDED':'RECORD '+Math.floor(clamp(s.evidence||0)*100)+'%':
    m.code==='LOST'?'LASER LOST':launched?m.id===10?'TRACK BRIDGE':'IN FLIGHT':s.queued?'QUEUED':m.ready?quarry?'CHECK PAINT':'RELEASE NOW':
    tracked?'TRACKING':near?'HOLD STEADY':'FIND '+label;
  const timer=launched?s.impactIn:s.releaseIn;
  const opens=timer-(s.window||0);
  const time=review?max(0,4-s.review).toFixed(1)+' s':!Number.isFinite(timer)?'—':
    launched?max(0,timer).toFixed(1)+' s':m.ready?quarry?'OPEN':'NOW':opens>0?opens.toFixed(1)+' s':
    timer< -(s.window||0)?'CLOSED':'OPEN';
  const bar=large+small+15*ui;
  const row=large+8,footer=2*row+4*ui,cue=half-footer;
  const countdown=!launched&&!review&&(m.ready||s.queued||opens>0&&opens<=4);
  const inHeader=countdown&&cue-10*ui-large*1.85<size*.19+4;
  c.save();
  c.fillStyle='#031018a1';
  c.fillRect(0,0,W,y);c.fillRect(0,y+size,W,H-y-size);
  c.fillRect(0,y,x,size);c.fillRect(x+size,y,W-x-size,size);
  c.translate(x+half,y+half);
  c.lineJoin='round';
  c.textBaseline='middle';
  const text=(t,a,b,font,color=white,align='left',limit=size)=>{
    c.textAlign=align;
    c.font=font===small?'500 '+small+'px Mono,monospace':'600 '+font+'px Cond,sans-serif';
    c.fillStyle=color;c.fillText(t,a,b,limit);
  };
  const line=(color,width=1)=>{
    c.strokeStyle=ink+'ba';c.lineWidth=width+1.8;c.stroke();
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const tick=(a,b,d,e)=>{c.moveTo(a,b);c.lineTo(d,e)};
  const pad=12*ui,left=-half+pad,top=-half+pad;
  // Keep the outer image clear for searching. All values face inwards,
  // even on short landscape screens with a thumb control on each side.
  c.fillStyle=ink+'de';
  c.fillRect(-half,-half,size,bar);
  c.fillRect(-half,cue,size,footer);
  c.strokeStyle=(m.ready?mint:'#bad8d3a8');c.lineWidth=m.ready?2:1;
  c.strokeRect(-half,-half,size,size);
  text(quarry?'AUTO  '+s.clock:'AUTOPILOT',left,top,small,mint);
  text(round(f.alt*FT)+' FT',-left,top,small,white,'right');
  const second=top+large+ui;
  if(!inHeader){
    text(String(s.weapon||'OPTICS').toUpperCase(),left,second,large,white,'left',half*.96);
    text(status,-left,second,large,accent,'right',half*.89);
  }
  if(!compact){
    text('EO  /  '+(shot.range/1000).toFixed(1)+' KM',0,top,small,white,'center');
    text(round(shot.span)+' M',0,second,small,'#acd5d7','center');
  }
  // A lead-in mark at the edge helps recover when sweeping off the image.
  // Inside the search area, leave identification to the live image until
  // the pilot has actually brought the object into the acquisition gate.
  const tx=shot.point.x*half,ty=-shot.point.y*half;
  const scale=max(1,abs(tx)/(half-pad*2),abs(ty)/((ty>0?cue:half-bar)-pad*2));
  if(!review&&scale>1&&!(quarry&&near)){
    const a=atan2(ty,tx);
    c.save();c.translate(tx/scale,ty/scale);c.rotate(a);
    c.beginPath();c.moveTo(-7*ui,-7*ui);c.lineTo(1,0);c.lineTo(-7*ui,7*ui);
    line(amber,2);c.restore();
  }else if(!quarry&&!review&&(near||locked>.1)){
    const r=clamp(tol*size/shot.span,15*ui,44*ui);
    c.beginPath();
    for(const i of [-1,1])for(const j of [-1,1]){
      c.moveTo(tx+i*r,ty+j*.6*r);c.lineTo(tx+i*r,ty+j*r);c.lineTo(tx+i*r*.6,ty+j*r);
    }
    line(accent,1.45*ui);
  }
  // The hollow amber circle is the game's predicted impact, projected
  // with exactly the exposure matrix used for the current sensor image.
  if(!launched&&!review&&shot.prediction&&abs(shot.impact.x)<.9&&abs(shot.impact.y)<1-((shot.impact.y<0?footer:bar)+13*ui)/half){
    const dx=shot.impact.x*half,dy=-shot.impact.y*half,r=9*ui;
    c.beginPath();c.arc(dx,dy,r,0,2*PI);
    tick(dx-r*1.6,dy,dx-r,dy);tick(dx+r*1.6,dy,dx+r,dy);
    line(m.ready?mint:amber,1.7*ui);
  }
  c.beginPath();
  for(const sign of [-1,1]){
    tick(sign*13*ui,0,sign*size*.22,0);
    tick(0,sign*13*ui,0,sign*size*.19);
    for(let i=1;i<=4;i++){
      const n=sign*(i*.034+.041)*size,arm=(i%2?2:4)*ui;
      tick(n,-arm,n,arm);tick(-arm,n,arm,n);
    }
  }
  line(white,1.2*ui);
  c.beginPath();c.arc(0,0,2.2*ui,0,2*PI);line(white,1.4*ui);
  if(locked>0){
    c.beginPath();c.arc(0,0,11*ui,-PI*.5,PI*(2*locked-.5));line(accent,2*ui);
  }
  // Release timing tape, independent of the frame rate of the video.
  c.fillStyle='#95b6b9';c.fillRect(-half,cue,size,1);
  if(!launched&&!review&&Number.isFinite(timer)){
    const marker=clamp(timer/6,-1,1)*half*.92;
    const window=half*.92*(s.window||0)/6;
    c.fillStyle=mint+'80';
    c.fillRect(-window,cue-2*ui,window*2,4*ui);
    c.fillStyle=m.ready?mint:amber;
    c.fillRect(marker-2*ui,cue-5*ui,4*ui,10*ui);
    c.fillStyle=white;c.fillRect(-ui,cue-7*ui,2*ui,12*ui);
  }
  // On short displays use the status row instead of covering the reticle.
  // Amber means prepare. Only a live firing solution gets a green cue.
  if(countdown){
    const ready=m.ready&&!s.queued;
    const cueText=s.queued?'QUEUED  ·  KEEP CENTERED':ready?quarry?'WINDOW OPEN · CHECK PAINT':'RELEASE NOW':
      s.override?'WAIT FOR GREEN  ·  '+opens.toFixed(1)+' s':s.canQueue?'QUEUE NOW  ·  '+opens.toFixed(1)+' s':
      (!near?'CENTER '+label:locked<1?'HOLD STEADY':'GET READY')+'  ·  '+opens.toFixed(1)+' s';
    const width=inHeader?size-2*pad:size*.78,height=inHeader?large+4:large*1.85;
    const cy=(inHeader?bar-half-1:cue-10*ui)-height*.5;
    c.fillStyle=ready?mint:amber;
    c.fillRect(-width*.5,cy-height*.5,width,height);
    text(cueText,0,cy,inHeader?large:round(large*1.28),ink,'center',width-14*ui);
  }
  // Keep the two control slots in the instrument footer, separate from
  // the timing tape and the right-aligned countdown at every HUD scale.
  const padActive=input?.gamepad,first=half-row*1.5,last=half-row*.5;
  const room=size-2*pad-small*(review?5.5:5);
  const hint=(y,label,...keys)=>drawControlHint(c,left,y,room,large,label,...keys);
  const action=!review&&!launched&&!s.queued&&(s.override||s.canQueue||m.ready);
  const guide=review?m.text:quarry&&recording&&s.evidence>=1?'KEEP GUIDING':
    s.queued?'Keep centered':action?'':
    quarry&&launched?'Hold white cross':recording?'Keep hatch centered':
    launched&&m.id===10?'Follow the ship':tracked?'Keep centered':'';
  if(guide)text(guide,left,first,large,white,'left',room);
  else if(action){
    if(touch&&!padActive)hint(first,s.override?'Override to drop early':'Tap Release');
    else hint(first,s.override?'Drop early':'Release',padActive?'View':'Space');
  }else if(padActive)hint(first,'Aim','Left stick');
  else if(touch)hint(first,'Drag to aim');
  else hint(first,room<110?'Aim':'or drag to aim','Arrows');
  if(quarry&&review)text(s.reviewStats,left,last,small,white,'left',room);
  else if(!padActive&&touch)hint(last,'Tap Pilot view');
  else hint(last,'Pilot view',padActive?'D-pad ←':'X');
  text(review?'HANDOVER':launched?'IMPACT':'RELEASE',-left,first,small,'#b0ccce','right');
  text(time,-left,last,large,m.ready?mint:timer<3&&!launched&&!review?amber:white,'right');
  c.restore();
  return true;
}
