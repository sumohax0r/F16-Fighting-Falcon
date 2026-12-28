// Transfer progress covers flight scenery and audio, including responses
// served from the browser cache. Expected lengths keep the denominator
// stable when the server is streaming without Content-Length.
export const flightAssets={
  'fjord.bin':8256314,'granite.png':3895765,
  'sfx/turbine.mp3':207884,'sfx/ignition.mp3':68012,'sfx/exhaust.mp3':228140,
  'sfx/northcoast.mp3':352076,'sfx/reheat.mp3':85436,'sfx/boom.mp3':85580
};
const sizes={...flightAssets},loaded={};
let stage='Loading flight data',scheduling=false,observe=null;
let firstRequest=null;
// Count the bytes delivered to the loader, including cached responses.
// Keep the last estimate during shader compilation, when bytes stop.
export function transferMeter(){
  let previous=0,stamp=0,rate=0;
  return (bytes,now,started)=>{
    if(started===null||!bytes)return 0;
    if(previous>bytes){previous=stamp=rate=0}
    const seconds=(now-(stamp||started))*.001;
    if(bytes>previous&&seconds>0){
      const sample=(bytes-previous)/Math.max(.016,seconds);
      rate=rate?rate+(sample-rate)*(1-Math.exp(-seconds/.38)):sample;
      previous=bytes;stamp=now;
    }
    return rate;
  };
}
const measured=transferMeter();
export function watchDownloads(fn){observe=fn;report()}
export function report(){
  if(!observe||scheduling)return;
  scheduling=true;
  requestAnimationFrame(()=>{
    scheduling=false;
    const sum=list=>Object.values(list).reduce((a,v)=>a+v,0);
    const bytes=sum(loaded);
    observe(bytes,sum(sizes),stage,measured(bytes,performance.now(),firstRequest));
  });
}
export function preparing(description){
  stage=description;report();
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
}
export async function flightResource(name){
  firstRequest??=performance.now();
  loaded[name]=0;report();
  try{
    const response=await fetch(new URL('./'+name,import.meta.url));
    if(!response.ok)throw new Error('Unavailable flight asset '+name);
    const size=Number(response.headers.get('content-length'));
    if(size>0&&!response.headers.get('content-encoding'))sizes[name]=size;
    if(!response.body||!globalThis.TransformStream){
      const data=await response.arrayBuffer();
      sizes[name]=loaded[name]=data.byteLength;report();
      return new Response(data,{headers:response.headers});
    }
    const stream=response.body.pipeThrough(new TransformStream({
      transform(chunk,control){
        loaded[name]+=chunk.byteLength;
        sizes[name]=Math.max(sizes[name]||0,loaded[name]);report();control.enqueue(chunk);
      },
      flush(){sizes[name]=loaded[name];report()}
    }));
    return new Response(stream,{headers:response.headers});
  }catch(err){
    if(name.startsWith('sfx/')){sizes[name]=loaded[name];report()}
    throw err;
  }
}
export async function skyImage(name){
  const response=await flightResource(name),blob=await response.blob();
  const image=new Image();image.decoding='async';
  const url=URL.createObjectURL(blob);
  try{
    image.src=url;
    await image.decode();
    return image;
  }finally{URL.revokeObjectURL(url)}
}
