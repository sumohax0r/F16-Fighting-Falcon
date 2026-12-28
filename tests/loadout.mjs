import test from 'node:test';
import assert from 'node:assert/strict';
import {bayOptions,stationDeck,storeComparison,fittingNote} from '../dist/bay-controls.js';
import {attach,capacity,catalog,configure,loadBand,presets,rails,remaining,weaponSide,weaponRail,weight} from '../dist/payload.js';

import {Flight} from '../dist/flight.js';
import {reloadWeapons,showReload,spendWeapon} from '../dist/reload.js';

const stations={tip:'Wingtips',outer:'Outer wings',inner:'Inner wings'};
test('loadout previews reflect both external tanks including fuel without changing the fitted jet',()=>{
  const jet=Object.freeze(configure(presets.Ultralight));
  assert.match(storeComparison(jet,'inner','tankXL'),/\+2,030 kg load.*\+1,760 kg fuel/);
  assert.match(storeComparison(configure(presets['Long range']),'inner','empty'),/−2,030 kg load.*−1,760 kg fuel/);
  assert.equal(jet.inner,'empty');
  assert.match(fittingNote(24,bayOptions(24).choices),/Wingtip changes/);
  assert.equal(storeComparison(configure({},24),'outer','bombXL',24).includes('kg load'),false);
});
function buttons(html){
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([,attrs,label])=>({
    ...Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([,k,v])=>[k,v])),
    text:label.replace(/<[^>]+>/g,' ').trim().replace(/\s+/g,' '),
    path:label.match(/<path d="([^"]+)"/)?.[1],
    code:label.match(/data-code="([^"]+)"/)?.[1]
  }));
}

test('the closed deck has just three station buttons followed by Done',()=>{
  const html=stationDeck(configure());
  assert.doesNotMatch(html,/choices|<select|aria-expanded="true"/);
  const row=buttons(html),done=row.pop();
  assert.deepEqual(row.map(b=>b['data-rail']),Object.keys(stations));
  assert.equal(done.text,'Done');
  assert.equal(done['data-go'],'back');
});

test('each loadout exposes one shared row with None first and exactly the compatible equipment',()=>{
  const symbols=new Map();
  for(const tip of rails.tip)for(const outer of rails.outer)for(const inner of rails.inner){
    const kit=configure({tip,outer,inner});
    for(const [rail,title] of Object.entries(stations)){
      const html=stationDeck(kit,rail);
      assert.doesNotMatch(html,/<select|undefined/);
      assert.equal(html.match(/id="choices"/g)?.length,1);
      assert.ok(html.includes('aria-label="'+title+' options"'));
      const row=buttons(html);
      assert.equal(row.pop().id,'kitDone');
      const parts=row.splice(0,3);
      for(const [i,station] of Object.keys(stations).entries()){
        const id=kit[station],part=parts[i];
        assert.equal(part['data-rail'],station);
        assert.equal(part['aria-expanded'],String(station===rail));
        assert.equal(part['aria-controls'],station===rail?'choices':undefined);
        assert.equal(part.text,stations[station]+' '+(id==='empty'?'None':'2 × '+catalog[id].name));
      }
      assert.deepEqual(row.map(b=>b['data-option']),['empty',...rails[rail].filter(id=>id!=='empty')]);
      for(const option of row){
        const id=option['data-option'];
        assert.equal(option.text,id==='empty'?'None':catalog[id].name);
        assert.equal(option.code,catalog[id].code);
        assert.equal(option['aria-pressed'],String(id===kit[rail]));
        assert.match(option.path,/^M/);
        if(id===kit[rail])assert.equal(option.path,parts.find(b=>b['data-rail']===rail).path);
        symbols.set(id,option.path);
      }
    }
  }
  assert.equal(new Set(symbols.values()).size,symbols.size,'each store has its own silhouette');
});

test('strike briefings show the actual bomb and survey pod even if the saved kit already matches',()=>{
  for(const [id,outer] of [[9,'bombLite'],[10,'bomb'],[11,'bombXL']]){
    const {choices,names}=bayOptions(id);
    assert.deepEqual(choices,{tip:rails.tip,outer:[outer],inner:['recon']});
    assert.deepEqual(names,[]);
    for(const plan of [configure(),configure({outer,inner:'recon'})]){
      const kit=configure(Object.freeze(plan),id);
      const html=stationDeck(kit,'outer',choices);
      assert.doesNotMatch(html,/id="choices"|Standard tank/);
      assert.match(html,/data-rail="outer" disabled/);
      assert.match(html,/data-rail="inner" disabled/);
      assert.equal(buttons(html)[1].text,'Outer wings · Required 2 × '+catalog[outer].name);
      assert.equal(buttons(html)[2].text,'Inner wings · Required 2 × R-3 survey pod');
      const aircraft={losses:0};
      attach(aircraft,{id},plan);
      assert.equal(capacity(kit),aircraft.fuelCapacity);
      assert.equal(loadBand(kit).mass,loadBand(aircraft.loadout).mass);
    }
  }
});

