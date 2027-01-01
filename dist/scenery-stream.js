// Each local survey is a 1 + 4 + 16 page quadtree. Level 0 supplies the
// whole district, even when the network can't keep up with a low pass.
import {DataArrayTexture,LinearFilter,Vector2} from './three.module.js';
import {scenerySites} from './scenery-sites.js';

const count=21,overviewReach=16000,midReach=8800;

// Only one survey can be in range at a time. One array sampler covers all
// levels. Parent samples handle minification instead of regenerating mipmaps
// for the entire GPU array every time a new page arrives.
export const sceneryGLSL=`
uniform highp sampler2DArray sceneryTiles;
uniform vec2 sceneryCenter,sceneryPages[${count}];
uniform float scenerySize;
uniform vec4 sceneryEdges[${count}],scenerySides[${count}];
vec4 sceneryRead(int index,vec2 uv,float weight){
  vec2 page=sceneryPages[index];
  if(page.y*weight<=0.)return vec4(0.);
  // A border without a resident neighbour fades to its parent. Once both
  // pages are present, sample through the four shared gutter texels.
  float a=page.y;
  vec4 border=sceneryEdges[index];
  if(any(lessThan(border,vec4(a)))){
    // The diagonal only affects its own corner. A distant, unloaded
    // neighbour must not blur an entire 7 km seam through the valley.
    vec2 high=step(vec2(.5),uv);
    vec2 ends=mix(border.xy,border.zw,high.x);
    vec4 sides=scenerySides[index];
    vec2 direct=mix(sides.xy,sides.zw,high);
    vec2 t=smoothstep(vec2(0.),vec2(.05),min(uv,1.-uv));
    float end=mix(ends.x,ends.y,high.y);
    a=mix(mix(end,direct.y,t.x),mix(direct.x,a,t.x),t.y);
  }
  // Four pixels of overlap per 256 interior texels at either resolution.
  vec2 st=(uv*64.+1.)/66.;
  return vec4(textureLod(sceneryTiles,vec3(st,page.x),0.).rgb,a*weight);
}
vec4 scenerySample(vec2 xz){
  vec2 p=(xz-sceneryCenter)/scenerySize;
  float edge=max(abs(p.x),abs(p.y));
  if(sceneryPages[0].y<=0.||edge>=.5)return vec4(0.);
  vec2 uv=p+.5;
  float r=length(vec3(xz-cameraPosition.xz,.38*cameraPosition.y));
  float cover=sceneryPages[0].y*smoothstep(0.,1120.,(.5-edge)*scenerySize)*(1.-smoothstep(11500.,15400.,r));
  if(cover<=0.)return vec4(0.);
  vec4 fine=vec4(0.),mid=vec4(0.);
  if(r<3450.){
    ivec2 cell=ivec2(uv*4.);
    fine=sceneryRead(5+cell.x+cell.y*4,fract(uv*4.),1.-smoothstep(2250.,3450.,r));
    if(fine.a>=1.)return vec4(fine.rgb,cover);
  }
  if(r<8500.){
    ivec2 cell=ivec2(uv*2.);
    mid=sceneryRead(1+cell.x+cell.y*2,fract(uv*2.),1.-smoothstep(5350.,8500.,r));
  }
  vec3 rgb=mid.rgb;
  if(mid.a<1.)rgb=mix(sceneryRead(0,uv,1.).rgb,rgb,mid.a);
  return vec4(mix(rgb,fine.rgb,fine.a),cover);
}`;

// Detached from the launch meter. These requests are optional, low
// priority and coalesced by the browser's normal, versioned HTTP cache.
async function loadTile(path,signal,side,sourceSide){
  const response=await fetch(new URL(path,import.meta.url),{signal,priority:'low'});
  if(!response.ok)throw new Error('Missing survey page');
  const image=await createImageBitmap(await response.blob());
  try{
    if(signal.aborted)throw new Error('Survey fetch cancelled');
    if(image.width!==sourceSide||image.height!==sourceSide)throw new Error('Invalid survey dimensions');
    const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(side,side):document.createElement('canvas');
    canvas.width=canvas.height=side;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0,side,side);
    return ctx.getImageData(0,0,side,side).data;
  }finally{image.close()}
}

