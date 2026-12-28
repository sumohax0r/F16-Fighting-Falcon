import test from 'node:test';
import assert from 'node:assert/strict';
import lights from '../dist/ch10.js';
import survey from '../dist/ch11.js';
import ferry from '../dist/ch14.js';
import {Flight,position,clamp} from '../dist/flight.js';
import {attach} from '../dist/payload.js';
import {caseEntry} from '../dist/case-file.js';
import {sceneLines,storyScript} from '../dist/story-script.js';

const sea=()=>0,noop=()=>{},dt=1/60;
const pathFor=chapter=>chapter.spec.route.map(p=>position(...p));

function fly(side,approach){
  const s={flags:{c06:true},actors:[]};
  const m={id:35,index:0,difficulty:1,path:pathFor(lights),shots:0,rockets:[],storyFlight:s};
  const f=new Flight(lights.spec.start,sea,noop);
  attach(f,m);
  lights.prepare(m,s);
  const first=s.lanes[side];
  let atKill;
  for(let frame=0;frame<600/dt&&!m.done&&!f.failure&&!f.crashed;frame++){
    const choosing=s.phase==='choose';
    const p=choosing?first.gun.pos:m.target;
    const yaw=Math.atan2(p.x-f.pos.x,f.pos.z-p.z)-f.heading;
    const height=s.phase==='fight'?Math.max(650,p.y):1100;
    const pitch=clamp((height-f.alt)*.001,-.12,.12)-f.elevation-.05*f.pitch;
    f.step(dt,{
      roll:m.incoming?(side?-1:1):clamp(3*Math.atan2(Math.sin(yaw),Math.cos(yaw)),-1,1),
      pitch:clamp(4*pitch,-1,1),throttle:clamp(((choosing?approach:355)-f.ias)*.1,-1,1)
    },true,1);
    m.action=m.ready;m.ready=false;m.warning='';
    lights.tick(f,m,dt,noop,noop,sea,s);
    if(choosing&&s.phase==='cross')atKill=first.hits?'hit':first.shell.hidden?'safe':'airborne';
  }
  assert.ok(m.done,f.failure||s.phase);
  assert.equal(s.first,first);
  return {s,atKill};
}

for(const [side,choice] of ['people','evidence'].entries()){
  for(const [approach,expected] of [[355,'safe'],[240,'airborne'],[225,'hit']]){
    test(`Lights · ${choice} first, shell status at first kill = ${expected}`,()=>{
      const {s,atKill}=fly(side,approach);
      assert.equal(atKill,expected);
      const timely=expected==='safe';
      assert.equal(s.first.hits,timely?0:1);
      assert.equal(s.focus.hits,1);
      assert.equal(s.clean,timely);
      if(!timely){
        assert.match(s.reward,/wounded/i);
        assert.match(s.reward,/flooded/i);
        assert.doesNotMatch(s.reward,/chart survived|team can help/i);
      }
      const flags=JSON.parse(JSON.stringify(s.flags));
      assert.equal(flags.boat,timely?choice:'lost');
      if(!timely){
        const lines=sceneLines({number:10,...storyScript[9]},flags);
        assert.ok(lines.length);
        assert.doesNotMatch(lines.flat().join(' '),/charts are dry|launch is clear/i);
        const record=caseEntry(10,flags).text;
        assert.match(record,/flood/i);
        assert.match(record,/wounded/i);
      }
      const channel={flags,actors:[]},strait={flags,actors:[]};
      survey.prepare({difficulty:1,path:pathFor(survey)},channel);
      ferry.prepare({difficulty:1,path:pathFor(ferry)},strait);
      assert.equal(channel.swath,timely&&side===1?700:520);
      assert.equal(!!strait.rescue,timely&&side===0);
    });
  }
}
