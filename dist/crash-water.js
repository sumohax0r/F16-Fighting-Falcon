const tau=2*Math.PI;

// Scheduled once per strike. Even the hardest impact uses only 126 puffs.
export function scheduleWater({shock,velocity,speedAt,puff,radial,originAt,between}){
  const rim=20+Math.round(16*shock),jets=7+Math.round(8*shock);
  const mist=14+Math.round(16*shock),size=1+.75*shock;

  // Match the expanding foam ring on the water, breaking its edge into
  // uneven low sheets that carry a little of the aircraft's momentum.
  const front=.89*(11+21*shock);
  for(let i=0;i<rim;i++){
    const angle=tau*(i+between(-.4,.4))/rim;
    puff(2,between(0,.054),between(.68,1.13)+.42*shock,originAt(0,.78),
      radial(angle,front*between(.78,1.24),between(3.6,6.1)*size,velocity*.08),
      between(1.7,3.1)*size,between(.34,.72),between(.56,.86),8,.89);
  }

  // Each crown jet has a fast tip and two successively lower shoulders.
  // Solve the renderer's drag and gravity trajectory for a chosen flight
  // time so the returning tip kicks up foam exactly where it lands.
  const gravity=9.81,drag=.68;
  for(let i=0;i<jets;i++){
    const angle=tau*(i+between(-.35,.35))/jets;
    const t=between(.012,.28),origin=originAt(t,.86);
    const flight=between(1.04,1.48)*(1+.95*shock);
    const travel=-Math.expm1(-drag*flight)/drag;
    const lift=.5*gravity*flight*flight/travel;
    const speed=between(2.3,5.6)*size,along=Math.min(velocity,speedAt(t))*.17;
    const tip=radial(angle,speed,lift,along);
    puff(2,t,flight,origin,tip,between(1.1,1.9)*size,between(1.4,2.1),.82,gravity,drag);
    for(let j=1;j<=2;j++){
      const fraction=1-.29*j;
      puff(2,t+.034*j,flight*Math.sqrt(fraction),origin,
        radial(angle+between(-.14,.14),speed*fraction,lift*fraction,along),
        between(1.6,2.5)*size,between(1.21,1.83),.73,gravity,drag);
    }
    const landing=origin.clone().addScaledVector(tip,travel);
    landing.y=origin.y;
    puff(2,t+flight,between(.69,1.16),landing,radial(angle,between(2,5),between(2.4,3.8)),
      between(1.4,2.31)*size,between(.3,.56),between(.33,.55),4.6,1.18);
  }

  // Light spindrift hangs over the moving contact long after the crown falls.
  for(let i=0;i<mist;i++){
    const t=between(.14,.85);
    puff(2,t,between(2.24,3.43)+.68*shock,originAt(t,1.68),
      radial(between(0,tau),between(1.2,4.8)*size,between(2.2,4.6)*size,.92),
      between(2.4,4.3)*size,between(.5,.93),between(.15,.34),.26,.91);
  }
}
