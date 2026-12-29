import {Color,Mesh,MeshBasicMaterial,OrthographicCamera,PlaneGeometry,Scene,MathUtils} from './three.module.js';
import {NOVA_REACH} from './nova.js';

// Expose the finished camera image, including the cockpit, without changing
// the weather flash or baking bright frames into the cloud history.
export function novaFlash(renderer){
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let scene,lens,veil,warm;
  return (events,time,camera)=>{
    // The flight clock keeps the pulse consistent through rewinds and
    // camera cuts. Closely spaced drops share one exposure.
    let previous=-Infinity,source;
    for(const event of events){
      if(event.time>time)continue;
      if(event.time-previous>=1.2)source=event;
      previous=event.time;
    }
    if(!source)return;
    const age=time-source.time;
    if(age>=1.4)return;
    const distance=camera.position.distanceTo(source.pos);
    const reach=1-MathUtils.smoothstep(distance,NOVA_REACH,4*NOVA_REACH);
    const tail=Math.max(0,age-.085);
    const white=Math.exp(-tail*9);
    const strength=reach*(.69*white+.27*Math.exp(-tail*2.75))*(1-MathUtils.smoothstep(age,.85,1.4));
    const opacity=reduced?.matches?strength*.18*MathUtils.smoothstep(age,0,.12):strength;
    if(opacity<.002)return;
    if(!scene){
      scene=new Scene();lens=new OrthographicCamera(-1,1,1,-1,0,2);
      warm=new Color(0xffce92);
      veil=new MeshBasicMaterial({transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
      const screen=new Mesh(new PlaneGeometry(2,2),veil);
      screen.position.z=-1;
      scene.add(screen);
    }
    veil.opacity=opacity;
    veil.color.setRGB(1,1,1).lerp(warm,1-white);
    renderer.render(scene,lens);
  };
}
