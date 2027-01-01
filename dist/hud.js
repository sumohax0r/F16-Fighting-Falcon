import {sortieMissiles,sortieStatus,sortieWeapon,threatWarning} from './sortie-hud.js';
import {missileCue,drawSeeker} from './seeker.js';
import {clamp,DEG,RAD,FT,NM,rangeLabel,headingText,position} from './flight.js';
import {direction,gateStations,gateHalfWidth} from './pass.js';
import {miniMap} from './chart.js';
import {guidance,waypointCue} from './navigation.js';
import {aircraftStatus,powerBottom} from './aircraft-status.js';
import {activeTanker,drawTankerGuide} from './atlas-hud.js';
import {activeWeaponLabel,weaponLabel,weaponCode} from './payload.js';
import {baseTarget,battleWeapon,battleCue} from './battle-hud.js';
const {round,floor,sin,cos,abs,PI,min,max,tan}=Math;
const temp=position(),up=position(),right=position(),dir=position();
// While parked the heading slot is free in both views. Keep the three
// gauges tied to the actual aircraft, even if the pilot leaves early.
function groundService(c,W,H,stop,bounds,headingY,scale,readability){
  const portrait=bounds&&H>=W,landscape=bounds&&!portrait;
  const left=landscape?bounds.left+min(W*.28,320)+7:portrait?bounds.left+8:W*(H<=620?.34:.285);
  const right=landscape?W-bounds.right-bounds.nav-7:portrait?W-bounds.right-8:W-68;
  const width=floor(min(right-left,420*scale));
  const x=round(clamp((W-width)/2,left,right-width));
  const large=readability===2;
  const header=!bounds&&H>=560&&width>=290;
  const height=landscape?bounds.bar:header?round(69*scale):40;
  const y=landscape?bounds.top:portrait?round(headingY-height/2):
    max(4,round(min(H*.066-height/2,H*.15-height)));
  const size=round(min(height*.32,max(11,scale*14)*(large?1.16:1)));
  const gap=round(size*.78),cell=floor((width-gap*4)/3),stacked=cell<size*6;
  const line=max(2,round(size*.22)),bar=y+height-line-round(size*.4);
  const ink='#9fffb4',dim='#c2d6e5';
  c.save();
  c.fillStyle=readability?'#000':'#061721ed';
  c.beginPath();c.moveTo(x,y);c.lineTo(x+width,y);c.lineTo(x+width,y+height-6);
  c.lineTo(x+width-6,y+height);c.lineTo(x,y+height);c.fill();
  c.fillStyle=ink;c.fillRect(x,y,2,height);
  c.textBaseline='middle';
  function label(text,px,py,limit,size,color,align){
    c.font='600 '+size+'px Cond,sans-serif';
    c.textAlign=align;c.fillStyle=color;c.fillText(text,px,round(py),limit);
  }
  if(header){
    const row=y+height*.23;
    const seconds=Math.ceil(max(0,stop.duration-stop.elapsed)*10-1e-6)/10;
    label(stop.base==='carrier'?'DECK CREW':'GROUND CREW',x+gap,row,width*.5,size,ink,'left');
    label(seconds.toFixed(1)+' S LEFT',x+width-gap,row,width*.4,size,dim,'right');
  }
  function gauge(index,name,value,fraction,steps=1){
    const start=x+gap+index*(cell+gap),color=fraction>=1?ink:'#fff';
    const row=header?y+height*.62:(y+bar)/2;
    if(stacked){
      label(name,start+cell/2,y+(bar-y)*.27,cell,size,dim,'center');
      label(value,start+cell/2,y+(bar-y)*.72,cell,size+1,color,'center');
    }else{
      label(name,start,row,cell*.53,size,dim,'left');
      label(value,start+cell,row,cell*.44,size+2,color,'right');
    }
    c.fillStyle='#d2e6ff38';c.fillRect(start,bar,cell,line);
    c.fillStyle=ink;c.fillRect(start,bar,cell*clamp(fraction),line);
    // One notch per store when there is room for distinct segments.
    if(steps>1&&steps<=cell/5){
      c.fillStyle='#061721';
      for(let i=1;i<steps;i++)c.fillRect(start+round(cell*i/steps),bar,1,line);
    }
  }
  const percent=n=>(n>=1?100:min(99,round(100*clamp(n))))+'%';
  gauge(0,'FUEL',percent(stop.fuel),stop.fuel);
  gauge(1,'AMMO',stop.capacity?stop.ammo+'/'+stop.capacity:'—',stop.capacity?stop.ammo/stop.capacity:0,stop.capacity);
  gauge(2,'AIRFRAME',percent(stop.integrity),stop.integrity);
  c.restore();
}
// A screen-space control, independent of the helmet display or chase camera.
// Only mark the centre and travel limits while a drag is active.
function stickCue(c,{x,y,dx,dy,radius,dead}){
  const px=x+dx*radius,py=y+dy*radius;
  const ring=(a,b,r,start=0,end=2*PI)=>{
    c.moveTo(a+r*cos(start),b+r*sin(start));c.arc(a,b,r,start,end);
  };
  c.save();
  c.lineCap='round';
  c.beginPath();
  ring(x,y,dead||5);
  for(let i=0;i<4;i++)ring(x,y,radius,i*PI/2-.081,i*PI/2+.081);
  if(dx||dy){
    c.moveTo(x,y);c.lineTo(px,py);
    ring(px,py,5);
  }
  c.lineWidth=3;c.strokeStyle='#04162368';c.stroke();
  c.lineWidth=1.15;c.strokeStyle='#e4fff3b8';c.stroke();
  c.restore();
}
import {drawStrikeOptics} from './strike-optics.js';
export function drawHud(c,W,H,f,m,camera,w,view,orbit,input,hide,flash,touch,readability=0){
  c.clearRect(0,0,W,H);
  const cockpit=view===1,small=H<600||W<720;
  const scale=clamp(min(H/810,W/1280),.7,1.42);
  const S=n=>Math.round(n*scale);
  if(flash>.01){c.fillStyle='rgba(215,229,255,'+flash*.056+')';c.fillRect(0,0,W,H)}
  if(hide)return;
  if(drawStrikeOptics(c,W,H,f,m,input,touch))return;
  const actors=m.networkFrame?.actors,story=m.storyFlight;
  const lock=!f.grounded&&missileCue(m);
  const race=m.id===8||m.id===25;
  const status=touch?sortieStatus(m):story?.status,warning=f.grounded?m.warning:threatWarning(m);
  const contacts=story??(m.opposition?.run?m.opposition:null);
  const bounds=touch&&input.bounds,portrait=bounds&&H>=W;
  const serving=f.grounded&&m.parking?.active&&!f.crashed&&!m.rescue&&!m.ejectProgress&&!input.weaponCamera;
  const headingY=!bounds?(W<630?H*.176:max(31,H*.066)):portrait?
    max(bounds.top+bounds.bar+(m.radar||serving?98:82),min(H*.2,170)):max(bounds.top+bounds.bar*.5,H*.066);
  if(serving)groundService(c,W,H,m.parking,bounds,headingY,scale,readability);
  const tanker=serving?null:activeTanker(f,m);
  const showTanker=tanker&&!warning&&!m.incoming&&!m.rescue&&!f.crashed&&!input.weaponCamera;
  if(cockpit&&showTanker)drawTankerGuide(c,W,H,f,tanker,camera,{
    cockpit,input,touch,bounds:touch&&input.bounds,scale,readability,contact:m.target
  });
  const surface=cockpit&&!f.grounded&&m.sandbox&&!m.site?.disabled&&!m.site?.friendly&&m.site?.aim;
  if(cockpit&&!surface&&!actors&&!contacts&&!lock&&!m.foe&&!m.airTracks?.length){if(input.drag)stickCue(c,input.drag);return}
  c.save();
  const ink='#9fffb4',amber='#ffca57',danger='#ff7652';
  // A thin underprint keeps symbols legible over snow. Blurring every
  // tick, character and radar element forced a separate filter per draw.
  const edge=readability?'#000':'#03111bb0';
  const mid=W*.5;
  const safe=bounds?max(bounds.left,bounds.right):0;
  // The bottom corners hold the stick and throttle. In portrait, stores
  // sit beneath both thumbs so even centreline cues must clear the deck.
  // The keyboard/controller action sits 5% up and is 46px high. A short
  // window can otherwise put its Space / Fire button on top of team scores.
  const actionTop=!touch&&m.button?H*.95-46:H;
  const scoreY=min(H*.842,actionTop-14);
  const statusY=!bounds?min(H*.8,actionTop-14,m.sandbox&&!f.grounded?scoreY-17:H):
    portrait?H-bounds.stack-bounds.key-24:H-bounds.bottom-bounds.key-14;
  const radio=bounds&&m.transmission&&f.time<=(m.captionUntil??m.until);
  const font=max(13,S(17)),thick=clamp(scale*1.65,1.22,2.35);
  c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
  c.strokeStyle=c.fillStyle=ink;c.lineWidth=thick;
  const face=size=>'600 '+size+'px Cond,sans-serif';
  function measure(t,size){
    c.font=face(size);
    return c.measureText(t)?.width??t.length*size*.58;
  }
  function text(t,x,y,size=font,color=ink,align='center'){
    c.font=face(size);c.textAlign=align;
    x=round(x);y=round(y);
    c.strokeStyle=readability?'#000':'#03111bf2';c.lineWidth=max(2.5,size*(readability?.30:.21));
    c.strokeText(t,x,y);
    c.fillStyle=color;c.fillText(t,x,y);
  }
  function caption(t,x,y,size,color){
    if(readability===2)size=round(size*(small?1.15:1.3));
    const width=measure(t,size),fit=min(1,(W-24)/width);
    const half=width*fit/2+6;
    x=clamp(x,half,W-half);
    c.fillStyle=readability?'#000':'#03111bc9';
    c.fillRect(x-half,y-size/2-3,half*2,size+6);
    text(t,x,y,size*fit,color);
  }
  function path(coords,color=ink,line=thick){
    c.beginPath();
    for(let i=0;i<coords.length;i+=2)c.lineTo(round(coords[i])+.5,round(coords[i+1])+.5);
    c.strokeStyle=edge;c.lineWidth=line+1.48;c.stroke();
    c.strokeStyle=color;c.lineWidth=line;c.stroke();
  }
  function box(x,y,b,h,color=ink){
    c.strokeStyle=color;c.lineWidth=thick;c.fillStyle='#061a2778';
    c.fillRect(x-b/2,y-h/2,b,h);c.strokeRect(x-b/2,y-h/2,b,h);
  }
  function circle(x,y,r,col=ink){
    c.strokeStyle=col;c.lineWidth=thick;c.beginPath();c.arc(x,y,r,0,PI*2);c.stroke();
  }
  function screen(v){
    temp.copy(v).project(camera);
    return [(temp.x*.5+.5)*W,(.5-temp.y*.5)*H];
  }
  // The selected pilot already has a lock cue. Other aircraft get a small
  // ally chevron or hostile diamond. Keep names apart in tight formations.
  const base=baseTarget(m);
  const labels=[];
  const tracks=m.airTracks;
  const primary=tracks?.find(t=>t.selected);
  // The combiner is fixed to the nose. The helmet cue follows the view,
  // so a target stays identifiable through the canopy during freelook.
  if(lock){
    const [x,y]=screen(m.target);
    const r=max(10,S(14)),inFront=temp.z>=-1&&temp.z<=1;
    const onVisor=inFront&&x>safe+r&&x<W-safe-r&&y>H*.1&&y<H*.66;
    if(inFront&&(!cockpit||onVisor)){
      const half=max(37,S(54));
      for(const dy of [-1,0,1])labels.push({x,y:y+dy*max(18,S(21)),half});
    }
    if(cockpit){
      const color=m.ready?ink:amber;
      if(onVisor){
        // Don't paint over the physical reticle. A high-contrast pointer
        // and range stay visible even when the combiner is washed out.
        if(!camera.userData.seekerOnGlass)drawSeeker(c,x,y,r,m,color,ink);
        const h=y-r*1.65;
        path([x-r*.47,h-r*.34,x,h,x+r*.47,h-r*.34],color,2.7);
        const title=lock+'  '+rangeLabel(f.pos.distanceTo(m.target));
        const size=max(12,S(14));
        const line=y>H*.12+3*r?h-size-2:y+2.5*r;
        const w=measure(title,size)/2+6,cx=clamp(x,safe+w,W-safe-w);
        caption(title,cx,line,size,color);
        labels.push({x:cx,y:line,half:w});
      }else{
        temp.copy(m.target).applyMatrix4(camera.matrixWorldInverse);
        // Clip to the visible canopy rather than drawing through the
        // instruments. Aim the pointer using the current camera axes.
        const angle=temp.z>=0?(temp.x<0?PI:0):Math.atan2(-temp.y,temp.x);
        const vx=cos(angle),vy=sin(angle);
        const k=min((mid-safe-r*2)/max(.001,abs(vx)),H*(vy>0?.13:.35)/max(.001,abs(vy)));
        c.save();c.translate(mid+k*vx,H*.5+k*vy);c.rotate(angle);
        path([-r,-r*.68,0,0,-r,r*.68],color,2.8);c.restore();
      }
    }
  }
  function contactName(name,x,y,size,color){
    if(readability===2)size=round(size*1.15);
    const half=measure(name,size)/2+4;
    if(x<half||x>W-half)return;
    // Move above the velocity vector before attempting the second row.
    // Otherwise both rows can fall inside the glass's protected area.
    if(lock&&cockpit&&abs(x-mid)<H*.107+half&&y>H*.44&&y<H*.54)y=H*.44-size*.6;
    // A second row keeps short callsigns visible in a compact formation.
    for(let row=0;row<2;row++,y-=size+5){
      if(y<H*.12+size)return;
      if(labels.some(p=>abs(p.x-x)<p.half+half&&abs(p.y-y)<size+4))continue;
      labels.push({x,y,half});
      text(name,x,y,size,color);
      return;
    }
  }
  // Secondary locks retain their own progress. A hollow diamond indicates
  // the contact, a complete ring a lock, and a muted mark a shot in flight.
  function hostile(p,t){
    if(!p||p.distanceToSquared(camera.position)>20000**2)return;
    if(m.target&&(lock||!cockpit)&&(p===m.target||p.distanceToSquared(m.target)<1))return;
    const [x,y]=screen(p),r=max(6,S(8));
    if(!(temp.z>=-1&&temp.z<=1&&x>safe+r&&x<W-safe-r&&y>H*.12&&y<H*(cockpit?.66:.84)))return;
    const away=t?.away,progress=t?.lock||0;
    const color=away?'#cedce8':progress>=1?ink:progress>0?amber:danger;
    // The open centre stays on the airframe as the player looks around.
    path([x,y-r,x+r,y,x,y+r,x-r,y,x,y-r],color,1.9);
    if(!away&&progress>0){
      c.beginPath();c.arc(x,y,r*1.45,-PI*.5,PI*(2*progress-.5));
      c.strokeStyle=edge;c.lineWidth=3.8;c.stroke();
      c.strokeStyle=ink;c.lineWidth=2.1;c.stroke();
    }
    const label=away?'AWAY':progress>=1?'LOCK':t?.label?.slice(0,13);
    if(label)contactName(label,x,y-r*1.6-max(8,S(10)),max(12,S(13)),color);
  }
  if(tracks?.length){
    for(const t of tracks)hostile(t.pos,t);
  }else if(!actors&&m.foe)hostile(m.foe.pos);
  if(surface){
    const [x,y]=screen(surface),r=max(8,S(11));
    if(abs(temp.z)<=1&&x>safe+r&&x<W-safe-r&&y>H*.12&&y<H*.66){
      const chosen=!m.air&&!m.freeAim&&m.target;
      const color=chosen?(m.ready?ink:amber):danger;
      path([x-r,y-r*.6,x-r,y+r,x+r,y+r,x+r,y-r*.6],color,1.9);
      contactName((m.surfaceLabel||'SITE')+(chosen?'  '+rangeLabel(f.pos.distanceTo(surface)):''),
        x,y-r-max(8,S(10)),max(12,S(14)),color);
    }
  }
  let selected;
  if(actors&&m.playerId!=null&&m.team){
    const r=max(4,S(6));
    for(const actor of actors){
      if(actor.kind==='missile'||actor.kind==='tracer'||!actor.alive||actor.id===m.playerId)continue;
      if(!base&&actor.id===m.targetId&&m.target&&!f.grounded){selected=actor;continue}
      if(tracks?.some(t=>t.id===actor.id))continue;
      const p=right.fromArray(actor.pos),range=p.distanceToSquared(camera.position);
      if(range>20000**2)continue;
      const [x,y]=screen(p);
      if(temp.z>1||temp.z< -1||x<r||x>W-r||y<H*.12||y>H*(cockpit?.62:.86))continue;
      const ally=actor.team===m.team,col=ally?'#74eaff':'#ff866c';
      if(ally)path([x-r,y-r,x,y-2*r,x+r,y-r],col,1.8);
      else path([x,y-r,x+r,y,x,y+r,x-r,y,x,y-r],col,1.65);
      if(actor.name&&!small&&range<3600**2)
        contactName(actor.name.slice(0,13),x,y-r*2-S(10),max(12,S(13)),col);
    }
  }
  // Keep identification on the visor even when looking away from the glass.
  // Offset the symbols above the airframes so they never hide a close pass.
  if(contacts){
    const r=max(5,S(7));
    for(const actor of contacts.actors){
      if(actor.kind==='missile'||actor.kind==='tracer'||actor.hidden||actor.kind==='beacon'&&actor!==contacts.beacons?.[m.index])continue;
      if(actor.hostile&&tracks?.some(t=>t.pos===actor.pos||t.pos.distanceToSquared(actor.pos)<1))continue;
      const [x,y]=screen(actor.pos);
      if(!(temp.z>=-1&&temp.z<=1&&x>r&&x<W-r&&y>H*.15&&y<H*(cockpit?.62:.84)))continue;
      const color=actor.hostile?danger:'#74eaff';
      // A launcher's aim point is raised above its base. The target
      // readout already names it, just as for a selected aircraft.
      const selectedContact=m.target&&(actor.pos===m.target||
        actor.label===contacts.label&&(actor===contacts.seeker?.target||
          actor.pos.distanceToSquared(m.target)<=15**2));
      if(selectedContact&&lock)continue;
      let h=y-(selectedContact?max(32,S(42)):r*2.5);
      if(lock&&cockpit&&!actor.hostile&&abs(x-mid)<H*.107&&h>H*.44&&h<H*.54)
        h=y+r*2.5;
      if(actor.hostile)path([x,h-r,x+r,h,x,h+r,x-r,h,x,h-r],color,1.8);
      else path([x-r,h,x,h-r,x+r,h],color,2);
      if(actor.label&&h<y&&(!selectedContact||actor.label!==contacts.label)&&h>H*.16)
        contactName(actor.label,x,h-r-max(9,S(11)),max(12,S(14)),color);
    }
  }
  const timedGate=race&&m.target&&m.station!=null&&m.index<gateStations.length;
  if(timedGate){
    // Draw the lateral edges of the real gate, including its vertical
    // limit. Dissolve near the aircraft to keep the next turn visible.
    const s=gateStations[m.index],distance=s-m.station;
    const alongView=dir.set(0,0,-1).applyQuaternion(camera.quaternion);
    const gate=direction(s,right);
    if(distance>30&&distance<2300&&alongView.dot(gate)>.25){
      c.save();
      c.globalAlpha=clamp((distance-30)/200)*clamp((2300-distance)/680);
      for(const sign of [-1,1]){
        const edge=up.copy(m.target);
        edge.x+=gate.z*sign*gateHalfWidth;edge.z-=gate.x*sign*gateHalfWidth;
        const high=screen(edge.setY(m.target.y+89));
        const notch=screen(edge.setY(m.target.y));
        const low=screen(edge.setY(m.target.y-101));
        if(temp.z>1)continue;
        const len=clamp(13000/distance,6,16);
        path([...high,...low], '#ffc16e94',3);
        path([high[0]+sign*len,high[1],...high],amber,2);
        path([notch[0],notch[1]-len*.68,notch[0]+len*.65*sign,notch[1],notch[0],notch[1]+len*.68],amber,2.4);
      }
      c.restore();
    }
    if(story?.board&&distance>10){
      const [x,y]=screen(m.target),r=max(12,S(16)),color=m.ready?ink:amber;
      if(temp.z>=-1&&temp.z<=1&&x>0&&x<W&&y>0&&y<H){
        // A camera body and lens distinguish a timing board from a turn gate.
        path([x-r,y-r*.68,x-r*.5,y-r*.68,x-r*.3,y-r,x+r*.3,y-r,x+r*.5,y-r*.68,
          x+r,y-r*.68,x+r,y+r*.68,x-r,y+r*.68,x-r,y-r*.68],color,2);
        circle(x,y,r*.38,color);
        if(m.aim>0){
          c.beginPath();c.arc(x,y,r+7,-PI*.5,PI*(2*m.aim-.5));
          c.strokeStyle=ink;c.lineWidth=3;c.stroke();
        }
      }
    }
  }
  if(cockpit){
    c.restore();
    if(input.drag)stickCue(c,input.drag);
    return;
  }
  const onlineWeapon=battleWeapon(m);
  // Keep the centre clear of fixed instruments. The only central cues are
  // angular references and the flight vector or the next world-space gate.
  const compact=H<530||W<730;
  const hdeg=(360+f.heading*DEG)%360,degW=min(W*.00525,9*scale);
  const topWidth=min(W*.186,300*scale,bounds&&!portrait?
    mid-max(bounds.right+bounds.nav,bounds.left+min(W*.27,320))-17:W);
  const headingTape=!serving&&W>650&&topWidth>68;
  const headingBox=max(46,S(62));
  const nav=tanker||serving?null:guidance(f);
  const storyY=headingY+(headingTape||serving?max(35,S(36)):23)+(nav?max(17,S(20)):0);
  const warningY=status?max(H*.248,storyY+max(23,S(30))):
    portrait?max(H*.248,headingY+(headingTape||serving?42:30)):H*.248;
  if(headingTape){
    path([mid-topWidth,headingY+14,mid+topWidth,headingY+14],ink,1.3);
    for(let i=Math.ceil((hdeg-36)/2.5)*2.5;i<=hdeg+36;i+=2.5){
      const x=mid+degW*(i-hdeg),d=(i%360+360)%360;
      const inner=bounds&&d%10===0?headingBox*.5+font*.85:headingBox*.6;
      if(abs(x-mid)>topWidth||abs(x-mid)<inner)continue;
      path([x,headingY+14,x,headingY+(d%10===0?3:9)]);
      if(!(d%10))text(String(d).padStart(3,'0'),x,headingY-S(9),font);
    }
    path([mid-5,headingY+15,mid,headingY+22,mid+5,headingY+15]);
  }
  if(!serving){
    box(mid,headingY,headingBox,max(24,S(29)));
    text(headingText(f.heading),mid,headingY,max(16,S(21)));
  }
  const cyTape=compact?H*(bounds&&!portrait?.356:touch?.39:.415):H*.466;
  const rail=max(safe,compact?max(18,W*.03):max(39,W*.046));
  const pad=compact?max(10,W*.02):max(25,W*.028);
  function tape(side,val,inc,label,sub){
    const x=side<0?rail:W-rail;
    const bw=clamp(S(side<0?72:89),compact?47:61,105),bh=clamp(S(46),compact?31:40,58);
    const ticks=compact?H*(touch?.09:.121):H*.193;
    const dir=-side;
    c.save();c.translate(x,cyTape);
    if(W>526){
      path([0,-ticks,0,ticks]);
      for(let i=Math.round(val/inc)-10;i<=Math.round(val/inc)+10;i++){
        const y=(val/inc-i)*ticks/9;
        if(i<0||abs(y)>ticks||abs(y)<bh*.68||y>0&&y<bh*.5+max(24,S(29)))continue;
        c.globalAlpha=clamp((ticks-abs(y))/(ticks*.2),.24,1);
        path([0,y,dir*(i%2?5:11),y]);
        if(!compact&&!(i%2)&&abs(y)>bh*.6)
          text(String(i*inc),dir*16,y,max(12,S(16)),ink,side<0?'left':'right');
      }
    }
    c.globalAlpha=1;
    const x1=dir*11,x2=dir*(bw+11),v=(x1+x2)/2;
    const pts=[0,0,x1,-bh/2,x2,-bh/2,x2,bh/2,x1,bh/2,0,0];
    path(pts,ink,thick+ .3);c.fillStyle='#03181491';c.fill();c.stroke();
    text(String(round(val)),v,-bh*.13,max(18,S(26)));
    text(label,v,bh*.27,max(10,S(12)));
    if(bounds||!touch||H>356||side<0)text(sub,v,bh*.5+max(12,S(16)),max(11,S(14)));
    c.restore();
  }
  const lowLevel=m.id===5||race||m.id===21||m.id===6||m.id===7||m.id===18;
  const alt=round(f.alt*FT),rad=round(f.agl*FT);
  tape(-1,f.ias,10,'KT','M '+f.mach.toFixed(2));
  tape(1,lowLevel?rad:alt,lowLevel?50:100,lowLevel?'RALT':'FT',lowLevel?'MSL '+alt:'R '+rad);
  const rel=f.pos.clone().addScaledVector(f.forward,2000);
  const [cx,fy]=screen(rel);
  const mark=m.target?screen(m.target):null;
  const nearMark=(x,y,dist)=>mark&&Math.hypot(mark[0]-x,mark[1]-y)<dist;
  if(orbit<.6){
    c.save();
    c.globalAlpha=clamp(1-orbit*1.7);
    const span=min(.146*W,.247*H);
    const pitchBox=H*.135;
    const axisX=clamp(cx,mid-W*.12,mid+W*.12);
    c.beginPath();c.rect(axisX-span,fy-pitchBox,span*2,pitchBox*2);c.clip();
    const fov=H/(2*tan(camera.fov*RAD/2));
    dir.set(0,0,-1).applyQuaternion(camera.quaternion);
    up.set(0,1,0).applyQuaternion(camera.quaternion);
    right.set(1,0,0).applyQuaternion(camera.quaternion);
    const roll=Math.atan2(-right.y,up.y);
    const elevation=Math.asin(clamp(dir.y,-1,1));
    c.translate(mid,H/2);c.rotate(roll);
    // Centre the open gap on the projected flight path as the offset
    // camera banks. The horizon itself remains fixed to the world.
    const cr=cos(roll),sr=sin(roll);
    c.translate((axisX-mid)*cr+(fy-H/2)*sr,0);
    // Project the clip rectangle onto the rolled ladder's vertical axis.
    // Leave three em plus eight pixels for labels, hooks and stroke edges.
    const clipY=(fy-H/2)*cr-(axisX-mid)*sr;
    const clipReach=abs(cr)*pitchBox+abs(sr)*span+3*max(11,S(13))+8;
    for(let degree=-90;degree<=90;degree+=5){
      const diff=elevation-RAD*degree;
      if(abs(diff)>.44)continue;
      const y=fov*tan(diff);
      if(abs(y-clipY)>clipReach)continue;
      c.globalAlpha=clamp(1-1.7*orbit)*(degree===0?.88:.69);
      for(const sign of [-1,1]){
        const x1=sign*span*(degree===0?.22:.28),x2=sign*span*(degree===0?.94:.58);
        if(degree<0)c.setLineDash([5,4]);
        path([x1,y,x2,y,x2,y+(degree===0?0:Math.sign(degree)*S(4))]);
        c.setLineDash([]);
        if(degree!==0)text(String(degree),x2+sign*max(13,S(18)),y,max(11,S(13)));
      }
    }
    c.restore();
    c.save();c.globalAlpha=clamp(1-1.7*orbit);
    const r=max(6,S(9));
    if(nearMark(cx,fy,r*5)&&(!race||story?.board)){
      c.fillStyle=ink;c.beginPath();c.arc(cx,fy,2,0,PI*2);c.fill();
    }else{
      circle(cx,fy,r);path([cx-r*2.6,fy,cx-r,fy]);path([cx+r,fy,cx+r*2.6,fy]);path([cx,fy-r,cx,fy-r*1.9]);
    }
    c.restore();
  }
  if(!touch){
    const bottom=powerBottom(H),r=clamp(H*.108,40,116);
    c.save();
    miniMap(c,f,m,pad+r,bottom-r,r);c.restore();
    const width=clamp(W*.145,131,230);
    const power=f.burner>.1?'A/B':round(f.throttle*100)+'%';
    const y=bottom-S(29),barY=y+S(20),x=W-pad-width;
    text('THR',x,y,font,ink,'left');
    text(power,W-pad,y,max(15,S(19)),f.burner>.1?amber:ink,'right');
    c.fillStyle=edge;c.fillRect(x-1,barY-1,width,max(4,S(5))+2);
    for(let i=0;i<23;i++){
      c.fillStyle=i/23<f.throttle?(f.burner>.1?amber:ink):'#97ffbd42';
      c.fillRect(x+width*i/23,barY,width/23-2,max(4,S(5)));
    }
    text(f.g.toFixed(1)+' G',x,y-S(26),font,ink,'left');
    const rate=round(f.climb*FT*60/50)*50;
    text((rate>0?'+':'')+rate+' FPM',W-pad,y-S(26),font,ink,'right');
    const stores=sortieWeapon(m);
    if(stores||m.id===5||m.id===7||m.strike&&!story||m.sandbox||m.freeAim){
      const tx=x+2,ty=y-S(59);
      const air=stores?sortieMissiles(m):m.id===5||m.air||m.baseMode==='missile',ammo=m.loadout?.[air?'missiles':'bombs']??max(0,(m.id===5?4:2)-m.shots);
      const label=stores||onlineWeapon||(m.loadout?(m.sandbox?activeWeaponLabel:weaponLabel)(m.loadout,air):weaponCode(null,air)+' × '+ammo);
      path([tx,ty,tx+8,ty-3,tx+41,ty-3,tx+46,ty-7,tx+46,ty+7,tx+41,ty+3,tx+8,ty+3,tx,ty]);
      text(label,W-pad,ty,max(14,S(18)),ammo&&(!m.online||!m.cooldown)?ink:amber,'right');
    }
  }else{
    const x=rail+11+clamp(S(72),47,105)*.5;
    if(H>360)text('THR '+(f.burner>.1?'A/B':round(100*f.throttle)+'%'),x,cyTape+max(43,S(58)),font);
    else text(f.burner>.1?'A/B':round(100*f.throttle)+'%',x+63,cyTape,font);
  }
  if(m.inset){
    const {x,y,size}=m.inset;
    c.save();
    c.fillStyle='#04131edd';c.fillRect(x,y+size,size,21);
    text(m.code,x+5,y+size+10,12,m.ready?'#8dff96':ink,'left');
    if(size>115){
      const distance=f.pos.distanceTo(m.sensor);
      text(rangeLabel(distance),x+size-4,y+size+10,11,ink,'right');
    }
    c.restore();
  }
  const clearY=statusY-(radio?34:0);
  const bottomRow=bounds||actionTop<H;
  const below=bottomRow?min(.295*H,max(.06*H,clearY-H*.5-16)):.295*H;
  const above=portrait?clamp(H*.5-headingY-34,.06*H,.295*H):.295*H;
  const margin=bounds&&!portrait?min(.37*W,safe+bounds.columns+24):min(.29*W,rail+max(117,S(150)));
  function target(p,active){
    const delta=p.clone().sub(camera.position),ahead=delta.dot(dir.set(0,0,-1).applyQuaternion(camera.quaternion));
    let [x,y]=screen(p);
    if(!active&&nearMark(x,y,max(32,S(45))))return;
    const halfWidth=mid-margin;
    const far=abs(x-mid)>halfWidth||y-H*.5>below||H*.5-y>above||ahead<=0;
    if(far){
      if(!active)return;
      if(ahead<0){x=W-x;y=H-y}
      let ang=Math.atan2(y-H/2,x-mid);
      if(ahead<0 && abs(x-mid)<W*.02)ang=0;
      const reach=min(ang>0?below:above,.245*H);
      const r=min(halfWidth/abs(cos(ang)),reach/abs(sin(ang)));
      x=mid+r*cos(ang);y=H/2+r*sin(ang);
      c.save();c.translate(x,y);c.rotate(ang);
      path([-10,-9,3,0,-10,9],amber,3);c.restore();
    }else if(!active||!story?.board){
      const r=active?max(14,S(19)):max(7,S(9));
      if(active&&base){
        // Leave the predicted impact visible inside the objective outline.
        const h=r*1.2;
        path([x,y-h,x+h,y-h*.54,x+h,y+h*.54,x,y+h,x-h,y+h*.54,x-h,y-h*.54,x,y-h],m.ready?ink:amber,2);
      }else if(active&&lock){
        drawSeeker(c,x,y,r,m,m.ready?ink:amber,ink);
      }else if(active&&(story&&(m.button||m.aim||m.bomb||m.id===21&&m.index<2)||m.sandbox||m.id===3||m.id===5||m.id===7||m.id===6&&m.phase===1)){
        const green='#85ffad',col=m.ready||m.bomb||m.active&&m.aim>0?green:amber;
        if(m.id===5||m.id===3||m.air||sortieMissiles(m))path([x-r,y-r,x+r,y-r,x+r,y+r,x-r,y+r,x-r,y-r],col,1.8);
        else for(const s of [-1,1])for(const v of [-1,1])path([x+s*r*.5,y+v*r,x+s*r,y+v*r,x+s*r,y+v*r*.5],col,2.15);
        if(m.aim>.002){
          c.strokeStyle=green;c.lineWidth=3;
          c.beginPath();c.arc(x,y,r+6,-PI*.5,PI*(2*m.aim-.5));c.stroke();
        }
      }
      else path([x,y-r,x+r,y,x,y+r,x-r,y,x,y-r],active?amber:'#ffffffae',active?2.4:1.7);
    }
    if(active){
      const offset=lock?max(34,S(43)):max(28,S(36)),flip=bottomRow&&y+offset>clearY-12;
      if(lock){
        const name=story?.label||selected?.name?.slice(0,16)||primary?.label||'';
        const cue=lock+'  '+rangeLabel(f.pos.distanceTo(p));
        if(name&&!far&&!flip)caption(name,x,y-offset,max(12,S(14)),ink);
        caption((name&&(far||flip)?name+'  ':'')+cue,x,y+(flip?-offset:offset),max(13,S(16)),m.ready?ink:amber);
        return;
      }
      if(selected?.name&&!far&&!flip)text(selected.name.slice(0,16),x,y-offset,max(12,S(15)),danger);
      const phase=m.air&&(selected||m.foe)?.servicePhase;
      const jet=phase==='return'?'RTB  ':phase==='approach'?'LANDING  ':phase==='refuel'?'REFUEL  ':phase==='launch'?'LAUNCH  ':'JET  ';
      const kind=m.sandbox?(m.air?jet:(m.surfaceLabel||'SITE')+'  '):m.id===5?'DRONE  ':m.strike?(m.phase===3?'EXIT  ':m.phase===0?'GATE  ':'SITE  '):'';
      const type=story?.label?story.label+'  ':base?base+'  ':m.ready&&m.aim>=1?(m.drop?'DROP  ':'LOCK  '):kind;
      const label=m.id===4?'RWY 36':type+rangeLabel(f.pos.distanceTo(p));
      const readout=story?caption:text;
      readout(label,x,y+(flip?-offset:offset),max(12,S(15)),(base||story)&&m.ready?ink:amber);
    }
  }
  // A personal waypoint has its own heading bug and a cyan ring. Draw it
  // below weapon, route and warning symbols, without changing selection.
  if(showTanker)drawTankerGuide(c,W,H,f,tanker,camera,{
    cockpit,input,touch,bounds,scale,readability,contact:m.target,headingY,headingTape
  });
  if(nav){
    const color='#74efff',r=max(9,S(13));
    if(!nav.arrived){
      const ray=dir.copy(nav.point).applyMatrix4(camera.matrixWorldInverse);
      const cue=waypointCue(ray,nav.turn,H/(2*tan(camera.fov*RAD/2)),
        bounds?min(.28*W,mid-margin):.28*W,min(.185*H,above,below));
      const x=mid+cue.x,y=H/2+cue.y;
      if(cue.angle!==null){
        c.save();c.translate(x,y);c.rotate(cue.angle);
        for(const d of [0,-8])path([d-6,-7,d+1,0,d-6,7],color,2);
        c.restore();
      }else if(!nearMark(x,y,max(38,S(46)))){
        circle(x,y,r,edge);circle(x,y,r,color);circle(x,y,2,color);
        text('WP',x,y-r-S(12),max(12,S(14)),color);
      }
      if(headingTape){
        const u=mid+clamp(nav.turn*DEG*degW,-topWidth,topWidth);
        path([u-5,headingY+24,u,headingY+17,u+5,headingY+24],color,2);
      }
    }
    const info=nav.arrived?'WP  ARRIVED':'WP  '+nav.course+'°   '+nav.nm+' NM'+(!compact&&nav.ete?'   '+nav.ete:'');
    if(!compact||!warning&&!m.incoming)
      text(info,mid,headingY+(headingTape?max(35,S(36)):23),max(13,S(16)),color);
  }
  if(m.prediction&&!f.grounded){
    const cue=m.prediction,[x,y]=screen(cue.point),r=max(10,S(14));
    if(temp.z<1&&x>0&&x<W&&y>0&&y<H){
      if(!m.air&&m.baseMode!=='missile'){
        const [a,b]=screen(dir.copy(f.forward).multiplyScalar(4100).add(f.pos));
        const dx=x-a,dy=y-b,d=max(1,Math.hypot(dx,dy));
        if(d>2*r)path([a+dx*r/d,b+dy*r/d,x-dx*r/d,y-dy*r/d],ink,1.15);
      }
      const color=base&&!m.ready?amber:ink;
      circle(x,y,r,color);circle(x,y,1.7,color);
      for(const side of [-1,1])path([x+side*r,y,x+side*r*1.65,y],color);
      if(base){
        const offset=max(28,S(36)),flip=bottomRow&&y+offset>clearY-12;
        text(battleCue(m),x,y+(flip?offset:-offset),max(12,S(14)),color);
      }else text(m.air?'VIS':cue.time.toFixed(1)+' S   '+round(cue.range)+' M',x,y+r+S(14),max(12,S(14)));
    }else if(!m.air&&m.baseMode!=='missile')text(base?battleCue(m)+'  ·  OFFSCREEN':'IMPACT BELOW VIEW  ·  '+cue.time.toFixed(1)+' S',mid,
      bounds?min(.73*H,clearY-18):.73*H,font,amber);
  }
  if(m.drop&&!m.bomb&&m.button==='Release'){
    const {steer,seconds,window,aligned}=m.drop;
    const row=warning||m.incoming?warningY+max(46,S(58)):status?storyY+max(42,S(51)):headingY+(nav?60:40);
    const y=bounds||story?max(H*.305,row):H*.305;
    const col=m.ready?ink:amber,w=S(74),x=mid+w*clamp(steer,-2,2)*.5;
    path([mid-w,y,mid+w,y],col,1.2);
    for(const side of [-1,1])path([mid+side*w*.5,y-6,mid+side*w*.5,y+6],col,1.5);
    path([x-5,y-12,x,y-5,x+5,y-12],col,2.3);
    const cue=m.ready?'RELEASE   '+max(0,seconds+window).toFixed(1)+' S':!aligned?'ALIGN':seconds<0?'LATE':'IN   '+max(0,seconds-window).toFixed(1)+' S';
    text(cue,mid,y-S(26),font,col);
  }
  if(timedGate){
    const distance=gateStations[m.index]-m.station;
    if(m.lead)target(m.lead,false);
    if(distance>340)target(m.target,true);
  }else if(m.target&&!f.grounded && (m.id!==4||f.agl>22)){
    if(m.lead)target(m.lead,false);
    else if(m.id!==7&&m.id!==21&&m.id!==22&&m.path?.[m.index+1]&&(!story||m.target===m.path[m.index]))target(m.path[m.index+1],false);
    target(m.target,true);
  }else if(m.freeAim&&m.lead&&!f.grounded)target(m.lead,false);
  if(status)caption(status,mid,storyY,max(14,S(17)),m.ready?ink:amber);
  const stats=[];
  if(m.sandbox&&!f.grounded){
    if(touch)stats.push(onlineWeapon||activeWeaponLabel(m.loadout,m.air));
    if(m.online&&m.scores){
      stats.push('K '+m.kills+'   D '+(m.deaths||0));
    }else{
      if(m.enemies)stats.push('JETS '+m.kills);
      if(m.targets)stats.push('HITS '+m.hits);
      if(m.dodges)stats.push('DODGED '+m.dodges);
      if(m.tags)stats.push('HITS TAKEN '+m.tags);
    }
  }
  aircraftStatus(c,W,H,f,m,input,{bounds,scale,readability,compact,pad,rail,cyTape,radio,stats,touch});
  if(warning==='LOW ALTITUDE'&&!small){
    const x=W-rail-max(39,S(52)),y=cyTape-H*.193-max(17,S(26));
    box(x,y,max(92,S(120)),max(19,S(24)),amber);
    text('LOW ALTITUDE',x,y,max(12,S(15)),amber);
  }else if(warning){
    const y=warningY;
    const size=max(13,S(17));
    const width=story||m.opposition?.run||m.sandbox?min(W-12,max(145,warning.length*size*.57+24)):max(145,S(218));
    box(mid,y,width,max(25,S(34)),danger);
    text(warning,mid,y,size,danger);
  }
  c.restore();
  if(input.drag)stickCue(c,input.drag);
}