function survey(site){
  const pages=[];
  for(let level=0;level<=2;level++){
    const n=1<<level,width=site.size/n;
    for(let z=0;z<n;z++)for(let x=0;x<n;x++){
      const parent=level?pages[(level===1?0:1)+(x>>1)+(z>>1)*(n>>1)]:null;
      pages.push({
        path:`scenery/v1/${site.name}/${level}-${x}-${z}.webp`,level,n,x,z,parent,
        cx:site.x+(x+.5-n*.5)*width,cz:site.z+(z+.5-n*.5)*width,half:width*.5,
        slot:-1,age:0,used:0,score:Infinity,wanted:false,
        request:null,pixels:null,retry:0,backoff:3
      });
    }
  }
  // The larger Glacier pages span 7,168 m, wider than the entire
  // 6,900 m fine-detail footprint. Four visible layers and one lookahead
  // layer therefore cover even a turn across a four-way tile junction.
  const large=site.tileSize>256;
  // Keep a narrow margin around the 3450 m blend. The flight vector
  // already handles forward lookahead. A larger radius churns the LRU
  // with pages on the far side of hairpins before they can be seen.
  return {site,pages,sourceSide:site.tileSize*66/64,capacity:large?10:17,fineReach:large?3550:3650};
}
function distance(page,x,z){
  const dx=Math.max(0,Math.abs(page.cx-x)-page.half);
  const dz=Math.max(0,Math.abs(page.cz-z)-page.half);
  return Math.sqrt(dx*dx+dz*dz);
}
// Match the opacity on both sides of each edge, including a junction
// where three of the four pages have arrived but the diagonal is absent.
function corner(pages,i,dx,dz){
  return Math.min(pages[i].age,pages[i+dx].age,pages[i+dz].age,pages[i+dx+dz].age);
}
function texture(width,depth){
  const map=new DataArrayTexture(new Uint8Array(width*width*depth*4),width,width,depth);
  map.magFilter=map.minFilter=LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function createSceneryStream({load=loadTile,enabled=load!==loadTile||typeof createImageBitmap==='function'}={}){
  const surveys=scenerySites.map(survey),slots=new Array(Math.max(...surveys.map(s=>s.capacity))).fill(null);
  // Keep the sampler complete without allocating the page pool until the
  // first successful fetch. Ultra Low and flights elsewhere pay no pool cost.
  const table=new Float32Array(2*count),edges=new Float32Array(4*count),sides=new Float32Array(4*count);
  const uniforms={
    sceneryTiles:{value:texture(1,1)},sceneryCenter:{value:new Vector2()},scenerySize:{value:1},
    sceneryPages:{value:table},sceneryEdges:{value:edges},scenerySides:{value:sides}
  };
  let active=null,side=0,pageBytes=0,pending=0,ready=0,failures=0,disposed=false;
  let clock=0,lastTime,planned=-Infinity,px=0,pz=0,fx=0,fz=0,profile=-1;
  let missing=0,fading=false;

  function cancel(page){
    if(page.request){
      page.request.abort();
      page.request=null;
      pending--;
    }
    if(page.pixels){page.pixels=null;ready--}
  }
  async function request(page){
    const controller=page.request=new AbortController();
    const timer=load===loadTile?setTimeout(()=>controller.abort(),12000):null;
    pending++;
    try{
      const data=await load(page.path,controller.signal,side,active.sourceSide);
      if(page.request!==controller)return;
      if(controller.signal.aborted||!ArrayBuffer.isView(data)||data.length!==pageBytes)throw new Error('Invalid survey pixels');
      page.pixels=data;page.backoff=3;ready++;
    }catch{
      if(page.request===controller){
        failures++;
        page.retry=clock+page.backoff;
        page.backoff=Math.min(60,page.backoff*2);
      }
    }finally{
      if(timer!==null)clearTimeout(timer);
      if(page.request===controller){page.request=null;pending--}
    }
  }

  function plan(x,z,ax,az,tier){
    planned=clock;px=x;pz=z;fx=ax;fz=az;profile=tier;
    // The survey boundaries themselves never overlap. Their lookahead
    // zones can, so keep the currently visible survey until fully faded.
    let next=null;
    if(tier>0)for(const s of surveys){
      const root=s.pages[0];
      if(distance(root,x,z)<=overviewReach){next=s;break}
      if(distance(root,ax,az)<=overviewReach)next=s;
    }
    const nextSide=next?Math.min(next.sourceSide,tier<3?264:Infinity):0;
    if(next!==active||side!==nextSide){
      if(active)for(const page of active.pages){
        page.wanted=false;
        page.age=0;page.slot=-1;
        cancel(page);
      }
      // Recycle the sampler binding, never reserve two districts of GPU
      // memory at once. Lower tiers decode into a quarter-size Glacier pool.
      if(uniforms.sceneryTiles.value.image.width>1){
        uniforms.sceneryTiles.value.dispose();
        uniforms.sceneryTiles.value=texture(1,1);
      }
      slots.fill(null);
      fading=false;
      side=nextSide;pageBytes=side*side*4;
      active=next;
      table.fill(0);
      if(next){
        uniforms.sceneryCenter.value.set(next.site.x,next.site.z);
        uniforms.scenerySize.value=next.site.size;
      }
    }
    if(!active)return;
    // Keep all parents and the closest fine pages. The second distance
    // predicts a five-second flight corridor without chasing freelook.
    const root=active.pages[0];
    const parents=Math.min(distance(root,x,z),distance(root,ax,az))<=midReach;
    let candidates=0;
    for(const page of active.pages){
      const now=distance(page,x,z),d=Math.min(now,distance(page,ax,az)+90);
      // Prioritize visible pages over predicted ones, even in a hard turn.
      page.score=page.level===0?0:
        page.level===1?(tier>1&&parents?20000+d:Infinity):
        tier>2&&d<=active.fineReach?60000+(now<=3450?now:3450+d):Infinity;
      if(page.score<Infinity)candidates++;
    }
    // Most footprints fit entirely. Drop only the excess, breaking ties
    // from the end so earlier pages still win equal scores.
    while(candidates>active.capacity){
      let worst=null;
      for(const p of active.pages)if(p.score<Infinity&&(!worst||p.score>=worst.score))worst=p;
      worst.score=Infinity;
      candidates--;
    }
    missing=0;
    for(const p of active.pages){
      const wanted=p.score<Infinity;
      if(wanted!==p.wanted&&p.slot>=0)fading=true;
      p.wanted=wanted;
      if(wanted){
        p.used=clock;
        if(p.slot<0)missing++;
      }else cancel(p);
    }
  }

  function pool(){
    const old=uniforms.sceneryTiles.value;
    const size=profile<=1?1:profile===2?5:active.capacity;
    if(old.image.width===side&&old.image.depth>=size)return old;
    // Grow once on promotion. Preserve the existing pages on both CPU
    // and GPU rather than discarding the fallback during a tier change.
    const map=texture(side,size);
    if(old.image.width===side){
      map.image.data.set(old.image.data);
      for(let i=0;i<old.image.depth;i++)if(slots[i])map.addLayerUpdate(i);
    }
    old.dispose();
    return uniforms.sceneryTiles.value=map;
  }

  function pump(){
    let upload=null;
    if(ready)for(const p of active.pages)if(p.pixels&&p.score<(upload?.score??Infinity))upload=p;
    if(upload){
      // Only replace cold, unpinned layers. A late fetch cannot evict a
      // visible district or overwrite the fallback for a partial refinement.
      const map=pool();
      let slot=-1;
      for(let i=0;i<map.image.depth;i++){
        const p=slots[i];
        if(!p){slot=i;break}
        if(!p.wanted&&(slot<0||p.used<slots[slot].used))slot=i;
      }
      if(slot>=0){
        const old=slots[slot];
        if(old){old.slot=-1;old.age=0}
        map.image.data.set(upload.pixels,slot*pageBytes);
        map.addLayerUpdate(slot);
        map.needsUpdate=true;
        upload.slot=slot;slots[slot]=upload;
        upload.pixels=null;ready--;missing--;fading=true;
      }
    }
    while(pending+ready<2&&pending+ready<missing){
      let best=null;
      for(const p of active.pages){
        if(!p.wanted||p.slot>=0||p.request||p.pixels||p.retry>clock||p.parent?.slot<0)continue;
        if(!best||p.score<best.score)best=p;
      }
      if(!best)break;
      request(best);
    }
  }

  function update(camera,time,tier,flight){
    if(disposed||!enabled)return;
    const dt=lastTime===undefined?0:Math.max(0,time-lastTime);
    lastTime=time;clock+=dt;
    const {x,z}=camera.position;
    const travel=Math.min(3000,(flight?.speed||0)*5);
    const ax=x+(flight?.forward?.x||0)*travel,az=z+(flight?.forward?.z||0)*travel;
    const moved=x!==px||z!==pz||ax!==fx||az!==fz;
    if(profile!==tier||moved&&(clock-planned>.18||Math.abs(x-px)+Math.abs(z-pz)>180||
      Math.abs(ax-fx)+Math.abs(az-fz)>300))plan(x,z,ax,az,tier);
    if(!active)return;
    // A settled view needs no request scans or uniform rewrites. A failed
    // fetch still counts as missing until its retry succeeds or we move.
    if(ready||pending<missing&&pending<2)pump();
    if(fading)fade(dt);
  }
  function fade(dt){
    const pages=active.pages;
    let changed=false;
    fading=false;
    for(let i=0;i<count;i++){
      const p=pages[i],a=p.age;
      p.age=p.slot<0?0:p.wanted?Math.min(1,a+dt*2):Math.max(0,a-dt*3);
      if(p.slot>=0&&(p.wanted?p.age<1:p.age>0))fading=true;
      if(table[2*i+1]!==p.age)changed=true;
      table[2*i]=Math.max(0,p.slot);
      table[2*i+1]=p.age;
    }
    if(changed)for(let i=0;i<count;i++){
      const {n,x,z,age}=pages[i];
      const left=x>0?-1:0,right=x<n-1?1:0,up=z>0?-n:0,down=z<n-1?n:0;
      sides[4*i]=Math.min(age,pages[i+left].age);
      sides[4*i+1]=Math.min(age,pages[i+up].age);
      sides[4*i+2]=Math.min(age,pages[i+right].age);
      sides[4*i+3]=Math.min(age,pages[i+down].age);
      edges[4*i]=corner(pages,i,left,up);
      edges[4*i+1]=corner(pages,i,left,down);
      edges[4*i+2]=corner(pages,i,right,up);
      edges[4*i+3]=corner(pages,i,right,down);
    }
  }
  function stats(){
    const resident=[],levels=[0,0,0];
    for(const p of slots)if(p){resident.push(p.path);levels[p.level]++}
    const poolBytes=uniforms.sceneryTiles.value.image.data.byteLength;
    return {pending,ready,bytes:resident.length*pageBytes,poolBytes,resident,levels,capacity:active?.capacity??0,failures};
  }
  // Offline stills use this after positioning the camera. Drain only the
  // current view, holding simulation time fixed. Layer updates accumulate
  // until the next render. Slow or missing pages keep their normal fallback.
  async function settle({timeout=3500}={}){
    const deadline=performance.now()+timeout;
    while(active&&!disposed&&performance.now()<deadline){
      pump();
      if(ready)continue;
      if(!pending)break;
      await new Promise(resolve=>setTimeout(resolve,5));
    }
    if(active&&!disposed)fade(1);
    return stats();
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(active)for(const page of active.pages)cancel(page);
    uniforms.sceneryTiles.value.dispose();
  }
  return {uniforms,update,stats,settle,dispose};
}
