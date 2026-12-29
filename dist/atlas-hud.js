import {clamp,position,FT,NM,RAD} from './flight.js';
import {waypoint,waypointCue} from './navigation.js';

const {min,max,round,abs,sin,cos,atan2,PI}=Math;
const ray=position(),threat=position();
const cyan='#81edff',green='#90ffc0',amber='#ffb967',white='#f3fbff';
const wrap=a=>atan2(sin(a),cos(a));

export function activeTanker(f,m){
  const r=m.refueling;
  return r?.target&&r.mark&&r.mark===waypoint(f)?r:null;
}

// A fly-to command, in aircraft axes. Reduce the closure target as the
// receiver approaches the capture box. The match test is in true airspeed,
// while the numeric readout is the tanker’s indicated speed in knots.
export function tankerDirector(f,r,input={},touch=false){
  const t=r.target,range=r.distance??f.pos.distanceTo(t.pos);
  const dx=r.dx||0,dy=r.dy||0,dz=r.dz??range;
  const angle=wrap(t.heading-f.heading);
  const behind=dz>=-4&&abs(angle)<.37;
  const near=range<450&&behind;
  const docked=r.phase==='connected'||r.phase==='complete';
  const automatic=docked||r.assist||r.phase==='joining'||r.phase==='deploying';
  const relX=r.mark.x-f.pos.x,relZ=r.mark.z-f.pos.z;
  const turn=wrap(atan2(relX,-relZ)-f.heading);
  const elevation=atan2(r.mark.y-f.pos.y,max(1,Math.hypot(relX,relZ)));
  const approach=clamp((range-185)/265);
  // Do not ask the pilot to chase a bearing that flips when passing the
  // boom. In formation the target becomes the receptacle in tanker space.
  let x=clamp(turn/.38,-1,1),y=clamp((elevation-f.elevation)/.19,-1,1);
  if(near||automatic){
    const lateral=dx/47+angle*1.9,vertical=dy/39-f.elevation*2;
    x=near&&!automatic?x*approach+lateral*(1-approach):dx/7;
    y=near&&!automatic?y*approach+vertical*(1-approach):dy/5;
  }
  const needTurn=!behind&&range<1500;
  if(needTurn&&!automatic){
    // A rear join cannot be flown straight at a crossing tanker.
    x=Math.sign(abs(angle)>.37?angle:turn)||1;
  }
  const match=clamp((dz-205)*.043,0,65);
  const closure=needTurn?0:range>1600?clamp((range-300)*.032,20,75):match;
  const diff=r.delta??(f.speed-(t.speed??f.speed));
  const error=diff-closure;
  const tolerance=clamp(8.5+max(0,dz-235)*.007,8.5,22);
  const aligned=abs(dx)<=42&&abs(dy)<=36&&dz>=-4&&dz<=235&&
    abs(angle)<.28&&abs(f.elevation)<.16&&abs(wrap(f.bank-(t.bank||0)))<.62;
  const pad=input.gamepad;
  const key=(k,p,touchKey)=>pad?p:touch?touchKey:k;
  let action='',cap='',direction=0;
  if(docked)action=r.phase==='complete'?'FULL':'FUEL';
  else if(automatic)action=r.phase==='deploying'?'BOOM':'JOIN';
  else if(f.gear>.1||f.gearTarget){action='GEAR UP';cap=key(input.gearKey||'G','B','Gear')}
  else if(r.wait>0)action='RESET';
  else if(needTurn)action='REJOIN';
  else if(input.burner||f.burner>.1){action='A/B OFF';cap=key('Shift','RT','A/B')}
  else if(error>tolerance){action='BRAKE';cap=key('B','LT','Brake');direction=-1}
  else if(error< -tolerance){action='POWER';cap=key('W','D-pad ↑','+');direction=1}
  else if(near&&abs(wrap(f.bank-(t.bank||0)))>.61)action='LEVEL';
  else if(input.throttle||input.brake||input.level||abs(input.pitch)>.28||abs(input.roll)>.28||abs(input.yaw)>.28)
    action='RELEASE';
  else action=aligned?'HOLD':'STEADY';
  return {range,turn,near,x:clamp(x,-1,1),y:clamp(y,-1,1),automatic,docked,aligned,action,cap,
    direction,offset:clamp(error/(5*tolerance),-1,1),bank:wrap(f.bank-(t.bank||0))};
}

