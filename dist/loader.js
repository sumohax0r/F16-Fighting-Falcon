import sizes from './initial-sizes.js';
import {watchDownloads} from './assets.js';
import {loadMeter} from './load-meter.js';

const byId=id=>document.getElementById(id);
const mb=bytes=>(bytes/1e6).toFixed(1);
function startup(){
  const base=new URL('./',import.meta.url).href;
  const picture=document.querySelector('#startScene picture');
  const selected=[...picture.querySelectorAll('source')].find(source=>matchMedia(source.media).matches);
  const poster=selected?.srcset||picture.querySelector('img').getAttribute('src');
  const expected={...sizes};
  for(const name of Object.keys(expected))if(name.startsWith('title-')&&name!==poster)delete expected[name];

  const meter=loadMeter(expected,base);
  let observer,frame,seen=0;
  // Bootstrap from the buffered requests before the module executed. Poll
  // only during loading on browsers without PerformanceObserver.
  function collect(){
    const entries=performance.getEntriesByType?.('resource')||[];
    for(;seen<entries.length;seen++)meter.record(entries[seen]);
  }
  function render(done=false){
    frame=0;
    if(!observer)collect();
    const {loaded,total,downloaded}=meter.snapshot(performance.getEntriesByType?.('navigation')?.[0],done);
    const label=mb(loaded)+' / '+mb(total)+' MB loaded';
    const network=downloaded===null?'':mb(downloaded)+' MB downloaded';
    for(const [id,bytes] of [['start','startBytes'],['load','flightBytes']]){
      byId(bytes).textContent=label;
      byId(id+'Progress').value=loaded/Math.max(1,total);
      byId(id+'Network').textContent=network;
    }
  }
  function schedule(){frame||=requestAnimationFrame(()=>render())}
  collect();
  if(globalThis.PerformanceObserver){
    observer=new PerformanceObserver(list=>{
      list.getEntries().forEach(meter.record);
      schedule();
    });
    observer.observe({entryTypes:['resource']});
  }
  watchDownloads((...args)=>{meter.stream(...args);schedule()});
  render();
  return ()=>{
    observer?.takeRecords().forEach(meter.record);
    observer?.disconnect();
    watchDownloads(null);
    cancelAnimationFrame(frame);
    render(true);
    // A warm sortie only initializes the simulation. Do not present the
    // entire initial download again each time the player starts a flight.
    document.querySelector('#loading .loadMeter').hidden=true;
  };
}
let finish=startup();
export function finishStartup(){
  finish?.();
  finish=null;
}
