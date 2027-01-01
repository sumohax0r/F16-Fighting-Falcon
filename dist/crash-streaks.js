const {cos,sin,round,min,PI}=Math;
const tau=2*PI;

// Schedule only at impact. The shared streak renderer integrates drag and
// gravity from the launch time, including when the replay seeks backwards.
export function scheduleStreaks({water,air,blast,scrape,pavement,shock,velocity,speedAt,
  originHeight,radial,originAt,between,flares}){
  function emit(start,vel,life,width,dragK,gravity,ember=false){
    const origin=originAt(start,blast?1.15:water?.86:1.42,blast?originHeight:.132);
    flares.push({vel,life,width,dragK,gravity,start,origin,ember,seed:between(0,1)});
  }

  if(water){
    const jets=7+round(8*shock),drops=19+round(12*shock);
    // A ragged crown with fast low sheets peeling away from its base.
    for(let i=0;i<jets;i++){
      const angle=tau*(i+between(-.24,.24))/jets;
      const delay=between(.012,.21),lift=between(8,12)*(1+1.91*shock);
      const speed=between(3.8,6.6)*(1+.75*shock);
      for(let j=0;j<drops;j++){
        const sheet=j%3===0;
        const t=sheet?between(0,.064):delay+between(0,.08);
        const a=angle+between(-1,1)*(sheet?.46:.14);
        const out=sheet?between(8,14)*(1+shock*1.4):speed*between(.73,1.43);
        const up=sheet?between(3,7)*(1+.64*shock):lift*between(.61,1.13);
        const vel=radial(a,out,up,min(velocity,speedAt(t))*(sheet?.08:.17));
        emit(t,vel,sheet?between(.72,1.62):between(1.35,2.24)+shock,
          between(.014,.067),between(.65,.93),9.81);
      }
    }
    return;
  }

  if(blast){
    const jets=8+round(4*shock),sparks=22+round(13*shock);
    const phase=between(0,tau),power=.58+.42*shock;
    // Each fracture ejects a narrow fan. The surface blocks downward jets
    // while an airborne breakup can scatter fragments below the fuselage.
    for(let i=0;i<jets;i++){
      const angle=phase+tau*(i+between(-.39,.39))/jets;
      const pitch=air?between(-.98,.98):between(.14,.72);
      const delay=between(0,.083),speed=between(38,68)*power;
      for(let j=0;j<sparks;j++){
        const fountain=j%4===0;
        const t=fountain?between(.09,air?1.18:1.65):delay+between(0,.064);
        const a=angle+between(-1,1)*(fountain?.61:.103);
        const elevation=fountain?between(.85,1.48):pitch+between(-.12,.12);
        const impulse=fountain?between(8,26)*power:speed*between(.42,1.05);
        const carry=speedAt(t)*(air?.68:.32);
        const vel=radial(a,impulse*cos(elevation),impulse*sin(elevation),carry);
        emit(t,vel,fountain?between(.91,2.27):between(.59,1.54),
          between(.014,.057),fountain?between(.91,1.72):between(.58,1.09),10.33,fountain);
      }
    }
    return;
  }

  // The contact overtakes the low spray as the airframe skids to a stop.
  if(velocity<=3)return;
  const count=round((pavement?406:218)*min(1,(velocity-3)/83+.33*shock));
  for(let i=0;i<count;i++){
    const t=3.12*(i+between(0,1))/count;
    const v=speedAt(t),strength=min(1,v/52);
    if(v<3)continue;
    const vel=radial(between(0,tau),between(.72,8.82)*strength,
      between(.65,4.64)*strength,v*between(.09,.59));
    // Soil scrapes throw only dirt. Hard strikes can mix in hot flecks.
    const ember=i%4===0&&(pavement||!scrape);
    emit(t,vel,between(.19,.83),between(.011,.032),between(.89,2.2),13.52,ember);
  }
}
