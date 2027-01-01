import {Vector3} from './three.module.js';

const lifetime=1.85;

// Reconstruct the entire strike from its contact time. Seeking across
// touchdown never spawns another cloud or advances a random sequence.
export function strikeRenderer(fire,glow,particles){
  const at=new Vector3(),tail=new Vector3();
  return (event,contact,index,weather,budget=1)=>{
    const t=event.age-contact.age;
    if(t<0||t>=lifetime)return;
    const {p,speed,water}=contact,{material,phase}=event;
    const hard=material==='metal'||material==='ship'||material==='deck';
    const energy=Math.min(1,speed/115),part=particles[index];
    const size=(.45+.85*energy)*(.8+.45*part.arc);
    const count=Math.ceil(4/budget);
    const rain=weather?.rain??weather?.storm??0;
    const drift=(.9+1.7*rain)*t*t,spread=1-Math.exp(-4*t);
    const cover=1-(t/lifetime)**2;
    const angle=phase+part.roll;

    // A low boil stays at the waterline as the crown peels away. Only
    // the mist uses the strike point to soften its edge against the water.
    if(water){
      const travel=size*(1-Math.exp(-1.9*t)),lift=Math.sqrt(size);
      at.set(p.x-drift,p.y+size*(.3+1.1*spread),p.z-.29*drift);
      fire.add(at,size*(1.6+5*spread),.63*cover,t*.48,0,angle,3,p);
      for(let j=0;j<count;j++){
        const w=particles[4*index+j],a=angle+2.4*j;
        const flight=Math.min(lifetime,(.85+.73*w.arc)*lift);
        if(t>=flight)continue;
        const reach=travel*(2.3+5*w.seed);
        at.set(p.x+reach*Math.cos(a)-.4*drift,p.y+.2+4.905*t*(flight-t),
          p.z+reach*Math.sin(a)-.12*drift);
        fire.add(at,size*(.7+1.7*spread),.84*(1-(t/flight)**4),t,0,a+w.seed,3,p);
      }
      return;
    }

    const hot=(contact.first??index===0)&&speed>35,fuel=material==='fuel';
    const flare=hot?Math.exp(-t*(fuel?5:10)):0;
    at.set(p.x-drift,p.y+size*(.4+3*t),p.z-.29*drift);
    fire.add(at,size*(1.5+4*spread),.64*cover,t,flare,angle,hard||hot||fuel?0:4);
    if(flare>.003)glow.add(at,10*size,.83*flare,1,.43,.09);
    for(let j=0;j<count;j++){
      const w=particles[4*index+j],a=angle+2.4*j,dx=Math.cos(a),dz=Math.sin(a);
      const reach=size*(2.3+4.3*w.seed)*spread;
      at.set(p.x+dx*reach-drift,p.y+size*(.35+2.2*w.arc*spread),p.z+dz*reach-.29*drift);
      fire.add(at,size*(.8+2.8*spread),cover*(hard?.31:.57)*(1-.43*rain),t*.62,0,a+w.seed,4);

      // Hot metal skips once. Draw the streak from two samples on the
      // same arc, shortening its tail at the bounce to keep it above ground.
      if(speed<22||material==='soil'||(!hard&&j>1))continue;
      const flight=.39+.44*w.spread,skip=t>flight;
      const age=skip?t-flight:t,duration=flight*(skip?.41:1);
      if(age>=duration)continue;
      const v=size*(8+17*w.seed),run=v*(skip?flight+.52*age:t);
      const lag=Math.min(.078,age),back=run-v*lag*(skip?.52:1);
      at.set(p.x+dx*run,p.y+.13+4.905*age*(duration-age),p.z+dz*run);
      tail.set(p.x+dx*back,p.y+.13+4.905*(age-lag)*(duration-age+lag),p.z+dz*back);
      glow.add(at,.49*size,energy*(1-t/(1.41*flight)),1,.45+.29*w.arc,.09,1,tail);
    }
  };
}
