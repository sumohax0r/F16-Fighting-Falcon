import test from 'node:test';
import assert from 'node:assert/strict';
import {flightBindings,shortcuts} from '../dist/inputs.js';
import {locations,missions} from '../dist/missions.js';
import {briefingActions,firstMove,missionSteps} from '../dist/briefing.js';
import {controlGuide,devices,openingHints,clearForHints,hintStrip,taskKey} from '../dist/control-guide.js';

const settings={hints:true,invert:true,touch:false,bindings:flightBindings({G:'1',C:'2',H:'3',J:'4',N:'5',Q:'6',R:'7'})};

test('the control guide groups actions, preserves remaps and respects the pitch setting',()=>{
  const html=controlGuide('Keyboard',settings);
  assert.deepEqual([...html.matchAll(/data-shortcut="(.)"/g)].map(m=>m[1]).sort(),shortcuts);
  for(const [key,value] of Object.entries(settings.bindings)){
    const menu=html.split('data-shortcut="'+key+'"')[1].split('</select>')[0];
    assert.ok(menu.includes('<option selected>'+value+'</option>'));
    for(const other of Object.values(settings.bindings))if(other!==value)
      assert.ok(menu.includes('<option disabled>'+other+'</option>'));
  }
  assert.match(html,/Pitch up \/ down.*?<kbd>↓<\/kbd><kbd>↑<\/kbd>/);
  assert.match(controlGuide('Keyboard',{...settings,invert:false}),/Pitch up \/ down.*?<kbd>↑<\/kbd><kbd>↓<\/kbd>/);
  for(const device of devices){
    const guide=controlGuide(device,settings);
    assert.equal(guide.match(/aria-pressed="true"/g).length,1);
    assert.match(guide,/<summary>Ejection and recovery<\/summary>/);
    if(device!=='Keyboard')assert.doesNotMatch(guide,/data-shortcut|resetKeys/);
  }
  assert.match(controlGuide('Gamepad',settings),/mission action.*?<kbd>View<\/kbd>/);
  assert.match(controlGuide('Mouse & touch',settings),/Drag down to climb/);
});

test('only an unobstructed chase view gets the temporary strip',()=>{
  const f={time:2};
  assert.equal(clearForHints(f,{}, {},0),true);
  assert.equal(clearForHints(f,{}, {},2),true);
  assert.equal(clearForHints(f,{}, {},1),false);
  for(const state of [{time:11.1},{crashed:true},{tow:{}},{canTow:true},{arrest:1},{arrested:true},{catapult:1}])
    assert.equal(clearForHints({...f,...state},{},{},0),false);
  for(const state of [{online:true},{button:'Fire'},{warning:'PULL UP'},{incoming:true},{ejectProgress:.1},{strike:{optics:true}}])
    assert.equal(clearForHints(f,state,{},0),false);
  for(const input of [{drag:{}},{looking:true}])assert.equal(clearForHints(f,{},input,0),false);
  for(const state of [{hints:false},{touch:true}])
    assert.deepEqual(openingHints({...settings,...state},false,{id:0},locations[0]),[]);
  assert.deepEqual(openingHints(settings,false,{id:1}),[]);
});

test('takeoff, camera and mission cues follow the aircraft and input device',()=>{
  const hint=(location,pad=false,changes={})=>hintStrip(openingHints({...settings,location,...changes},pad,{id:0},locations[location]));
  assert.match(hint(0),/<kbd>2<\/kbd>View/);
  assert.match(hint(1),/<kbd>↓<\/kbd>Climb at 145 kt.*<kbd>1<\/kbd>Gear up/);
  assert.match(hint(1,false,{touch:true,invert:false}),/A\/B.*Stick ↑/);
  assert.match(hint(9,true),/RT.*Pull back.*B/);
  assert.match(hint(10),/Hold course for automatic hook.*<kbd>Shift<.kbd>Go around/);
  assert.doesNotMatch(hint(1,true),/Shift|Ctrl|Stick/);
  assert.match(hint(4,true),/RT.*Mach 1/);
  const task=(stage,pad=false,ias=0,change={})=>taskKey({...settings,...change},pad,{id:1,stage},{ias});
  assert.equal(task(0),'Shift');
  assert.equal(task(0,true),'RT');
  assert.equal(task(0,false,145),'↓');
  assert.equal(task(0,false,145,{touch:true,invert:false}),'Stick ↑');
  assert.equal(taskKey({...settings,touch:true},false,{id:1,stage:0},{ias:145},true),'Tilt back');
  assert.equal(task(1),'1');
  assert.equal(task(1,true),'B');
  assert.equal(task(1,false,0,{hints:false}),'');
  assert.equal(task(3,true),'A');
});

test('briefing actions and expanded tips show a single, device-specific cue',()=>{
  const first=(id,touch,pad)=>firstMove(id,missions[id],{...settings,touch},pad,true);
  assert.match(first(1,false,false),/<kbd>1<\/kbd> for gear/);
  assert.match(first(1,false,true),/<kbd>RT<\/kbd>.*Pull back/);
  assert.match(first(12,false,false),/press <kbd>Space<\/kbd> to mark/);
  assert.match(first(12,true,false),/tap <kbd>Mark<\/kbd>/);
  assert.match(first(19,false,true),/pressing <kbd>View<\/kbd> to fire/);
  for(const [index,mission] of missions.entries()){
    if(!index)continue;
    for(const [touch,pad] of [[false,false],[true,false],[false,true]]){
      const format=t=>briefingActions(t,touch,pad);
      const all=first(index,touch,pad)+missionSteps(index,mission,{},format);
      assert.doesNotMatch(all,/undefined|<kbd><kbd>| or press Space|Space or tap/);
      if(touch||pad)assert.doesNotMatch(all,/Space|Shift|Ctrl/);
    }
  }
});
