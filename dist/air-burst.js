import {Vector3} from './three.module.js';

const travel=(t,k)=>(1-Math.exp(-k*t))/k;
function fade(a,b,t){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}

// Sample every parcel from the frozen impact pose. Rewinding a replay
// doesn't require storing or stepping a second particle simulation.
export function airBurstRenderer(fire,glow,particles){
  const right=new Vector3(),up=new Vector3(),launch=new Vector3();
  const center=new Vector3(),at=new Vector3();
  return ({p,phase,forward,age:t,scale=1,stations,velocity},flame,weather,budget=1)=>{
    if(t<0||t>=6.15)return;
    const detail=1/Math.sqrt(budget);
    if(velocity)launch.copy(velocity);
    else launch.copy(forward).multiplyScalar(135);
    if(stations?.length>=2)right.subVectors(stations[1],stations[0]);
    else right.set(-forward.z,0,forward.x);
    if(right.lengthSq()<.0001)right.set(1,0,0);
    right.normalize();
    up.crossVectors(right,forward).normalize();

    // The pressure front leaves the hit point at sound speed. The much
    // slower fireball carries part of the jet's momentum into the wake.
    const wind=6+8*(weather?.storm??weather?.rain??0);
    const lift=t-travel(t,1.55),drift=wind*lift;
    center.copy(p).addScaledVector(launch,travel(t,5.2));
    center.x-=drift;center.z-=drift*.29;center.y+=13*lift;
    if(t<.51){
      const flash=Math.exp(-13*t);
      glow.add(center,scale*(38+132*t),1.53*flash,1,.75,.43);
      glow.add(center,scale*(157+318*t),.53*flash,1,.49,.22,3);
      glow.add(p,5*scale+440*t,.21*(1-fade(.04,.29,t)),.88,.94,1,2);
    }

    // Paired rolls turn in opposite directions about the flight path.
    // As the hot gas slows, higher lobes rise into the faster wind.
    const pairs=Math.max(4,Math.ceil(13*detail));
    for(let i=0;i<2*pairs;i++){
      const part=particles[i],side=i%2?1:-1;
      const age=t-.68*part.delay;
      if(age<=0)continue;
      const opacity=fade(0,.065,age)*(1-fade(1.15+part.arc,4.45+1.54*part.spread,age));
      if(opacity<=0)continue;
      const angle=phase+Math.floor(i/2)*2.39996+.63*part.seed+(3.18+part.arc)*travel(age,.86);
      const expansion=scale*travel(age,2.83);
      const curl=expansion*(23+27*part.spread);
      const buoyancy=.6+.86*part.arc;
      at.copy(p).addScaledVector(launch,travel(t,4.8+4.4*part.spread))
        .addScaledVector(right,side*(39*expansion+curl*Math.cos(angle)))
        .addScaledVector(up,curl*Math.sin(angle))
        .addScaledVector(forward,expansion*part.dir.z*47);
      const shear=drift*(.55+.47*buoyancy);
      at.x-=shear;at.z-=.29*shear;at.y+=13*buoyancy*lift;
      const radius=scale*(3.8+(10+11*part.seed)*(1-Math.exp(-6*age))+3.1*age);
      const heat=(.83+.44*part.arc)*Math.exp(-2.73*age);
      fire.add(at,radius,.9*opacity,age,heat,phase+35*part.seed);
    }

    if(flame>0){
      const radius=scale*(5.6+26*(1-Math.exp(-8.1*t)));
      glow.add(center,2.32*radius,.32*flame,1,.27,.053);
      const count=Math.max(3,Math.ceil(8*detail));
      for(let i=0;i<count;i++){
        const part=particles[40+i];
        at.copy(center).addScaledVector(part.dir,radius*(.13+.36*part.arc));
        const heat=(1.28+.41*part.seed)*Math.exp(-2.08*t);
        fire.add(at,radius*(.48+.26*part.spread),.95*flame,t,heat,phase+part.roll);
      }
    }

    // Denser fuel streams continue past the core before igniting, first
    // on one wing and then the other. Their soot remains after burnout.
    const count=Math.max(2,Math.ceil(6*detail));
    const delay=(phase<0?-1:1)*(.103+.018*Math.sin(phase));
    for(let wing=0;wing<2;wing++){
      const side=wing?1:-1;
      const age=t-(.3+side*delay);
      if(age<=0||age>=4.8)continue;
      center.copy(p).addScaledVector(launch,travel(t,3.39));
      if(stations?.[wing])center.add(stations[wing]);
      else center.addScaledVector(right,side*5.4*scale);
      center.addScaledVector(right,side*scale*38*travel(t,2.72));
      center.x-=drift;center.z-=drift*.29;center.y+=10*(age-travel(age,1.9));
      const ignition=fade(0,.054,age),burn=ignition*(1-fade(.09,.78,age));
      const width=scale*(3+15*(1-Math.exp(-9*age))+2.7*age);
      if(burn>0)glow.add(center,2.56*width,.41*burn,1,.36,.078);
      for(let i=0;i<count;i++){
        const part=particles[66+wing*6+i];
        at.copy(center).addScaledVector(part.dir,width*(.17+.62*part.arc));
        const heat=(1.12+.4*part.seed)*Math.exp(-2.32*age);
        const opacity=.89*ignition*(1-fade(1.03,3.68+part.arc,age));
        fire.add(at,width*(.54+.36*part.spread),opacity,age,heat,phase+part.roll);
      }
    }
  };
}
