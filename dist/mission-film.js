// Successful solo sorties only. Film the pilot's own path from a second
// camera. No stepping the aircraft, changing its score, or editing the tape.
import {clamp,position} from './flight.js';
import {PerspectiveCamera} from './three.module.js';
import {missionCard,prefersReducedMotion} from './mission-card.js';
import {strikeReel} from './strike-reel.js';

const ease=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const up=position(0,1,0);
const {sin,cos}=Math;

// Pin the action, not the entire sortie. Players can spend minutes
// returning to base, braking, or levelling after they broke the barrier.
export function highlights(tape){
  let clip,mark=-Infinity;
  function collect(f,m){
    if(!m.id||m.online||f.failure||f.crashed)return;
    let age;
    if(m.id===1)age=f.boomAge;
    else if(m.id===4||m.id===40){
      if(!f.grounded)return;
      if(!Number.isFinite(mark))mark=f.time;
      if(!clip&&f.time-mark>=2.6)clip=tape.excerpt(mark-2.7,f.time);
      return;
    }else if(m.blast)age=m.blastAge;
    else return;
    const tail=m.id===1?3.25:2.64;
    if(age>=tail&&age<tail+.48&&f.time-age>mark+.25){
      mark=f.time-age;
      clip=tape.excerpt(mark-2.7,f.time);
    }
  }
  return {collect,reset(){mark=-Infinity;clip=null},
    take(){return clip??tape}};
}

// Use horizontal displacement so a bank does not throw the tracking ship
// below the runway. Raise the lens when it tracks along a steep valley wall.
function track(camera,jet,ground,side,height,ahead,aim,fov,roll){
  const {x,y,z}=jet.pos,bearing=jet.heading,s=sin(bearing),c=cos(bearing);
  const eye=camera.position;
  const fit=Math.max(1,1.57/camera.aspect);
  eye.set(x+fit*(side*c+ahead*s),y+height,z+fit*(side*s-ahead*c));
  const floor=ground(eye.x,eye.z);
  eye.y=Math.max(eye.y,Math.max(0,floor)+1.55);
  const point=jet.pos.clone().addScaledVector(jet.forward,aim);
  camera.up.copy(up);camera.lookAt(point);camera.rotateZ(roll);camera.fov=fov;
}

function barrier(tape,ground){
  // The recorder timestamps the first post-crossing frame. Pin the audio
  // to that frame even if a simultaneous radio cue took its bookmark.
  const event=tape.events().findLast(e=>e.name==='Mach 1');
  const last=tape.sample(tape.end)?.jet;
  if(!last)return null;
  const breach=event?.t??last.time-last.boomAge;
  if(breach<tape.start+.4||breach>tape.end-1)return null;
  const crack=1.66,cut=3.08,pass=3.75;
  return {duration:4.3,cues:[{at:crack,name:'boom'},{at:pass-.33,name:'flyby',index:1}],
    at(t,camera){
      const age=t-crack;
      // Slight overcrank through the shock front, then back to full speed.
      const offset=age<0?age*1.39:age*.74+.23*Math.max(0,age-1.32)**2;
      const movie=tape.sample(breach+offset),jet=movie.jet;
      if(t<cut){
        const angle=-.86+.431*t,radius=19.4+10.2*ease(1,2.47,t);
        const build=ease(0,crack,t);
        if(age<0)jet.sonicBuild=jet.sonicBuild*(.14+.86*build);
        track(camera,jet,ground,-cos(angle)*radius,2.4-5*ease(.1,2.85,t),
          -sin(angle)*radius,1.35-.63*t,35+6.5*ease(1.18,2.21,t),-.144+.095*t);
      }else{
        const d=t-pass,departure=ease(0,.92,d);
        // A second lens just off the port side loses the jet into distance.
        track(camera,jet,ground,-13.5,4.3+2.5*departure,-d*49-149*Math.max(0,d)**2,
          -.56,35+11*Math.exp(-d*d*11),.12-.29*ease(-.67,.71,d));
      }
      return movie;
    }};
}

