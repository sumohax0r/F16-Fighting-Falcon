// Development only. Use the current city plans rather than a synthetic grid.
// Both paths compact the same local-space boxes. They replace neither the
// neighbourhood batching in skyline.js nor the forest tile broad phase.
import {cities,cityPlan} from '../../dist/skyline-plan.js';
import {Frustum,Matrix4,PerspectiveCamera} from '../../dist/three.core.min.js';

export function cityPass(city){
  const {lots,trees}=cityPlan(city),boxes=new Float32Array(8*(lots.length+trees.length));
  let at=0;
  function add(x,y,z,w,h,d){
    x-=city.x;y-=city.y;z-=city.z;
    boxes.set([x-w/2,y,z-d/2,1,x+w/2,y+h,z+d/2,1],at);at+=8;
  }
  for(const lot of lots)add(lot.x,city.y,lot.z,lot.wx??lot.w,lot.h,lot.wz??lot.d);
  for(const [x,y,z,h,w] of trees)add(x,y,z,w,h,w);

  const views=[],cam=new PerspectiveCamera(49,16/9,1.2,62000);
  const matrix=new Matrix4(),frustum=new Frustum();
  // Approach, avenue pass, climbing turn, high orbit. Use the same poses
  // for each city so differences in visibility come from the actual plans.
  for(let i=0;i<24;i++){
    const t=i/23,a=3.2*Math.max(0,t-.52),turn=Math.sin(a);
    cam.position.set(340*turn,110+2200*turn*turn,1950-3780*t);
    cam.lookAt(-620*turn,55,cam.position.z-1600+3000*turn);
    cam.rotateZ(-.77*Math.sin(2*a));
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    const planes=new Float32Array(24);
    frustum.planes.forEach(({normal,constant},j)=>planes.set([...normal,constant],4*j));
    views.push(planes);
  }
  return {city:city.name,buildings:lots.length,trees:trees.length,boxes,views};
}

export function compact(boxes,planes,ids){
  let count=0;
  next: for(let i=0;i<boxes.length;i+=8){
    for(let p=0;p<24;p+=4){
      const x=planes[p],y=planes[p+1],z=planes[p+2];
      if(x*boxes[i+(x>=0?4:0)]+y*boxes[i+(y>=0?5:1)]+
         z*boxes[i+(z>=0?6:2)]+planes[p+3]<0)continue next;
    }
    ids[count++]=i/8;
  }
  return count;
}

// As in dense-gpu.js, reserve one span per workgroup. The first 16 bytes
// are a drawIndirect header. Only the instance count changes between runs.
const shader=`
struct Bounds { lo:vec4f, hi:vec4f }
struct Visible {
  vertices:u32, count:atomic<u32>, firstVertex:u32, firstInstance:u32,
  ids:array<u32>
}
@group(0) @binding(0) var<storage,read> boxes:array<Bounds>;
@group(0) @binding(1) var<uniform> planes:array<vec4f,6>;
@group(0) @binding(2) var<storage,read_write> result:Visible;
var<workgroup> tally:atomic<u32>;
var<workgroup> firstSlot:u32;
@compute @workgroup_size(128)
fn cull(@builtin(global_invocation_id) id:vec3u,@builtin(local_invocation_index) lane:u32){
  var keep=id.x<arrayLength(&boxes);
  var slot:u32;
  if(keep){
    let box=boxes[id.x];
    for(var k=0u;k<6u;k++){
      let p=planes[k];
      if(dot(p,select(box.lo,box.hi,p>=vec4f(0.)))<0.){keep=false;break;}
    }
    if(keep){slot=atomicAdd(&tally,1u);}
  }
  workgroupBarrier();
  if(lane==0u){
    let n=atomicLoad(&tally);
    if(n>0u){firstSlot=atomicAdd(&result.count,n);}
  }
  workgroupBarrier();
  if(keep){result.ids[firstSlot+slot]=id.x;}
}`;

