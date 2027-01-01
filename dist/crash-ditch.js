const {abs,exp,hypot,log1p,max,sin}=Math;
const clamp=value=>max(0,Math.min(1,value));

// Sample the wake and airframe from the same elapsed time, including when
// seeking backwards in a replay. Positive bank puts the right wing in first.
export function sampleDitch(s,out,t,contact=null){
  t=max(0,t);
  const horizontal=hypot(s.forward.x,s.forward.z),speed=s.speed*horizontal;
  const wing=sin(s.bank),gear=s.gear??0;
  const severity=clamp(s.impact/38+.38*gear+.62*abs(s.bank)+.35*clamp((speed-140)/130));

  // Integrate dv/dt = -a*v - b*v² along an arc toward the dragging wing.
  const a=1.15+1.65*severity,b=.018+.072*severity;
  const decay=exp(-a*t),loss=b*speed*(1-decay)/a;
  const distance=log1p(loss)/b,curvature=wing*(.009+.019*severity);
  const turn=curvature*distance;
  const along=turn?sin(turn)/curvature:distance;
  out.copy(s.course).multiplyScalar(along);
  if(turn)out.addScaledVector(s.right,2*sin(.5*turn)**2/curvature);
  out.y=0;
  if(!contact)return out;

  // A shallow belly strike can plane briefly and skip once. Wheels or a
  // steep entry absorb the rebound. The flooded hull then settles nose first.
  const skim=clamp((speed-30)/50)*clamp(1-s.impact/14-gear-abs(s.bank)*2-max(0,speed-135)/170);
  const age=max(0,t-.085),skip=max(0,4.5*skim*age-4.905*age*age);
  const rate=5+.12*s.impact,sink=.45+4*severity;
  const depth=sink*t+(s.impact-sink)*(1-exp(-rate*t))/rate+t*t;
  const settle=1-exp(-3*t),catchWing=1-exp(-6*t);
  contact.height=s.startHeight-depth-.76*gear*catchWing+skip;
  contact.pitch=horizontal*(.32*skip-(.24+.44*severity)*settle);
  contact.roll=-wing*(.16+.28*severity)*catchWing;
  contact.yaw=-turn-.31*wing*catchWing;
  contact.speed=speed*decay/(1+loss);
  // The aircraft pass has its own depth buffer, so the sea cannot hide it.
  contact.visible=contact.height>-1.1;
  return out;
}