function stroke(c,col,width=1.75){
  c.strokeStyle='#001017c9';c.lineWidth=width+2;c.stroke();
  c.strokeStyle=col;c.lineWidth=width;c.stroke();
}
function chevrons(c,x,y,angle,a,color){
  c.save();c.translate(x,y);c.rotate(angle);c.beginPath();
  for(const k of [0,-.83*a]){
    c.moveTo(k-.63*a,-.78*a);c.lineTo(k+.13*a,0);c.lineTo(k-.63*a,.78*a);
  }
  stroke(c,color,2);c.restore();
}

// Project the predicted join point with the real camera, including freelook.
// The open gate is separate from the small, body-relative steering display.
function flyTo(c,W,H,r,camera,d,scale,contact,top){
  ray.copy(r.mark).applyMatrix4(camera.matrixWorldInverse);
  const focal=H/(2*Math.tan(camera.fov*RAD/2));
  const cue=waypointCue(ray,d.turn,focal,W*.26,min(.19*H,max(10,H/2-top-20)));
  const x=W/2+cue.x,y=H/2+cue.y;
  if(contact){
    threat.copy(contact).project(camera);
    if(abs(threat.z)<1&&abs(threat.x*W/2-cue.x)<44*scale&&abs(threat.y*H/2+cue.y)<60*scale)return;
  }
  const a=max(11,scale*17);
  if(cue.angle!==null){chevrons(c,x,y,cue.angle,a*.77,cyan);return}
  c.beginPath();
  for(const i of [-1,1]){
    c.moveTo(x+i*1.5*a,y);c.lineTo(x+i*a,y);
    c.moveTo(x+i*a*.75,y-a*.62);c.lineTo(x+i*a,y-a*.62);c.lineTo(x+i*a,y+a*.62);c.lineTo(x+i*a*.75,y+a*.62);
  }
  stroke(c,cyan);
}

function director(c,x,y,a,d){
  // Move the small aircraft toward the diamond. When both are aligned the
  // wing line and diamond turn green. Pointers show the required correction.
  const u=d.x*a,v=-d.y*a;
  const steady=d.aligned||d.automatic,color=steady?green:cyan;
  c.save();c.translate(x,y);
  c.strokeStyle='#b0d8e34f';c.lineWidth=1;c.beginPath();
  c.moveTo(-a,0);c.lineTo(a,0);c.moveTo(0,-a);c.lineTo(0,a);c.stroke();
  if(!d.docked){
    const b=a*.24;
    c.beginPath();c.moveTo(u-b,v);c.lineTo(u,v-b);c.lineTo(u+b,v);c.lineTo(u,v+b);c.closePath();
    c.fillStyle=color;c.fill();
    if(abs(d.x)>.44)chevrons(c,Math.sign(u)*(a+4),0,u<0?PI:0,a*.26,cyan);
    if(abs(d.y)>.44)chevrons(c,0,Math.sign(v)*(a+4),v<0?-PI/2:PI/2,a*.26,cyan);
  }
  c.rotate(clamp(d.bank,-1.35,1.35));c.beginPath();
  c.moveTo(-a*.62,0);c.lineTo(-a*.23,0);c.lineTo(0,a*.18);c.lineTo(a*.23,0);c.lineTo(a*.62,0);
  c.moveTo(0,-a*.36);c.lineTo(0,-a*.13);
  stroke(c,steady?green:white,1.6);c.restore();
}

