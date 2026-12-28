// Single continuous shot, driven by the same clock as the canopy and seat.
// Seeking a replay and flying live produce the same framing at any frame rate.
import {clearEye} from './camera-clearance.js';
import {Vector3} from './three.module.js';
import {ignitionSeconds,seatSeconds,deploySeconds} from './rescue-limits.js';

const {sin,cos,max,min}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
function ramp(t,start,end){
  const x=max(0,min(1,(t-start)/(end-start)));
  return x*x*(3-2*x);
}

export function createRescueCamera(floorAt){
  const aim=new Vector3(),up=new Vector3(0,1,0);
  return (camera,r,rig,f)=>{
    const t=r.time,cut=r.status==='cut';
    const finish=cut?.76*ramp(r.elapsed,0,1.27):r.status==='descending'?0:ramp(r.elapsed,0,2);

    // Start outside the canopy rail, looking slightly aft. Mirror the
    // shot for banked departures where the jet or hood cuts across the
    // lens. Leave extra room for the wing at low separation speeds.
    const side=sin(f?.bank||0)*(f?.forward?.y<-.3?-1:1)<-.2?-1:1;
    const nearJet=(1-ramp(f?.speed??260,80,260))*(1-ramp(f?.up?.y??1,.7,1));
    const clearance=4.6*nearJet*ramp(t,.08,.49)*(1-ramp(t,.95,1.55));
    // Stay low for the kick, then catch the seat at eye level as the
    // harness releases. The pilot rises in the frame.
    const launch=ramp(t,ignitionSeconds,ignitionSeconds+.35);
    const climb=ramp(t,ignitionSeconds*.44,seatSeconds);
    const catchUp=ramp(t,ignitionSeconds+.32,seatSeconds+.08);

    // The orbit starts on separation. On high exits park above the
    // skydiver's boots, looking downrange towards the landing area. The
    // lens opens and pitches down as the pilot tucks into a faster dive.
    const opening=r.openAt===undefined?seatSeconds:r.openAt;
    const since=opening===null?0:t-opening;
    const stretch=ramp(since,.045,.74);
    const sweep=ramp(t,seatSeconds-.27,deploySeconds-.12);
    const settle=ramp(since,.63,deploySeconds-seatSeconds+.14);
    const fall=opening===seatSeconds?0:ramp(t,seatSeconds+.14,deploySeconds-.23)*(1-stretch);
    const dive=r.dive||0;

    // Blend to absolute end coordinates. A failed low ejection can end
    // halfway through the close shot, before the wing has opened.
    const yaw=mix(side*(2.04-.47*climb-1.57*sweep)+(r.bank||0)*.12,side*2.17,finish);
    const ratio=max(1,1.02/camera.aspect);
    const range=mix(9.8-6.27*climb+10.05*stretch-.81*settle+fall*(1.4-.8*dive)+clearance,4.37,finish)*ratio;
    const height=mix(3.85-5*launch+2.39*catchUp+6.54*stretch+3.68*settle+fall*(4.38+1.14*dive),1.96,finish)*ratio;
    const focus=mix(2.35-1.68*launch+.21*catchUp+3.26*stretch-.88*settle+.11*fall,1.02,finish);
    const trail=(.42*(1-stretch)-1.45*fall)*(1-finish);
    const eye=camera.position;
    // A level horizon keeps a spinning airframe and the accelerated part
    // of descent from pitching or rolling the shot.
    const angle=yaw-r.heading;
    const dx=sin(angle)*range,dz=cos(angle)*range;
    // Use the actual seat axis for focus, even on inverted ejections.
    // Keep the shot above the waterline as a lost harness sinks.
    aim.set(0,focus,trail).applyQuaternion(rig.quaternion).add(rig.position);
    aim.y=max(.82,aim.y);
    eye.set(aim.x+dx,aim.y+height-focus,aim.z+dz);
    // Clear the ground along the entire boom on cliffs and at deck edges.
    for(let i=1;i<=6;i++){
      const k=i/6;
      const floor=floorAt(aim.x+dx*k,aim.z+dz*k);
      eye.y=max(eye.y,aim.y+(floor+.72-aim.y)/k);
    }
    clearEye(eye);
    camera.up.copy(up);camera.lookAt(aim);
    camera.fov=mix(52-12*climb+13*stretch-4*settle+fall*(13+7*dive),41,finish);
    camera.near=.6+.55*stretch;camera.far=72000;
    camera.userData.speedRush=0;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  };
}
