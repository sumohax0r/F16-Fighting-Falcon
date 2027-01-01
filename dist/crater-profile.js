// The flight renderer and the room use identical grid coordinates, crater
// profiles and saturation limits. No terrain textures or scene state here.
export const step=6.25;
export const pageKey=(i,j)=>(i&511)+(j&511)*512;
export const cutHeight=(old,height,floor)=>Math.max(floor,Math.min(156,old+height));

// Interpolate the same diagonal as the two terrain contact triangles.
export function sampleCrater(x,z,delta){
  const u=x/step,v=z/step,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  const l=delta(i+1,j),r=delta(i,j+1);
  return a+b<=1?l*a+r*b+delta(i,j)*(1-a-b)
    :delta(i+1,j+1)*(a+b-1)+l*(1-b)+r*(1-a);
}

const clamp=t=>Math.min(1,Math.max(0,t));
const ridge=(d,centre,span)=>clamp(1-((d-centre)/span)**2)**2;
function nominalRadius(blast,store){
  const factor=store==='bombGlide'?1.07:store==='missileLite'||store==='rocketPod'?.92:1;
  return Math.max(11,Math.min(86,blast*factor));
}
// A glancing airframe can plough past the blast. Include the diagonal
// of one contact triangle when looking up nearby building foundations.
export function craterReach(blast,store){
  const r=nominalRadius(blast,store);
  return (store==='aircraft'?Math.min(86,2.1*r):r)+step*Math.SQRT2;
}
export function craterProfile(baseGround,craterOffset,p,blast,time,store,velocity,protectedGround){
  if(!p||![p.x,p.y,p.z,blast,time].every(Number.isFinite)||blast<=0)return false;
  const {x,z}=p;
  if(Math.abs(x)>1e7||Math.abs(z)>1e7||protectedGround?.(x,z))return false;
  const y=baseGround(x,z);
  const gap=p.y-y-craterOffset(x,z);
  if(!(y>0)||Math.abs(gap)>Math.min(45,blast))return false;
  const glide=store==='bombGlide',light=store==='missileLite'||store==='rocketPod';
  const aircraft=store==='aircraft',size=nominalRadius(blast,store);
  // Roof and tree contacts transfer less energy to the soil. Keep the
  // weapon's full 3D damage radius for the objects it actually struck.
  const coupling=1-clamp((gap-.5)/(.6*size));
  if(!coupling)return false;
  const dx=(baseGround(x+9,z)-baseGround(x-9,z))/18;
  const dz=(baseGround(x,z+9)-baseGround(x,z-9))/18;
  const grade=Math.hypot(dx,dz),steep=clamp(grade);
  let tx=0,tz=0,skid=0;
  if(aircraft&&velocity){
    const {x:vx,y:vy,z:vz}=velocity;
    const speed=Math.hypot(vx,vy,vz),horizontal=Math.hypot(vx,vz);
    if(horizontal>0&&Number.isFinite(speed)){
      tx=vx/horizontal;tz=vz/horizontal;
      const normal=clamp((vx*dx+vz*dz-vy)/(speed*Math.hypot(1,grade)));
      skid=(1-normal)*horizontal/speed;
    }
  }
  const radius=Math.min(86,size*(1+1.1*skid))*coupling;
  const across=Math.max(11,size*(1-.35*skid))*coupling;
  const ratio=aircraft?.17-.095*skid:store==='rocketPod'?.094:light?.125:blast<22?.163:glide?.224:.208;
  const depth=Math.min(15.75,size*ratio*(1+.24*steep))*coupling**2;
  if(depth<.0625)return false;
  const phase=x*.113+z*.237+time*.74,parts=new Map();
  // Include one sample for the slope stencil and one for the adjoining
  // page's filtering gutter. Even at max yield this span is under 200 m.
  const reach=radius+2*step;
  for(let i=Math.floor((x-reach)/200);i<=(x+reach)/200;i++)
    for(let j=Math.floor((z-reach)/200);j<=(z+reach)/200;j++)
      parts.set(pageKey(i,j),{i,j,points:[]});
  let touched=false;
  // Fade small features out when the contact mesh cannot resolve them.
  const relief=clamp((radius/step-3)/4);
  // Shorten the cut across a steep face and throw more rock downhill.
  // Alternate angular harmonics break up the excavated lip and ejecta.
  for(let j=Math.ceil((z-radius)/step);j<=(z+radius)/step;j++){
    for(let i=Math.ceil((x-radius)/step);i<=(x+radius)/step;i++){
      const u=i*step,v=j*step,a=u-x,b=v-z;
      if(a*a+b*b>=radius*radius||protectedGround?.(u,v))continue;
      const angle=Math.atan2(b,a),rise=(a*dx+b*dz)/Math.max(1,grade);
      const debris=Math.sin(angle*5+phase)+.62*Math.sin(angle*9-phase*1.1);
      // Compress the cross-track and aft axes into a rounded entry
      // pit. Forward momentum carries the trench and its lip downrange.
      const along=Math.max(0,a*tx+b*tz);
      const t=skid?Math.sqrt((a*a+b*b-along*along+.44*rise*rise)/(across*across)+(along/radius)**2)
        :Math.sqrt(a*a+b*b+.44*rise*rise)/radius;
      const d=t*(1.08+.047*debris);
      if(d>=1)continue;
      const h=baseGround(u,v);
      if(h<=0)continue;
      const bowl=clamp(1-(d/.69)**2)**1.42;
      const lip=ridge(d,.728,.235);
      const lift=lip*(.174+.044*debris-.096*rise/radius);
      // Failed sections of the rim leave an inward bench and shed a fan
      // of spoil out over the apron. Keep these aligned along each ray.
      const failure=clamp(.26+.48*Math.cos(3*angle-phase)+.19*debris-.45*rise/radius);
      const breach=lift*failure*.84;
      const bench=.102*failure*ridge(d,.55+.035*debris,.152);
      const fan=.069*failure*ridge(d,.864,.136);
      // Coarse fallback collects at the foot of the wall. Leave the
      // centre clear so the deepest contact still reflects weapon yield.
      const talus=.076*ridge(d,.318+.052*debris,.175)*(.72+.28*Math.sin(4*angle+phase));
      // Interrupted radial flutes carry darker fines through the lip.
      // Their branching tips taper away before the edge of the apron.
      const ray=Math.sin(7*angle+phase+1.4*debris);
      const fork=Math.sin(11*angle-phase+2.6*d);
      const flute=clamp(.31+.47*ray+.32*fork)*ridge(d,.78,.22);
      const reliefHeight=relief*(bench+talus+fan-breach);
      const height=Math.round(8*depth*(lift-bowl*(1+.17*rise/radius)+reliefHeight));
      const stain=(1-d*d)*(1-.18*d)+relief*(1.9*fan-.8*talus+.48*breach+.25*flute-.075*lip);
      const shade=Math.round(255*clamp(stain)*coupling);
      const floor=Math.max(0,128-Math.floor(Math.max(0,h-.125)*8));
      parts.get(pageKey(i>>5,j>>5)).points.push([i&31,j&31,height,shade,floor]);
      touched=true;
    }
  }
  return touched&&{x,z,time,radius,parts};
}