export function drawTankerGuide(c,W,H,f,r,camera,{cockpit,bounds,scale,readability,contact,headingY,headingTape,input={},touch=!!bounds}){
  const t=r.target,d=tankerDirector(f,r,input,touch);
  const color=d.docked||d.automatic||d.action==='HOLD'?green:d.action==='BRAKE'||d.action==='RESET'?amber:cyan;
  const compact=H<550||W<730,portrait=bounds&&W<=H;
  const gutter=bounds&&!portrait?max(bounds.left+min(.27*W,320),bounds.right+bounds.nav)+7:12;
  const span=W-2*gutter,stacked=span<185;
  const size=round((compact?12:max(13,15*scale))*(readability===2?1.12:1));
  const width=round(min(stacked?W*.59:span,size*22));
  const height=round(size*(compact?3.35:3.8));
  const top=round(cockpit?(portrait?bounds.top+bounds.bar+72:bounds?.top??max(10,H*.021)):
    headingY+(headingTape?29:18));
  const y=stacked?max(top,(bounds?.top??0)+(bounds?.bar??0)+10):top;
  const x=round((W-width)/2),left=x+height+6,right=x+width-9;
  const room=right-left,narrow=room<162;
  c.save();c.lineJoin='round';c.lineCap='round';
  if(!d.near&&!d.automatic)flyTo(c,W,H,r,camera,d,scale,contact,y+height);
  c.fillStyle=readability?'#020a10':'#061721df';
  c.beginPath();c.moveTo(x,y);c.lineTo(x+width,y);c.lineTo(x+width,y+height-7);
  c.lineTo(x+width-7,y+height);c.lineTo(x,y+height);c.closePath();c.fill();
  c.fillStyle=color;c.fillRect(x,y,2,height);
  c.fillStyle='#b1d5e42e';c.fillRect(left-5,y+4,1,height-8);
  director(c,x+height/2+2,y+height/2,height*.32,d);
  function label(value,px,py,col,maxWidth,align='left',factor=1){
    c.font='600 '+round(size*factor)+'px Cond,sans-serif';c.textAlign=align;
    c.textBaseline='middle';c.fillStyle=col;c.fillText(value,px,py,maxWidth);
  }
  const distance=d.range<1000?round(d.range)+' M':(d.range/NM).toFixed(1)+' NM';
  const upper=y+height*.24,lower=y+height*.73;
  label(t.name.toUpperCase()+'   '+distance,left+2,upper,cyan,room*.54);
  const fuel=r.phase==='complete'?1:clamp(f.fuel/max(1,f.fuelCapacity||1));
  const altitude=round(t.pos.y*FT)+' FT',speed=round(t.ias)+' KT';
  label(d.docked?'+'+round(r.delivered||0)+' KG':narrow?speed:altitude+'   '+speed,right,upper,white,room*.44,'right',.93);
  const split=left+room*.47;
  // Touch buttons often share their name with the action. Show it once.
  const cap=touch&&!input.gamepad&&d.action.startsWith(d.cap.toUpperCase())?'':d.cap;
  const keyWidth=cap?min(room*.21,max(size*1.4,size*(cap.length*.51+.47))):0;
  if(cap){
    c.fillStyle='#e6f6fb26';c.fillRect(left+2,lower-size*.63,keyWidth,size*1.22);
    c.strokeStyle=color;c.lineWidth=1;c.strokeRect(left+2,lower-size*.63,keyWidth,size*1.22);
    label(cap,left+5,lower,white,keyWidth-5,'left',.87);
  }
  label(d.action,left+keyWidth+(cap?8:2),lower,color,split-left-keyWidth-10);
  if(d.docked||d.automatic){
    const value=d.docked?fuel:r.phase==='deploying'?clamp(t.boom):clamp(1-abs(r.dz??d.range)/235);
    const w=room*.48-(d.docked?size*2.5:0);
    c.fillStyle='#beeeee4d';c.fillRect(split,lower-2,w,4);
    c.fillStyle=green;c.fillRect(split,lower-2,w*value,4);
    if(d.docked)label(Math.floor(100*fuel)+'%',right,lower,green,size*2.65,'right');
  }else{
    // Throttle moves the white index towards the green window. The
    // chevrons always point back towards it, independent of bank angle.
    const axis=split+(right-split)*.5,span=(right-split)*.37;
    c.fillStyle='#abcadf65';c.fillRect(axis-span,lower-1,2*span,2);
    c.fillStyle='#84ffb77d';c.fillRect(axis-span*.2,lower-size*.38,span*.4,size*.76);
    c.fillStyle=white;c.fillRect(round(axis+span*d.offset)-1,lower-size*.51,2,size);
    if(d.direction){
      // Place the arrows behind the moving index. The green zone remains
      // visible even when only a very small correction is needed.
      const index=axis+span*d.offset;
      chevrons(c,index-4*d.direction,lower,d.direction>0?0:PI,min(size*.44,room*.03),color);
    }
    else if(d.action==='LEVEL')chevrons(c,axis,lower,d.bank>0?PI:0,size*.45,white);
  }
  c.restore();
}