// Workgroups may finish in any order. Require every ID exactly once.
export function checkVisible(actual,expected){
  if(actual.length!==expected.length||actual.slice().sort().some((id,i)=>id!==expected[i]))
    throw Error('GPU visibility disagrees with CPU');
}

async function gpuPass(device,pipeline,{boxes,views},expected){
  const {queue}=device,U=GPUBufferUsage,n=boxes.length/8,resources=[];
  const align=device.limits.minStorageBufferOffsetAlignment;
  const stride=Math.ceil((16+4*n)/align)*align;
  function buffer(size,usage,data){
    const b=device.createBuffer({size,usage});
    resources.push(b);
    if(data)queue.writeBuffer(b,0,data);
    return b;
  }
  try{
    const scene=buffer(boxes.byteLength,U.STORAGE|U.COPY_DST,boxes);
    const outputs=buffer(stride*views.length,U.STORAGE|U.INDIRECT|U.COPY_SRC|U.COPY_DST);
    const readback=buffer(outputs.size,U.COPY_DST|U.MAP_READ);
    const groups=views.map((planes,i)=>{
      queue.writeBuffer(outputs,i*stride,new Uint32Array([36,0,0,0]));
      const camera=buffer(planes.byteLength,U.UNIFORM|U.COPY_DST,planes);
      return device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:scene}},
        {binding:1,resource:{buffer:camera}},
        {binding:2,resource:{buffer:outputs,offset:i*stride,size:stride}}
      ]});
    });
    async function batch(check=false){
      const start=performance.now();
      const encoder=device.createCommandEncoder();
      for(const [i,group] of groups.entries()){
        encoder.clearBuffer(outputs,i*stride+4,4);
        const pass=encoder.beginComputePass();
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);
        pass.dispatchWorkgroups(Math.ceil(n/128));pass.end();
      }
      if(check)encoder.copyBufferToBuffer(outputs,0,readback,0,outputs.size);
      queue.submit([encoder.finish()]);
      await queue.onSubmittedWorkDone();
      if(check){
        await readback.mapAsync(GPUMapMode.READ);
        const bytes=readback.getMappedRange();
        for(const [i,ref] of expected.entries()){
          const data=new Uint32Array(bytes,i*stride,n+4);
          if(data[1]>n)throw Error('Overflow in visibility buffer');
          checkVisible(data.subarray(4,4+data[1]),ref);
        }
        readback.unmap();
      }
      return (performance.now()-start)*1000/views.length;
    }
    await batch(true);
    const samples=[];
    for(let i=0;i<11;i++)samples.push(await batch());
    await batch(true);
    return median(samples);
  }finally{
    for(const item of resources)item.destroy();
  }
}

function median(samples){return Number(samples.sort((a,b)=>a-b)[samples.length>>1].toFixed(2))}

export async function runLab(gpu,progress=()=>{}){
  const adapter=await gpu?.requestAdapter({powerPreference:'high-performance'});
  const device=await adapter?.requestDevice();
  const results=[];
  try{
    const pipeline=await device?.createComputePipelineAsync({
      layout:'auto',compute:{module:device.createShaderModule({code:shader}),entryPoint:'cull'}
    });
    for(const city of cities){
      progress(city.name);
      const scene=cityPass(city),{views,boxes,buildings,trees}=scene;
      const ids=new Uint32Array(buildings+trees);
      const expected=views.map(p=>ids.slice(0,compact(boxes,p,ids)));
      const visible=expected.reduce((n,ref)=>n+ref.length,0);
      const samples=[];
      for(let i=0;i<14;i++){
        const start=performance.now();
        let count=0;
        for(const view of views)count+=compact(boxes,view,ids);
        if(count!==visible)throw Error('Unstable CPU result');
        if(i>=3)samples.push((performance.now()-start)*1000/views.length);
      }
      const gpuUs=device?await gpuPass(device,pipeline,scene,expected):null;
      results.push({city:city.name,buildings,trees,views:views.length,
        meanVisible:Math.round(visible/views.length),cpuUs:median(samples),gpuUs});
    }
    return results;
  }finally{device?.destroy()}
}
