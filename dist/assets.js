// The startup meter listens only while the menu is being prepared. Offscreen
// renders and later in-game fetches can use the native response directly.
let progress;
export function watchDownloads(listener){progress=listener}
export function preparing(){
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
}
export async function flightResource(name){
  try{
    const response=await fetch(new URL('./'+name,import.meta.url));
    if(!response.ok)throw new Error('Unavailable flight asset '+name);
    if(!progress)return response;
    const size=response.headers.get('content-encoding')?0:Number(response.headers.get('content-length'));
    let received=0;
    progress(name,0,size);
    if(!response.body||!globalThis.TransformStream){
      const data=await response.arrayBuffer();
      progress?.(name,data.byteLength,data.byteLength,true);
      return new Response(data,{headers:response.headers});
    }
    const stream=response.body.pipeThrough(new TransformStream({
      transform(chunk,control){
        received+=chunk.byteLength;
        progress?.(name,received,size);
        control.enqueue(chunk);
      },
      flush(){progress?.(name,received,received,true)}
    }));
    return new Response(stream,{headers:response.headers});
  }catch(err){
    progress?.(name,0,0,true);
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
