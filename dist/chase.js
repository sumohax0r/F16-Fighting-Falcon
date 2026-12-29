import {Quaternion,Vector3} from './three.module.js';
import {clamp,damp,KTS} from './flight.js';
import {protectCamera} from './camera-clearance.js';
export {protectCamera};
import {carrier,gearY,onDeck} from './airfields.js';

const {abs,atan2,cos,exp,hypot,max,min,PI,sin,sqrt}=Math;
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1);
const deckTurn=new Quaternion();
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const wrap=a=>atan2(sin(a),cos(a));
// Keep the requested direction through the aft seam while the control
// is held. On release, take the short way back even after many turns.
export function followYaw(yaw,input,dt,snap,intro=0,rate=6.8){
  const target=(input.orbitX||0)*PI+.88*intro;
  if(snap||input.replay)return target;
  if(!input.looking)yaw=wrap(yaw);
  const error=input.looking?target-yaw:wrap(target-yaw);
  return yaw+clamp(error*(1-exp(-rate*dt)),-5.4*dt,5.4*dt);
}
// Ease into contact over the last metre instead of switching camera modes.
const shoulder=h=>h>=1?h:h<=-1?0:(h+1)*(h+1)*.25;

// Orbit out over the sea before a slow roll-off takes the chase camera
// through the hull. A fast departure clears the bow before the jet sinks.
export function clearDeck(camera,f){
  const lip=f.deckDeparture,eye=camera.position;
  // Drop grows quadratically. Ease in elapsed fall time so the boom
  // clears the lip before the lens sweep reaches the side of the hull.
  const swing=smooth(sqrt(max(0,carrier.y+gearY-f.pos.y)/1.3))*
    (1-smooth((hypot(f.pos.x-lip.x,f.pos.z-lip.z)-10)/24));
  if(!swing)return;
  const angle=wrap(lip.angle-atan2(eye.x-f.pos.x,eye.z-f.pos.z))*swing;
  const turn=deckTurn.setFromAxisAngle(Y,angle);
  eye.sub(f.pos).applyQuaternion(turn).add(f.pos);
  camera.quaternion.premultiply(turn);
}

// Optical flow follows true airspeed even when the jet is coasting or
// diving. Reheat advances the onset, without a gear or altitude switch.
export function speedRush(f,mode=2){
  if(!mode||f.crashed)return 0;
  const kt=f.speed*KTS,t=clamp((kt-320)/680);
  const coast=.84*t*(2-t);
  const reheat=clamp(f.burner||0)*smooth((kt-115)/225);
  return (mode===1?.5:1)*(coast+reheat*(.16+.23*(1-t)**2));
}
// Nearby terrain already supplies strong optical flow. Gradually give
// open-air flight more peripheral motion as the ground falls away.
export function cinematicGain(f,mode=2){
  return mode===2?1.62+1.38*smooth(((f.agl||0)-90)/1250):1;
}

// Smooth, repeatable disturbances. Sampling the tape at the same instant
// always returns the same deflection, independent of frame cadence.
function gust(i){
  i=Math.imul(i,0x9e3779b1);
  return (Math.imul(i^(i>>>16),0x85ebca6b)|0)/2147483648;
}
function flutter(t){
  const i=Math.floor(t),a=gust(i);
  return a+(gust(i+1)-a)*smooth(t-i);
}
export function cameraMotion(out,f,storm,enabled){
  if(!enabled){
    out.bump=out.side=out.twist=out.shockPulse=0;
    return out;
  }
  const t=f.time,pressure=smooth((f.ias-230)/580);
  const transonic=smooth(1-abs(f.mach-1)/.13);
  const load=smooth((abs(f.g-1)-1.25)/5.8);
  const air=.036*pressure+.048*transonic+.094*f.buffet+.07*load+.052*f.damage+.084*f.stall;
  const wind=.04*storm*smooth(f.ias/225);
  const plume=.042*f.burner;
  // Engine vibration rides on slower, irregular wakes. The wheels
  // respond to distance down the runway and settle as they lift clear.
  const turf=(.021+.125*f.roughness)*smooth(f.speed/72)*f.gear*(1-smooth(f.agl/4));
  const wheel=turf*(.72*flutter(f.distance*.105+41)+.38*flutter(f.distance*.189));
  const vertical=.64*flutter(13.1*t+11)+.43*flutter(6.3*t+227);
  const lateral=.62*flutter(9.7*t+61)+.45*flutter(4.31*t+431);
  const flex=min(.185,air+.17*f.touch);
  const age=f.boomAge;
  out.shockPulse=age<.97?exp(-age*6.6)*sin(29*age):0;
  if(age>.13&&age<.97)out.shockPulse+=.37*exp(-8*(age-.13))*sin(38*(age-.13));
  out.bump=wheel+.156*out.shockPulse+flex*vertical+wind*flutter(3.7*t+98)
    +plume*(.65*sin(t*48+2*flutter(t*1.41))+.35*vertical);
  out.side=.26*wheel+.67*flex*lateral+.59*wind*flutter(3.13*t+81)
    +.47*plume*sin(t*39+1.8*flutter(t*1.85+72));
  out.twist=.023*wheel+(.027*flex+.039*wind+.018*plume)*flutter(6.1*t+967);
  const wake=t-f.novaTime;
  if(wake>=0&&wake<2.2){
    const strength=(abs(f.novaKick)||1)*exp(-1.55*wake);
    out.bump+=strength*(.41*flutter(22*wake+77)+.18*sin(29*wake));
    out.side+=strength*.38*flutter(18*wake+211);
    out.twist+=strength*.052*flutter(11*wake+351);
  }
  const shock=t-f.waveTime;
  if(shock>=0&&shock<.9){
    const impulse=f.wavePower*exp(-5.7*shock);
    out.bump+=impulse*(.27*sin(45*shock)+.094*cos(81*shock));
    out.side+=impulse*.14*sin(61*shock);
    out.twist+=impulse*.028*sin(38*shock);
    // Explosion distortion is projected from its source in atmosphere.js.
  }
  return out;
}