function touchdown(tape,f,ground){
  const wheel=tape.events().findLast(e=>e.name==='Touchdown');
  if(!wheel)return null;
  const at=1.5;
  return {duration:3.4,cues:[{at,name:'touchdown',index:f.landRate||1.8}],
    at(t,camera){
      const movie=tape.sample(wheel.t+(t-at)*.84);
      track(camera,movie.jet,ground,-19.7,1.05+1.6*ease(1.69,3.8,t),
        13-t*8,.38,34.5+3*ease(1.1,2.4,t),-.034+.018*t);
      return movie;
    }};
}

// For the rendezvous, navigation and photo sorties, end on the airframe
// as it clears the last gate. The nose remains legible on portrait screens.
function exitPass(tape,id,ground){
  const duration=2.6,span=Math.min(duration+.5,tape.end-tape.start);
  const side=id===6||id===2?-1:1;
  return {duration,cues:[],at(t,camera){
    const u=clamp(t/(duration+.5));
    const movie=tape.sample(tape.end-span*(1-u));
    const angle=-.81+u*1.98;
    const radius=20+5*u+5*ease(.6,1,u);
    track(camera,movie.jet,ground,side*radius*cos(angle),4.9+2.9*u,
      -radius*sin(angle),1.2-1.8*u,36+.8*u,side*(.115-.25*u));
    return movie;
  }};
}

export function missionFilm(tape,f,m,ground){
  if(!m.id||m.online||!m.done||m.rescue||f.failure||f.crashed||tape.end<=tape.start)return null;
  if(m.id===1)return barrier(tape,ground)??exitPass(tape,m.id,ground);
  if(m.id===4||m.id===40)return touchdown(tape,f,ground)??exitPass(tape,m.id,ground);
  if(m.blast){
    const shot=strikeReel(tape,f,m,ground);
    if(shot)return {...shot,impact:true};
  }
  return exitPass(tape,m.id,ground);
}

// Let the renderer retain its near/far planes, exposure and world passes.
// The virtual camera defines only the pose and field of view.
export function playMissionFilm({tape,f,m,name,ground,graphics,sound,onFinish}){
  const scene=prefersReducedMotion()?null:missionFilm(tape,f,m,ground);
  const card=missionCard(name,finish);
  const rig=new PerspectiveCamera();
  const input={orbitX:0,orbitY:0,range:1,missionFilm:scene?.impact?'impact':'pass',weaponCamera:{
    phase:scene?.impact?'impact':'return',
    apply(camera){
      camera.position.copy(rig.position);camera.quaternion.copy(rig.quaternion);
      camera.fov=rig.fov;camera.updateProjectionMatrix();camera.updateMatrixWorld();
      return true;
    }
  }};
  let last=performance.now(),time=0,cue=0,request,announced=false,closed=false;
  function announce(){
    if(announced)return;
    announced=true;
    sound.update(.02,{paused:true});
    sound.play('complete');
    if(m.id<20)sound.play(m.id===18?'relay10':['','mach','done','contact','satoHome'][m.id]||'done');
  }
  function finish(){
    if(closed)return;
    closed=true;cancelAnimationFrame(request);
    card.dispose();announce();
    // The report supplies the subtitle even for an immediate skip. Campaign
    // dialogue instead hands its cursor to the opening of the story scene.
    if(m.id>=20&&m.id<26&&m.closingCall)sound.speak(m.closingCall,m.closingOffset);
    onFinish();
  }
  function frame(now){
    if(closed)return;
    const dt=clamp((now-last)*.001,0,.12);
    last=now;time+=dt;
    const title=time-(scene?.duration||0);
    if(scene&&title<.48){
      rig.aspect=graphics.camera.aspect;
      const {jet,op,sky,flash}=scene.at(time,rig);
      graphics.camera.userData.hideGlass=true;
      graphics.draw(jet,op,input,dt,0,sky,flash);
      if(!scene.impact)sound.update(dt,{...jet,storm:sky.storm,rain:sky.rain,paused:false,cockpit:false});
      while(cue<scene.cues.length&&scene.cues[cue].at<=time){
        const event=scene.cues[cue++];
        sound.play(event.name,event.index);
      }
    }else announce();
    if(card.draw(title))finish();
    else request=requestAnimationFrame(frame);
  }
  request=requestAnimationFrame(frame);
  return finish;
}