test('only offer stores and presets that launch unchanged for every mission',()=>{
  for(let id=0;id<=19;id++){
    const {choices,names}=bayOptions(id);
    const kit=configure(presets.Ultralight,id);
    for(const [rail,stores] of Object.entries(rails)){
      const allowed=stores.filter(store=>configure({...kit,[rail]:store},id)[rail]===store);
      assert.deepEqual(choices[rail],allowed);
      const options=buttons(stationDeck(kit,rail,choices)).slice(3,-1);
      assert.deepEqual(options.map(b=>b['data-option']).sort(),allowed.length===1?[]:allowed.sort());
      if(options.length)assert.equal(options.find(b=>b['aria-pressed']==='true')['data-option'],kit[rail]);
    }
    assert.deepEqual(names,Object.keys(presets).filter(name=>
      Object.keys(rails).every(k=>configure(presets[name],id)[k]===presets[name][k])));
  }
  assert.deepEqual(bayOptions().choices,rails);
  assert.ok(bayOptions(5).choices.outer.includes('rocketPod'));
  assert.ok(!bayOptions(12).choices.outer.includes('rocketPod'));
  assert.deepEqual(bayOptions(13).choices.outer,['missileLite']);
  assert.ok(bayOptions(7).choices.outer.every(store=>catalog[store].type==='bomb'));
});

test('campaign racks stay locked without changing the pilot’s preset or offering a reload',()=>{
  const plan=Object.freeze({tip:'missileHeavy',outer:'rocketPod',inner:'tankXL'});
  for(const id of [20,21,22,23,24,25,26,40]){
    const {choices,names}=bayOptions(id);
    const fit=id===25?presets.Ultralight:id===24?{tip:plan.tip,outer:'bombLaser',inner:'recon'}:
      id===21?{tip:'missile',outer:'bomb',inner:'bomb'}:{tip:'missile',outer:'missile',inner:'missile'};
    const f={time:10,losses:0},m={id};
    attach(f,m,plan);
    assert.deepEqual(names,[]);
    const kit=configure(plan,id);
    assert.deepEqual(m.loadout,kit);
    assert.equal(capacity(kit),3200);
    for(const [rail,store] of Object.entries(fit)){
      assert.equal(kit[rail],store);
      assert.deepEqual(choices[rail],id===24&&rail==='tip'?rails.tip:[store]);
    }
    const html=stationDeck(kit,'inner',choices);
    assert.equal(html.match(/ disabled/g).length,id===24?2:3);
    Object.assign(m.loadout,{missiles:0,bombs:0,reloadAt:5});
    const button={hidden:false};
    showReload(button,f,m);
    assert.equal(button.hidden,true);
    assert.equal(reloadWeapons(f,m,()=>{},()=>{}),false);
  }
});

const silent=()=>{};
function continued(id){
  const f=new Flight({pos:[0,3200,0],speed:211,throttle:1},()=>0,silent),m={id};
  attach(f,m,presets.Ultralight);
  m.id=0;
  return {f,m,kit:m.loadout};
}
function breakRack(f){
  f.panels=6;f.ias=1190;
  const before=f.losses;
  for(let i=0;i<100&&f.losses===before;i++)f.envelope(1/120);
  assert.equal(f.losses,before+1);
}

test('Continue reloads every installed campaign weapon after the cooldown',()=>{
  for(const id of [20,21,22,23,26,40]){
    const {f,m,kit}=continued(id);
    for(const key of ['missiles','bombs'])while(kit[key])spendWeapon(kit,key,0);
    assert.equal(reloadWeapons(f,m,silent,silent),false);
    f.time=5;
    assert.ok(reloadWeapons(f,m,silent,silent));
    assert.deepEqual([kit.missiles,kit.bombs],id===21?[2,4]:[6,0]);
    assert.equal(kit.extra,0);
  }
});

test('damaged inner racks lose only mounted ammunition and cannot be refilled',()=>{
  for(const id of [20,21]){
    const key=id===20?'missiles':'bombs',start=id===20?6:4;
    for(let left=0;left<=start;left++){
      const {f,m,kit}=continued(id);
      kit[key]=left;
      const mass=weight(kit,f.fuel);
      breakRack(f);
      assert.equal(kit[key],Math.max(0,left-1));
      assert.equal(weight(kit,f.fuel),mass-(left?catalog[kit.inner].mass:0));
      assert.equal(remaining(kit,'inner'),left>=2?1:0);
      if(left===2){
        assert.equal(weaponRail(kit,id===20),'inner');
        assert.equal(weaponSide(kit,'inner'),1);
      }
      kit[key]=0;
      assert.ok(reloadWeapons(f,m,silent,silent));
      assert.equal(kit[key],start-1);
      assert.deepEqual(['tip','outer','inner'].map(r=>remaining(kit,r)),[2,2,1]);
      breakRack(f);
      assert.equal(kit[key],start-2);
      assert.equal(remaining(kit,'inner'),0);
      breakRack(f);
      assert.equal(kit.missiles,id===20?3:1);
      assert.equal(remaining(kit,'tip'),1);
    }
  }
});

test('every mission and campaign fit can be rebuilt in the custom hangar and flown after saving',()=>{
  const {choices}=bayOptions();
  for(let id=1;id<=40;id++){
    for(const preset of Object.values(presets)){
      const required=configure(preset,id);
      const selected={};
      for(const rail of Object.keys(choices)){
        assert.ok(choices[rail].includes(required[rail]),'Missing '+rail+' for sortie '+id);
        selected[rail]=required[rail];
      }
      const saved=JSON.parse(JSON.stringify(configure(selected)));
      const m={id:0},f={losses:0};
      attach(f,m,saved);
      assert.deepEqual(m.loadout,required);
    }
  }
  assert.equal(configure({tip:'missile',outer:'missile',inner:'missile'}).missiles,6);
  assert.equal(configure({outer:'bomb',inner:'bomb'}).bombs,4);
});