export function createChase(camera,ground){
  const follow=new Quaternion(),look=new Quaternion(),q=new Quaternion();
  const arm=new Vector3(),before=new Vector3(),after=new Vector3();
  let owner,priorWide,previous=-1,opening=false,bearing=0,turning=false;
  let docking=0,intro=0,yaw=0,pitch=0,angle=0,offset=0,close=0,clearance=0,load=0,raise=0,rush=0,boost=0;

  let engineLag=0,previousBurner=0,lens=0,extension=1;
  function protect(f,dt,reset){
    const eye=camera.position;
    const aboard=onDeck(f.pos.x,f.pos.z)&&f.pos.y>=carrier.y;
    const floor=(x,z)=>(aboard||onDeck(x,z)?carrier.y:max(0,ground(x,z)))+1.55;
    const required=floor(eye.x,eye.z)-eye.y;
    let demand=shoulder(required);
    // Sweep the eye along the flight path. A shelf starts lifting the
    // camera before it reaches the edge. Let it settle more slowly after.
    if(f.agl<155&&f.speed>4){
      const step=min(15,f.speed*.06);
      for(let i=1;i<=3;i++){
        const t=step*i;
        const shelf=floor(eye.x+f.forward.x*t,eye.z+f.forward.z*t);
        // Limit anticipation to obstacles the aircraft can actually clear.
        const h=min(shelf-min(0,f.forward.y)*t,f.pos.y)-eye.y;
        demand=max(demand,shoulder(h)*(1-.05*i*i));
      }
    }
    raise=max(required,reset?demand:damp(raise,demand,demand>raise?22:5,dt));
    if(reset)turning=false;
    if(raise<=.00001&&required<=0&&!turning){raise=0;return}
    before.subVectors(eye,f.pos).normalize();
    eye.y+=raise;
    // A low, nearly vertical climb can leave the eye inside the exhaust.
    // Move the boom out over the ground rather than through the aircraft.
    after.subVectors(eye,f.pos);
    const radius=11;
    const wanted=atan2(after.x,after.z);
    if(after.lengthSq()<radius*radius||turning){
      // Right over the pole the projected bearing can flip 180° in a
      // single frame. Travel around the safety circle instead.
      const delta=wrap(wanted-bearing),limit=2.8*dt;
      turning=!reset&&abs(delta)>limit;
      bearing=turning?bearing+clamp(delta,-limit,limit):wanted;
      const r=max(hypot(after.x,after.z),sqrt(max(0,radius*radius-after.y*after.y)));
      eye.x=f.pos.x+sin(bearing)*r;eye.z=f.pos.z+cos(bearing)*r;
      eye.y=max(eye.y,floor(eye.x,eye.z));
    }else bearing=wanted;
    // Rotate only by the change in the line to the aircraft. This keeps
    // the jet on its existing screen mark and retains bank and free look.
    after.subVectors(eye,f.pos).normalize();
    camera.quaternion.premultiply(q.setFromUnitVectors(before,after));
  }

  return function track(f,m,input,dt,wide=false,cut=false,motion={}){
    const {bump=0,side:sway=0,twist=0,shockPulse=0}=motion;
    const snap=cut||owner!==f||priorWide!==wide||input.seek||f.time<previous||(!dt&&f.time!==previous);
    if(snap){
      opening=!input.replay&&f.time<.001&&m.id===0&&!m.refueling;
      owner=f;priorWide=wide;
      follow.copy(f.rot);
    }
    previous=f.time;
    if(input.roll||input.pitch||input.orbitX||input.orbitY||input.burner)opening=false;
    const ease=(from,to,rate)=>snap?to:damp(from,to,rate,dt);
    intro=ease(intro,opening?clamp(1-f.time/4.4)**1.6:0,opening?14:7);
    yaw=followYaw(yaw,input,dt,snap,intro);
    const bearingYaw=abs(wrap(yaw));
    const tilt=(input.orbitY||0)*1.06;
    pitch=snap?tilt:pitch+clamp((tilt-pitch)*(1-exp(-8*dt)),-3.6*dt,3.6*dt);
    // -right.y equals sin(bank) * cos(elevation). Unlike sin(bank)
    // alone this remains continuous over the top of a vertical loop.
    angle=ease(angle,-f.right.y*.88,6.6);
    follow.slerp(f.rot,1-exp(-dt*9));
    look.copy(follow).multiply(q.setFromAxisAngle(Z,angle))
      .multiply(q.setFromAxisAngle(Y,yaw)).multiply(q.setFromAxisAngle(X,-pitch));

    // Keep the familiar over-the-shoulder framing in level flight, easing
    // to the centreline during free look, gear deployment and steep banks.
    const forward=(1-intro)*(1-smooth(2*(bearingYaw+abs(pitch))));
    const side=wide?0:(1-f.gear)*forward;
    offset=ease(offset,side,10);
    close=ease(close,offset*smooth((f.agl-5)/22),7.5);
    const pull=clamp((abs(angle)-.24)/.63)+.63*clamp((f.aoa-.048)/.149);
    clearance=ease(clearance,close*pull,10);
    load=ease(load,clamp((abs(f.g)-2.5)/4.5),11);
    // A gentle compensated widening as the ground fills the frame.
    // Freeze on pause and leave stills, replay, free look and approaches alone.
    const mode=camera.userData.motionBlur??2;
    const low=mode===0?0:side*smooth((f.speed-78)/121)*(1-smooth((f.agl-14)/144));
    rush=input.replay||input.seek?0:ease(rush,dt>0?low:0,3.6);
    // The engine spools up faster than the mount can catch it. Use
    // the difference for a single pullback which vanishes at steady
    // thrust. Unlike a velocity offset this cannot drift in a bank.
    const flying=mode&&!input.replay&&!input.seek&&!f.crashed;
    engineLag=flying&&!snap?damp(engineLag,(f.burner+previousBurner)*.5,3.25,dt):f.burner;
    previousBurner=f.burner;
    const lag=max(0,f.burner-engineLag)*forward*(mode===1?.5:1);
    const targetBoost=dt>0?forward*speedRush(f,mode):0;
    boost=flying?ease(boost,targetBoost,3.6):0;
    lens=flying&&mode===2?ease(lens,targetBoost*(cinematicGain(f,mode)-1),3.6):0;
    camera.userData.speedRush=boost;
    // Leave room below the nozzle for the first several pressure cells.
    const distance=3.46*clearance+(wide?29.8:19.55)-1.58*offset-1.81*close+
      f.burner*(1.25-.72*close)+f.damage*15+max(0,1.48-camera.aspect)*8.5-.387*rush-(wide?1.1:.8)*boost+
      (wide?6.1:4.45)*lag;
    const lift=(wide?.304:.262)-.045*close+.09*intro-.024*clearance;
    arm.set(-distance*(.12+.018*close)*offset,lift*distance,distance).applyQuaternion(look);
    camera.position.copy(f.pos).add(arm);
    camera.quaternion.copy(look);
    camera.rotateY(-(.085-.018*close)*offset);
    camera.rotateX(-.137-.028*clearance+.021*close-.12*intro-(.061-.042*close)*load-
      .06*clamp(bearingYaw)-(.049-.034*close)*abs(angle));
    camera.fov=4.2*shockPulse+(wide?54:48)-2.9*close+(3.6-1.28*close)*f.burner+
      max(0,1.1-camera.aspect)*22+1.82*rush+(wide?5.6:8.4)*boost;
    if(mode===2&&(lens||rush)){
      // Widen about the jet's current screen mark. A plain zoom would
      // slide the aircraft across the sight line on every acceleration.
      const start=camera.fov;
      camera.fov+=(wide?5.6:8.4)*lens+1.82*.62*rush;
      const scale=Math.tan(camera.fov*PI/360)/Math.tan(start*PI/360);
      before.copy(arm).applyQuaternion(q.copy(camera.quaternion).invert()).normalize();
      after.set(before.x*scale,before.y*scale,before.z).normalize();
      camera.quaternion.multiply(q.setFromUnitVectors(after,before));
    }
    // Ease out and to port on a stabilized join so the nozzle and
    // the receiver are both visible. Free look retains its normal range.
    const join=m.refueling?.assist?smooth((185-m.refueling.distance)/130):0;
    docking=ease(docking,join*forward,2.1);
    if(docking>0){
      camera.translateX(-docking*(wide?16:11));
      camera.translateZ(docking*6);
      camera.rotateY(-docking*(wide?.33:.32));
      camera.rotateX(.18*docking);
      camera.fov+=docking*4;
    }
    // Let the mount flex in camera space even through rolls. Cancel
    // part of the apparent jet displacement to keep it easy to follow.
    if(sway||bump||twist){
      camera.translateX(sway);camera.translateY(bump);
      camera.rotateY(.55*sway/distance);
      camera.rotateX(-.55*bump/distance);
      camera.rotateZ(twist);
    }
    if(f.deckDeparture)clearDeck(camera,f);
    protect(f,dt,snap);
    extension=protectCamera(camera,f.pos,ground,11,snap?1:min(1,extension+dt*1.8));
    return clamp(bearingYaw*2.8+abs(pitch)*2.5);
  };
}
