import {position} from './flight.js';
import roof from './roof.js';
import deck from './deck-sortie.js';
import {voice,reckoning} from './identity.js';
import manifest from './manifest.js';
import ferry from './ferry.js';
import escort from './after-hours.js';
import relay from './switchback.js';

import flight20 from './night-shift.js';
import flight21 from './breakwater.js';
import flight22 from './dead-air.js';
import flight23 from './double.js';
import flight24 from './long-fuse.js';
import flight25 from './whitewater.js';
import flight26 from './ch01.js';
import flight27 from './ch02.js';
import flight28 from './ch03.js';
import flight29 from './ch04.js';
import flight30 from './ch05.js';
import flight31 from './ch06.js';
import flight32 from './ch07.js';
import flight33 from './ch08.js';
import flight34 from './ch09.js';
import flight35 from './ch10.js';
import flight36 from './ch11.js';
import flight37 from './ch12.js';
import flight38 from './ch13.js';
import flight39 from './ch14.js';
import flight40 from './ch15.js';
import {storyScript} from './story-script.js';
import {transmit} from './operations.js';
import {startStorySight,updateStorySight} from './seeker.js';
import {trackAircraft,recordAircraftLosses} from './burst-motion.js';

const flights=[roof,deck,voice,manifest,ferry,escort,relay,reckoning,
  flight20,flight21,flight22,flight23,flight24,flight25,
  flight26,flight27,flight28,flight29,flight30,
  flight31,flight32,flight33,flight34,flight35,
  flight36,flight37,flight38,flight39,flight40];

export const storyMissions=flights.map(({spec},i)=>{
  const chapter=storyScript[i-14]; // chapter one starts at mission 26
  return chapter?{...spec,order:chapter.order.join(' · ')}:spec;
});

export function prepareStoryFlight(m,settings){
  const flight=flights[m.id-12];
  if(!flight)return;
  m.path=flight.spec.route.map(point=>position(...point));
  m.target=m.path[0];
  const s=m.storyFlight={actors:[],label:'',status:'',reward:'',clean:false,
    flags:m.id<=16||m.id>=26?{...settings?.storyFlags}:{}};
  flight.prepare(m,s);
}

export function tickStoryFlight(f,m,dt,play,toast,ground){
  startStorySight(m);
  m.button='';m.ready=false;m.aim=0;m.warning='';
  const actors=m.storyFlight.actors,first=m.impacts?.length??0;
  trackAircraft(actors);
  flights[m.id-12].tick(f,m,dt,play,toast,ground,m.storyFlight);
  recordAircraftLosses(actors,m.impacts,first,dt);
  if(!f.failure)updateStorySight(m);
  const chapter=storyScript[m.id-26],s=m.storyFlight;
  if(chapter){
    if(s.beat>(s.voiced??0)){
      const call=chapter.calls[s.callOrder?.[s.beat-1]??s.beat-1];
      if(call)transmit(m,f,call.join(' · '),5);
      s.voiced=s.beat;
    }
    if(m.done&&!f.failure)s.flags['c'+String(m.id-25).padStart(2,'0')]=!!s.clean;
  }
  m.action=false;
  if(m.done||f.failure){
    m.ready=false;m.button='';
    if(m.done)m.ratio=1;
  }
}
