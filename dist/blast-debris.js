// Bake the whole scatter into one mono source so a blast needs no per-hit nodes.
export function debrisBuffer(ctx,metal){
  const rate=24000,buffer=ctx.createBuffer(1,1.2*rate,rate);
  const data=buffer.getChannelData(0);
  let seed=metal?6041:9127;
  const rand=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;

  function strike(time,power,hz,decay,cut){
    const start=Math.round(time*rate),step=2*Math.PI*hz/rate;
    const drop=Math.exp(-1/(rate*decay));
    let grain=0,env=1;
    for(let i=start;i<data.length&&env>.001;i++,env*=drop){
      const j=i-start,phase=j*step;
      grain+=cut*(2*rand()-1-grain);
      // The hard contact dies first, leaving the sheet or stone vibrating.
      const body=metal
        ? .3*Math.sin(phase)+.23*Math.sin(2.17*phase)+.16*env*Math.sin(3.86*phase)
        : .19*Math.sin(phase)+.11*Math.sin(1.64*phase);
      const noise=metal?1.45*env*env*grain:2.7*grain;
      data[i]+=power*Math.min(1,j/10)*env*(body+noise);
    }
  }
  if(metal){
    // Each piece keeps its own resonances as it skips closer to the ground.
    for(const at of [0,.031,.087,.162,.213,.34,.418,.604,.795]){
      const hz=470+1260*rand(),decay=.016+.027*rand();
      let time=at,gap=.1+.16*rand(),power=(.68+.32*rand())*(1-.84*at);
      for(let hit=0;hit<4;hit++){
        strike(time,power,hz,decay,.69);
        time+=gap;
        gap*=.48+.19*rand();
        power*=.54;
      }
    }
  }else{
    // Slabs buckle in clusters. Smaller fragments keep falling after them.
    for(const at of [0,.063,.192,.265,.32,.505,.69]){
      for(let k=0;k<4;k++){
        const time=at+.103*rand()**2;
        strike(time,(1-time)*(.54+.46*rand()),73+158*rand(),.028+.034*rand(),.066+.08*rand());
      }
    }
    for(let k=0;k<144;k++){
      const time=1.15*rand();
      strike(time,(1.2-time)*(.054+.18*rand()**2),420+1650*rand(),.002+.007*rand(),.48);
    }
  }
  let peak=.001,dc=0;
  for(let i=0;i<data.length;i++){
    dc+=.006*(data[i]-dc);
    data[i]=(data[i]-dc)*Math.min(1,i/48,(data.length-1-i)/1200);
    peak=Math.max(peak,Math.abs(data[i]));
  }
  for(let i=0;i<data.length;i++)data[i]*=.8/peak;
  return buffer;
}
