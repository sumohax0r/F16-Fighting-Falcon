import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from '../dist/three.module.js';
import {Flight} from '../dist/flight.js';
import {drawHud} from '../dist/hud.js';
import {attach,criticalFuel,lowFuel,presets} from '../dist/payload.js';

const noop=()=>{};
const phone={w:844,h:390,bounds:{left:47,right:47,top:8,bottom:21,nav:209,bar:42,key:45,stack:118,columns:172}};
function render(kg,{w=1280,h=720,bounds,view=0}={}){
  const f=new Flight({pos:[0,1300,0],speed:195,hdg:0,throttle:.56},()=>0,noop);
  const m={id:0,sandbox:true,air:true};
  attach(f,m,presets['Long range']);
  f.fuel=kg;
  const camera=new PerspectiveCamera(60,w/h,1,70000);
  camera.position.copy(f.pos);camera.quaternion.copy(f.rot);camera.updateMatrixWorld();
  const labels=[];
  const c=new Proxy({
    fillText(text,x,y,width){
      labels.push({text,x,y,width,color:this.fillStyle,size:parseInt(this.font.split(' ')[1])});
    }
  },{get:(obj,key)=>obj[key]??noop});
  drawHud(c,w,h,f,m,camera,{},view,0,{bounds},false,0,!!bounds);
  return labels;
}

function desktopCanvas(t){
  // The desktop minimap paints a terrain canvas on its first frame.
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  globalThis.document={createElement:()=>({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:noop
  })})};
}

test('external HUD shows remaining kilograms and warns at low, critical and empty fuel',t=>{
  desktopCanvas(t);
  for(const [kg,color] of [[1500,'#9fffb4'],[lowFuel,'#ffca57'],[criticalFuel,'#ff7652'],[0,'#ff7652']]){
    const labels=render(kg);
    assert.ok(labels.some(({text})=>/\bFUEL\b/.test(text)));
    const mass=new RegExp('\\b'+kg+'\\s+KG\\b');
    const value=labels.find(({text})=>mass.test(text));
    assert.equal(value?.color,color,kg+' KG');
  }
});

test('desktop fuel stays below the throttle and inside the lower right corner',t=>{
  desktopCanvas(t);
  for(const [w,h] of [[670,320],[1280,720],[1920,1080]]){
    const labels=render(1500,{w,h});
    const throttle=labels.find(l=>l.text==='THR');
    for(const text of ['FUEL','1500 KG']){
      const label=labels.find(l=>l.text===text);
      assert.ok(label.x>w*.7&&label.x<w,text);
      assert.ok(label.y-label.size/2>throttle.y+throttle.size/2&&label.y+label.size/2<h,text);
    }
  }
});

test('touch HUD shows the percentage of fitted tank capacity, including empty',()=>{
  for(const [kg,percent] of [[2480,50],[1,1],[0,0]]){
    const text=render(kg,phone).map(l=>l.text).join(' ');
    assert.match(text,new RegExp('\\bFUEL\\s+'+percent+'%'));
  }
});

test('touch fuel clears the safe edge, flight controls and ammo readout',()=>{
  for(const screen of [
    phone,
    {w:670,h:320,bounds:{left:44,right:44,top:5,bottom:21,nav:185,bar:37,key:40,stack:106,columns:147}},
    {w:640,h:280,bounds:{left:13,right:13,top:5,bottom:21,nav:185,bar:37,key:40,stack:106,columns:147}},
    {w:390,h:844,bounds:{left:12,right:12,top:47,bottom:34,nav:207,bar:41,key:50,stack:200,columns:175}}
  ]){
    const {w,h,bounds}=screen,labels=render(2480,screen);
    const fuel=labels.find(l=>l.text==='FUEL 50%'),ammo=labels.find(l=>l.text.startsWith('AIM-9'));
    assert.ok(fuel.x-fuel.width/2>bounds.left&&fuel.x+fuel.width/2<=w-bounds.right);
    assert.ok(fuel.y+fuel.size/2<h-bounds.stack-bounds.key);
    assert.ok(ammo.x<fuel.x-fuel.width/2||Math.abs(ammo.y-fuel.y)>=(ammo.size+fuel.size)/2);
  }
});

test('cockpit view leaves fuel to the instrument panel',()=>{
  for(const screen of [{},phone]){
    const text=render(1500,{...screen,view:1}).map(l=>l.text).join(' ');
    assert.doesNotMatch(text,/\bFUEL\b|1500 KG/);
  }
});
