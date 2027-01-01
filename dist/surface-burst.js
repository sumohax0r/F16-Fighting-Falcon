import {Vector3} from './three.module.js';

const fade=(a,b,x)=>{
  const u=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return u*u*(3-2*u);
};
const coast=(t,k)=>(1-Math.exp(-k*t))/k;

// Burn is the cooling time in seconds. The remaining factors shape the
// rising column, its crown and the layer displaced along the surface.
const profiles={
  soil:    {burn:.43,lift:.94,width:.86,spread:1.17,density:.86},
  masonry: {burn:.65,lift:.98,width:.95,spread:1.02,density:.76},
  metal:   {burn:1.03,lift:1,width:.92,spread:.71,density:.42},
  ship:    {burn:1.42,lift:1.05,width:1,spread:1,density:.67},
  deck:    {burn:1.16,lift:1,width:1.04,spread:.65,density:.45},
  fuel:    {burn:1.83,lift:1.17,width:1.14,spread:.78,density:.48}
};

// All trajectories are evaluated at the replay cursor. The shared batches
// copy each position immediately, so overlapping hits need no particle state.
export function surfaceBurstRenderer(fire,glow,particles){
  const at=new Vector3(),cap=new Vector3(),foot=new Vector3();
  return function burst(event,cam,weather,budget=1,ground){
    const {p,age:t,phase,miss,scale=1,floor,material='soil'}=event;
    const finish=1-fade(miss?1.54:4.52,miss?3.25:6.15,t);
    if(t<0||finish<=0)return;
    const {burn,lift,width,spread,density}=profiles[material]??profiles.soil;
    const ship=material==='ship',deck=material==='deck',fuel=material==='fuel';
    const loose=material==='soil'||material==='masonry';
    const storm=weather?.deckStorm??weather?.storm??weather?.rain??0,wet=weather?.rain??storm;
    const fraction=1/Math.sqrt(Math.max(1,budget));
    // The cloud picks up the prevailing wind as its initial impulse dies.
    // Fresh smoke low in the column sees less wind than the detached crown.
    const wind=6.5+9.5*storm,drift=wind*(t-coast(t,1.4));
    const rise=1-Math.exp(-3.6*t),radius=scale*width*(5+63*rise+6.3*t);
    const height=scale*lift*(5+54*rise+22*t+39*(1-Math.exp(-.84*t)));
    cap.set(p.x-drift,p.y+height,p.z-.29*drift);
    const detail=fade(165,373,cam.position.distanceTo(cap)/scale);
    const flash=Math.exp(-12*t),heat=Math.exp(-t/burn);
    glow.add(p,scale*(91+420*t),1.95*flash,1,.84,.55);
    glow.add(p,scale*(267+531*t),.57*flash,1,.39,.099);
    glow.add(cap,radius*1.92,.43*heat*finish,1,.24,.035);

    // Hot gas rises through the centre, overturns at the rim and cools
    // faster on its way down. The roll slows as the crown expands.
    const inner=Math.round(9*fraction),outer=Math.round(19*fraction);
    const turn=Math.log1p(1.8*t),rimHeat=Math.exp(-1.21*t/burn),coreHeat=Math.exp(-.91*t/burn);
    const dust=fade(.09,.51,t)*(1-.52*wet);
    for(let i=-inner;i<outer;i++){
      const rim=i>=0,w=particles[rim?9+i:-1-i],a=phase+2.39996*i;
      const roll=w.arc*1.9+(1.16+.57*w.seed)*turn;
      const reach=radius*(rim?.65+.19*Math.sin(roll)+.12*Math.sin(3*a+phase):.42*w.spread);
      const y=radius*(.17*w.dir.y+(rim?.27*Math.cos(roll)-.03:.22));
      at.set(cap.x+reach*Math.cos(a),cap.y+y,cap.z+reach*Math.sin(a));
      const size=radius*((rim?.42:.59)+.23*w.seed);
      const h=(1.32+.38*w.seed)*(rim?rimHeat:coreHeat)-.13*w.arc;
      // Fine earth and pulverised stone follow the rising gas at its edge.
      const grit=loose&&rim&&w.spread<(material==='soil'?.66:.32);
      const cover=.91*finish*(i%2?detail:1);
      fire.add(at,size,cover*(grit?dust:1),t*.71,grit?0:h,phase+35*w.seed,grit?4:0);
    }
    // Sample the full column even when simultaneous hits thin the batch.
    for(let i=0;i<Math.round(13*fraction);i++){
      const w=particles[73+i],u=(.5+(5*i)%13)/13;
      const r=scale*width*(7+rise*(14+54*(u-.43)**2+10*w.arc)+1.7*t);
      const a=phase+2.4*i+.8*t+w.seed,lean=drift*u*u;
      at.set(p.x-lean+r*.44*Math.cos(a),p.y+height*u,p.z-.29*lean+r*.44*Math.sin(a));
      const h=(1.08+.27*w.seed)*Math.exp(-t*(.54+.73*u)/burn)-.13*u;
      fire.add(at,r,.89*finish,t*1.14,h,phase+w.roll);
    }

    // Loose material punches upward in uneven fingers. On a burning
    // target, staggered pockets ignite around the initial point of contact.
    for(let i=0;i<Math.round(6*fraction);i++){
      const w=particles[89+i],a=phase+2.39996*i;
      const age=t-w.delay*(loose?1:fuel?13:5);
      if(age<=0)continue;
      const life=fade(0,.12,age)*(1-fade(.4,loose?2.45:2.3*burn,age))*finish;
      if(life<=0)continue;
      const reach=scale*(loose?54:32)*(.55+w.spread)*coast(age,1.14);
      const lean=wind*(age-coast(age,1.1))*.56;
      const y=scale*(4+(loose?87:49)*(.46+w.arc)*coast(age,1.64)+13*age);
      at.set(p.x-lean+reach*Math.cos(a),p.y+y,p.z-.29*lean+reach*Math.sin(a));
      const size=scale*(8+16*coast(age,1.3)+6*age)*(fuel?1.35:1);
      const h=loose?0:(1.21+.18*w.seed)*Math.exp(-age/burn);
      fire.add(at,size,life*.84,age,h,phase+w.roll,loose?4:0);
      if(!loose)glow.add(at,size*1.7,.24*life*h,1,.197,.026);
    }

    // The air pulse must first reach the surface below an elevated hit.
    // Sample the rolling skirt at each new footprint as it crosses slopes.
    const age=t-Math.max(0,p.y-Math.max(0,floor))/340;
    if(age<=0||age>=3.85)return;
    const opacity=density*finish*fade(0,.11,age)*(1-fade(.65,3.85,age));
    const travel=coast(age,1.04),lean=.41*wind*(age-travel);
    for(let i=0;i<Math.round(18*fraction);i++){
      const w=particles[36+i],a=phase+2.39996*i;
      const reach=scale*spread*(64+87*w.seed)*travel;
      const x=p.x-lean+reach*Math.sin(a),z=p.z-.29*lean+reach*Math.cos(a);
      const y=ship||deck?floor:Math.max(0,ground?.(x,z)??floor);
      foot.set(x,y,z);
      const r=scale*(8+27*travel+6*age)*(.79+.41*w.spread);
      at.set(x,y+r*(.24+.29*w.arc),z);
      fire.add(at,r,opacity*(ship||deck?1:1-.67*wet),age*.78,0,w.roll+a,ship?3:deck?0:4,foot);
    }
  };
}
