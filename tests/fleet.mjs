import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,Vector2,Vector3,Vector4} from '../dist/three.module.js';
import {fleet} from '../dist/fleet.js';
import {weather} from '../dist/atmosphere.js';

function range(){
  const scene=new Scene(),cam=new PerspectiveCamera(),w=weather(0);
  const water=new Group(),route=[new Vector4(),new Vector4()],power=new Vector2();
  water.name='Open water';
  water.material={uniforms:{patrol:{value:route},patrolPower:{value:power}}};
  scene.add(water);
  const draw=fleet(scene),site={pos:new Vector3(-7400,0,1100),hdg:.36,speed:6,disabled:false};
  const m={id:10,ships:[site],strike:{optics:false}};
  const render=(time=1,distance=500)=>{cam.position.copy(site.pos).add(new Vector3(0,distance,0));draw({time},m,0,cam,w)};
  return {site,m,route,power,render,get:name=>scene.getObjectByName(name)};
}

test('strike optics retain ship name, detail and smoke from high altitude and release them in pilot view',()=>{
  const {m,site,render,get}=range();
  render(1,17000);
  const vessel=get('North Coast signals ship 91'),sister=get('North Coast signals ship 92');
  const [hull,fittings,name]=vessel.children;
  assert.ok(vessel.visible&&!sister.visible&&!fittings.visible&&!name.visible);
  m.strike.optics=true;render(2,17000);
  assert.ok(fittings.visible&&name.visible&&get('Funnel exhaust').visible);
  assert.equal(vessel.children.length,5);
  assert.equal(hull.geometry,sister.children[0].geometry);
  assert.equal(fittings.geometry,sister.children[1].geometry);
  assert.equal(hull.material.map,sister.children[0].material.map);
  assert.equal(hull.material.map.generateMipmaps,true);
  m.strike.pilotView=true;render(3,17000);
  assert.ok(!fittings.visible&&!name.visible&&!get('Funnel exhaust').visible);
  m.id=9;m.tower=site;m.ships=null;render(4,17000);
  assert.ok(get('Practice radar').visible&&!vessel.visible);
  assert.equal(get('Practice radar').material.map,hull.material.map);
});

test('wake, hull reflections and prop spray respond to speed, damage, sinking and scrubbing',()=>{
  const {site,m,render,power,route,get}=range();
  const heading=({z,w})=>z*z+w*w;
  render();
  const effect=get('Funnel exhaust'),count=effect.geometry.instanceCount;
  assert.equal(power.x,1);assert.equal(power.y,0);
  assert.equal(heading(route[1]),0);
  render(1,25000);
  assert.equal(heading(route[0]),0);
  assert.equal(power.x,0);
  site.speed=3;render(2);
  assert.equal(power.x,.5);
  assert.equal(effect.material.uniforms.speed.value,3);
  site.speed=0;render(3);
  assert.equal(power.x,0);assert.equal(route[0].x,site.pos.x);
  assert.ok(heading(route[0])>.99,'a stationary hull still shades the water');
  assert.ok(effect.geometry.instanceCount<count);
  site.speed=6;site.disabled=true;site.hitTime=4;
  render(6.75);
  assert.equal(power.x,.5);
  for(const name of ['Flooding bow','Flooding stern']){
    const {uv,position}=get(name).geometry.attributes;
    assert.equal(uv.count,position.count);
    assert.ok(uv.array.every(Number.isFinite));
  }
  render(16);
  assert.equal(power.x,0);
  assert.equal(route[0].x,1e6);
  assert.equal(heading(route[0]),0);
  site.disabled=false;render(1);
  assert.equal(effect.geometry.instanceCount,count);
  assert.equal(route[0].x,site.pos.x);
  assert.equal(power.x,1);
  m.id=0;m.ships=null;render(0);
  assert.equal(route[0].x,1e6);
  assert.equal(heading(route[0]),0);
  assert.equal(effect.visible,false);
});

test('the radar array coasts, falls and returns to its mount after a replay seek',()=>{
  const {site,m,render,get}=range();
  m.id=9;m.ships=null;m.tower=site;
  render(126);
  const antenna=get('Practice radar').children[0],home=antenna.position.clone(),start=antenna.rotation.y;
  site.disabled=true;site.hitTime=126;
  render(126.4);
  assert.ok(antenna.rotation.y>start&&antenna.rotation.y<start+.4);
  render(128);
  assert.ok(antenna.position.y<home.y-8&&antenna.rotation.x>1);
  const down=antenna.position.clone();
  site.disabled=false;render(126);
  assert.deepEqual(antenna.position,home);
  assert.equal(antenna.rotation.y,start);
  site.disabled=true;render(128);
  assert.deepEqual(antenna.position,down);
});
