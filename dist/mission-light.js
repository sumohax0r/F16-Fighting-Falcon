// One optional light bake per page. The first visible mission prop starts
// loading it. Models drawn during the request pick it up on a later frame.
let request,table,bytes;
const visited=new WeakSet(),shaded=new WeakSet();

async function load(){
  try{
    const response=await fetch(new URL('./mission-light.bin',import.meta.url));
    if(!response.ok)return;
    const data=new Uint8Array(await response.arrayBuffer());
    const end=data.indexOf(10);
    if(end<1)return;
    const entries=JSON.parse(new TextDecoder().decode(data.subarray(0,end)));
    const payload=data.subarray(end+1);
    for(const entry of Object.values(entries)){
      if(!Array.isArray(entry)||entry.length!==2)return;
      const [offset,count]=entry;
      if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(count)||count<1||
         offset+Math.ceil(count/2)>payload.length)return;
    }
    bytes=payload;
    table=entries;
  }catch{
    // Offline or mismatched assets leave the original vertex paint intact.
  }
}

export function preloadMissionLight(){
  if(typeof window!=='undefined')return request??=load();
}

export function shadeMission(model,kind){
  if(kind==='kite'||visited.has(model))return;
  if(!table){
    if(!request)preloadMissionLight();
    return;
  }
  visited.add(model);
  if(!Object.hasOwn(table,kind))return;
  applyLight(model,table[kind]);
}

function applyLight(model,[offset,count]){
  let body;
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const attrs=mesh.geometry.attributes;
    if(attrs.color&&(!body||attrs.position.count>body.position.count))body=attrs;
  });
  if(body?.position.count!==count)return;
  // Clones and distance tiers can share the same paint across geometries.
  const color=body.color;
  if(color.count!==count||color.itemSize<3||shaded.has(color))return;
  shaded.add(color);
  for(let i=0;i<count;i++){
    const level=(bytes[offset+(i>>1)]>>((i&1)*4))&15;
    const factor=1-.58*level/15;
    color.setXYZ(i,color.getX(i)*factor,color.getY(i)*factor,color.getZ(i)*factor);
  }
  color.needsUpdate=true;
}
