import {cities} from './skyline-plan.js';

// Chart labels sit on the feature ahead of the aircraft, in survey metres.
const [port,summit,solana]=cities;
function approach(name,focus,brief,pos,hdg,speed=195,throttle=.56){
  const feet=Math.round(pos[1]*3.28084).toLocaleString('en-US');
  return {name,focus,brief:feet+' ft · '+brief,start:{pos,hdg,speed,throttle}};
}
export const regionStarts=[
  approach('Palm Isles',[-21400,17400],'Skim the tropical coast',[-28400,675,20100],65),
  approach('Redrock Canyon',[33000,16000],'Cross the desert gorge',[26500,1250,16000],90),
  approach('Frost Crown',[29000,-38000],'Circle the ice cap',[23000,2900,-33100],15,224,.69),
  approach('Cedar Range',[-15000,-24000],'Follow a forest valley',[-14400,1550,-27000],189),
  approach('Needle Peaks',[41000,-11000],'Trace the eastern ridge',[45000,1550,-5000],0),
  approach('Sable River',[-25310,-27400],'Bank over the oxbows',[-25310,450,-23700],0),
  approach(solana.name,null,'Fly between the towers',[solana.x,solana.y+280,solana.z+1020],0,162,.48),
  approach(port.name,null,'Buzz the waterfront towers',[port.x-1060,port.y+147,port.z+4],90,260,.72),
  approach(summit.name,null,'Follow the south avenue',[summit.x,summit.y+198,summit.z-1060],180,181,.49)
];
