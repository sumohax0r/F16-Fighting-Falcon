import test from 'node:test';
import assert from 'node:assert/strict';
import {bayOptions,fittingNote,stationDeck,storeComparison} from '../dist/bay-controls.js';
import {Flight} from '../dist/flight.js';
import {attach,catalog,configure,consume,coreFuel,loadBand,loseRack,manifest,remaining,weaponLabel,weight} from '../dist/payload.js';
import {updateFree} from '../dist/practice.js';
import {reloadWeapons} from '../dist/reload.js';

const saved=Object.freeze({tip:'empty',outer:'empty',inner:'bombNova'});
const silent=()=>{},sea=()=>-100;

test('NOVA fits one inner pair and previews all three aircraft hazards',()=>{
  const {choices}=bayOptions(),kit=configure(saved);
  for(const rail of ['tip','outer','inner'])
    assert.equal(choices[rail].includes('bombNova'),rail==='inner');
  assert.deepEqual(configure({tip:'bombNova',outer:'bombNova',inner:'bombNova'}),configure({inner:'bombNova'}));
  assert.equal(manifest(kit),'2 NOVA   /   3,200 kg fuel');
  assert.equal(kit.bombs,2);
  assert.equal(loadBand(kit).mass,2*catalog.bombNova.mass);
  const full=loadBand(configure({tip:'missileHeavy',outer:'bombXL',inner:'bombNova'}));
  assert.ok(full.mass<=full.maximum);
  const deck=stationDeck(kit,'inner');
  assert.match(deck,/2 × NOVA nuclear bomb/);
  assert.match(deck,/data-option="bombNova" aria-pressed="true"/);
  for(const text of [deck,storeComparison(configure(),'inner','bombNova')])
    assert.match(text,/Under 5 km.*aircraft is destroyed.*5–7 km heavy damage.*7–10 km loss of control/);
});

test('missions and multiplayer never inherit a saved Free Flight NOVA pair',()=>{
  for(let id=1;id<=40;id++){
    const {choices}=bayOptions(id);
    assert.ok(!choices.inner.includes('bombNova'));
    assert.deepEqual(configure(saved,id),configure({...saved,inner:'tank'},id));
    assert.match(fittingNote(id,choices,saved),/Free Flight only/);
  }
  const f={losses:0};
  attach(f,{id:0,online:true},saved);
  assert.equal(f.loadout.inner,'tank');
  attach(f,{id:0},saved);
  assert.equal(f.loadout.inner,'bombNova');
  assert.equal(f.fuelCapacity,coreFuel);
});

test('releasing each NOVA removes its weight and drag, and reloading respects lost racks',()=>{
  const f=new Flight({pos:[0,1050,0],speed:211,throttle:.7},sea,silent);
  const m={id:0,shots:0,rockets:[],chooseWeapon:true};
  attach(f,m,saved);
  const kit=f.loadout;
  const step=()=>updateFree(f,m,0,silent,silent,sea);
  step();
  for(let count=2;count>=0;count--){
    consume(f,0);
    assert.equal(remaining(kit,'inner'),count);
    assert.equal(weight(kit,f.fuel),count*catalog.bombNova.mass);
    assert.ok(Math.abs(f.storeDrag-(count*catalog.bombNova.drag-1.16))<1e-8);
    assert.equal(weaponLabel(kit,false),'NOVA × '+count);
    m.action=true;step();
  }
  assert.deepEqual(m.manualShots.map(b=>[b.store,b.side]),[['bombNova',1],['bombNova',-1]]);
  assert.equal(reloadWeapons(f,m,silent,silent),false);
  loseRack(kit,0);f.losses=1;f.time+=5;
  assert.equal(reloadWeapons(f,m,silent,silent),true);
  assert.equal(kit.bombs,1);
});
