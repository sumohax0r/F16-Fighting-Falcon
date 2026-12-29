import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/three.module.js';
import {flightDeck} from '../dist/flightdeck.js';
import {Flight} from '../dist/flight.js';
import {weather} from '../dist/atmosphere.js';

// Use the assembled cockpit. Only text rasterization and the GPU draws
// are stubbed so that the test sees the real projector and light rig.
function rig(t){
  const previous=globalThis.document;
  const gradient=()=>({addColorStop(){}});
  const paint=new Proxy({measureText:text=>({width:text.length*5}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>o[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>paint})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const target={name:'flight'},camera=new T.PerspectiveCamera(60,16/9,.1,100000);
  const f=new Flight({pos:[2000,2500,1800],speed:190,throttle:.6,hdg:0},()=>0,()=>{});
  const m={id:26,index:0,path:[],storyFlight:{label:'Raider 1',actors:[]},aim:1,ready:true,
    code:'LOCK',button:'Fire',target:f.pos.clone().addScaledVector(f.forward,1400)};
  const state={};
  const renderer={
    target,clearDepth(){},clear(){},getRenderTarget(){return this.target},
    setRenderTarget(surface){this.target=surface},
    render(scene,cam){
      if(scene.isMesh){state.optics=scene.material.uniforms;return}
      const pane=scene.getObjectByName('Collimated flight display');
      if(this.target!==target){
        assert.ok(!pane.layers.test(cam.layers),'a reflected HUD would ghost the actual sight');
        state.width=this.target.width;
      }else{
        state.key=scene.getObjectByProperty('isDirectionalLight',true);
        state.sky=scene.getObjectByProperty('isHemisphereLight',true);
        state.bounce=scene.getObjectByProperty('isPointLight',true);
        state.environment=scene.environmentIntensity;
        state.display=pane.visible&&cam.layers.test(pane.layers);
        state.body=scene.getObjectByName('Seat and controls');
      }
    }
  };
  const deck=flightDeck(renderer,true);
  function draw(tier,dt=1/60,light={direct:1},w=weather(1),effects){
    f.time+=dt;
    state.width=0;state.optics=null;
    deck.moveEye(dt,f,camera,0);
    deck(dt,f,m,w,camera,null,0,0,2,tier,light,effects);
    assert.equal(renderer.target,target);
    return state;
  }
  return {draw,camera,f};
}

test('only the pilot sees the weapon projector, including across reflection quality changes',t=>{
  const {draw,camera}=rig(t);
  let size=0,previous=0;
  for(const tier of [0,1,2,3,4]){
    const {display,key,optics,width,body}=draw(tier);
    assert.equal(display,true);
    assert.equal(camera.userData.seekerOnGlass,true);
    assert.equal(!!optics,tier>=2);
    assert.equal(width,[0,0,320,480,640][tier]);
    assert.ok(key.shadow.mapSize.x>size);
    size=key.shadow.mapSize.x;
    assert.ok(key.shadow.needsUpdate);
    assert.equal(draw(tier,1/240).key.shadow.needsUpdate,false);
    assert.equal(draw(tier,1/240).width,0);
    let count=0;
    body.traverseVisible(obj=>{
      if(obj.isMesh&&obj.castShadow)count+=Math.min(obj.geometry.index.count,obj.geometry.drawRange.count)/3;
    });
    assert.ok(tier===4?count===previous:count>previous);
    previous=count;
    if(!tier)assert.ok(count<60000);
    assert.equal(body.getObjectByName('Left sleeve • seat').castShadow,tier>=2);
  }
  camera.userData.hideGlass=true;
  assert.equal(draw(4).display,false);
});

test('a custom canopy still follows panel depth when shadows, ambient reflections and bounce are off',t=>{
  const {draw}=rig(t);
  const custom={reflections:false,canopyReflections:true,shadows:false,indirect:false};
  const first=draw(0,1/60,undefined,undefined,custom);
  assert.equal(first.width,320);
  assert.ok(first.display&&first.optics.panelDepth.value.isDepthTexture);
  assert.equal(first.key.castShadow,false);
  assert.equal(first.key.shadow.needsUpdate,false);
  assert.equal(first.environment,0);
  assert.equal(first.bounce.intensity,0);
  const dark=draw(4,1/60,undefined,undefined,{canopyReflections:false});
  assert.equal(dark.width,0);
  assert.equal(dark.optics,null);
  assert.ok(dark.display&&dark.key.castShadow&&dark.key.shadow.needsUpdate);
  assert.ok(dark.environment>0&&dark.bounce.intensity>0);
  assert.equal(draw(4).width,640);
});

test('the cockpit follows terrain color and shade without flashing the outdoor scene or affecting night brightness',t=>{
  const {draw,camera}=rig(t),w=weather(1);
  const terrain=new T.Color(.06,.1,.24),local={direct:1,bounce:terrain,ridge:new T.Texture()};
  const before=terrain.clone(),sky=w.ambient.clone();
  const first=draw(4,0,local,w),lit=first.environment,key=first.key.intensity;
  assert.ok(first.sky.groundColor.b>2*first.sky.groundColor.r);
  assert.ok(first.optics.day.value>0);
  assert.equal(first.optics.ridgeMap.value,local.ridge);
  local.direct=0;
  const shade=draw(4,1/60,local,w),transition=shade.environment;
  assert.ok(shade.key.intensity<key);
  assert.equal(shade.optics.day.value,0);
  for(let i=0;i<20;i++)draw(4,.1,local,w);
  assert.ok(lit<transition&&transition<shade.environment,'eye adapts over time');
  const adapted=shade.environment;
  const blast=draw(4,.01,{...local,flash:1},w);
  assert.ok(blast.bounce.color.r>blast.bounce.color.b);
  assert.ok(Math.abs(blast.environment-adapted)<.005);
  assert.deepEqual(w.ambient,sky);assert.deepEqual(terrain,before);
  const night=draw(4,0,{direct:1},weather(5));
  assert.ok(night.environment<lit*.65);
  assert.ok(night.sky.groundColor.r<.04);
  assert.equal(night.optics.day.value,0);
  assert.equal(camera.userData.seekerOnGlass,true);
  assert.equal(draw(2,0,local,w).optics.ridgeMap.value,null);
});
