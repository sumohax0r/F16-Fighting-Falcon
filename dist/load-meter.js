// Resource Timing measures the response body after HTTP decompression (what
// the game receives) and before it (what came over the wire). transferSize
// includes browser-estimated headers, so only use it to identify cache hits.
function payload(entry){
  // A revalidated memory/disk hit can expose the cached 200 status with
  // only Resource Timing's fixed 300-byte overhead and no new body.
  if(!entry?.transferSize||entry.transferSize===300||entry.responseStatus===304||entry.deliveryType==='cache')return 0;
  return entry.encodedBodySize||0;
}
export function loadMeter(expected,base){
  const pending=new Map(Object.entries(expected)),streams=new Map(),timed=new Set();
  let loaded=0,downloaded=0,measurable=false;
  function record(entry){
    if(!entry.name.startsWith(base))return;
    const path=entry.name.slice(base.length).split(/[?#]/,1)[0];
    if(!path||/^(?:multiplayer|admin)\//.test(path))return;
    if(entry.responseStatus>=400){pending.delete(path);return}
    if(entry.decodedBodySize>0){
      // A preload and the game's subsequent stream can describe the same
      // bytes. Prefer the completed browser measurement in either order.
      timed.add(path);
      streams.delete(path);
      pending.delete(path);
      loaded+=entry.decodedBodySize;
      if(Number.isFinite(entry.transferSize)&&Number.isFinite(entry.encodedBodySize)){
        measurable=true;
        downloaded+=payload(entry);
      }
    }
  }
  function stream(path,received,size,done){
    if(timed.has(path))return;
    streams.set(path,received);
    if(done)pending.delete(path);
    else if(size>0)pending.set(path,size);
  }
  function snapshot(nav,done=false){
    let bytes=loaded+(nav?.decodedBodySize||0),remaining=0;
    for(const amount of streams.values())bytes+=amount;
    if(!done)for(const [path,size] of pending)remaining+=Math.max(0,size-(streams.get(path)||0));
    return {loaded:bytes,total:bytes+remaining,downloaded:measurable?downloaded+payload(nav):null};
  }
  return {record,stream,snapshot};
}
