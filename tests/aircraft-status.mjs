import test from 'node:test';
import assert from 'node:assert/strict';
import {aircraftStatus} from '../dist/aircraft-status.js';

const {min,max,round}=Math;
function draw(W,H,{bounds,f,input,m,stats=[],readability=0,radio=false}={}){
  const labels=[],panels=[],bars=[];
  const canvas={
    save(){},restore(){},closePath(){},stroke(){},arc(){},
    beginPath(){this.points=[]},moveTo(x,y){this.points.push([x,y])},lineTo(x,y){this.moveTo(x,y)},
    fill(){
      if(this.points.length!==5)return;
      const xs=this.points.map(p=>p[0]),ys=this.points.map(p=>p[1]);
      panels.push({x:min(...xs),right:max(...xs),top:min(...ys),bottom:max(...ys)});
    },
    fillText(s,x,y,limit){labels.push({s,x,y,limit,color:this.fillStyle})},
    fillRect(x,y,w,h){bars.push({x,y,w,h})},
    measureText(s){return {width:s.length*parseInt(this.font.split(' ')[1])*.5}}
  };
  const touch=!!bounds,scale=min(1.42,max(.7,min(H/810,W/1280))),compact=H<530||W<730;
  const cyTape=compact?H*(touch&&W>H?.356:touch?.39:.415):H*.466;
  const pad=compact?max(10,W*.02):max(25,W*.028);
  const rail=max(bounds?.left||0,bounds?.right||0,compact?max(18,W*.03):max(39,W*.046));
  aircraftStatus(canvas,W,H,{time:10,gear:0,gearTarget:0,damage:0,brake:0,...f},m||{},input||{},
    {bounds,touch,scale,readability,compact,pad,rail,cyTape,radio,stats});
  return {labels,panels,bars,cyTape,scale,compact,pad,rail};
}

test('gear, faults and score remain inside the outer instrumentation column and clear the stores row',()=>{
  for(const [W,H] of [[670,320],[844,390],[1280,532],[1024,768],[1600,900],[1920,1080],[3840,2160]]){
    for(const readability of [0,2]){
      const {labels,panels,scale,cyTape,compact,pad,bars}=draw(W,H,{
        f:{gear:1,gearTarget:1,brake:1,damage:.37},input:{level:true},m:{sandbox:true},
        stats:['JETS 3','HITS 2','DODGED 7'],readability
      });
      assert.ok(labels.length===3||labels.length===4);
      assert.match(labels[0].s,/^JETS 3/);
      assert.match(labels.at(-2).s,/GEAR DN.*BRAKE.*LEVEL/);
      assert.equal(labels.at(-1).s,'AIRFRAME  63%');
      if(W>=1280&&H>=720)assert.match(labels.map(l=>l.s).join(' '),/HITS 2.*DODGED 7/);
      assert.ok(labels.at(-2).y+14<labels[0].y);
      assert.ok(labels[0].y+8<H*.95-46);
      const weaponY=H*.943-round(29*scale)-round(59*scale);
      const tapeBottom=cyTape+H*(compact?.121:.193);
      for(const [i,p] of panels.entries()){
        assert.ok(p.x>W*.73&&p.right<=W-pad+.5,'leave the rear camera and central captions clear');
        assert.ok(p.top>tapeBottom&&p.bottom<weaponY-10);
        assert.ok(labels[i].limit>0&&labels[i].x-labels[i].limit>=p.x);
        if(i)assert.ok(p.bottom<panels[i-1].top,'no overlapping strips');
      }
      assert.ok(bars.some(b=>b.h===6),'health gauge');
    }
  }
});

test('retraction clears after its transient while a failed gear takes priority over gear down',()=>{
  const read=f=>draw(1440,900,{f}).labels.map(l=>l.s);
  assert.deepEqual(read({}),[]);
  assert.deepEqual(read({gear:1,gearTarget:1}),['GEAR DN']);
  assert.deepEqual(read({gear:.7,gearTarget:0}),['GEAR UP']);
  assert.deepEqual(read({gearNoticeUntil:11}),['GEAR UP']);
  assert.deepEqual(read({gearNoticeUntil:9}),[]);
  assert.deepEqual(read({gear:1,gearTarget:1,gearFailure:'strut'}),['GEAR FAILURE']);
  assert.deepEqual(read({gear:1,gearTarget:1,gearFailure:'tire'}),['BLOWN TIRE']);
  assert.deepEqual(read({damage:.25,flameout:true}),['ENGINE OUT']);
  assert.deepEqual(read({flameout:true,relight:.5}),['AUTO RELIGHT']);
  assert.deepEqual(read({load:.95}),['HIGH LOAD']);
});

test('touch alerts avoid the altitude tape, safe edge and trigger while physical gear and brake buttons indicate state',()=>{
  for(const [W,H,bounds] of [
    [844,390,{left:47,right:47,key:45,stack:118,columns:172}],
    [670,320,{left:44,right:44,key:40,stack:106,columns:147}],
    [568,320,{left:8,right:8,key:40,stack:91,columns:128}],
    [640,280,{left:13,right:13,key:40,stack:106,columns:147}],
    [390,844,{left:12,right:12,key:50,stack:200,columns:175}],
    [1024,768,{left:12,right:12,key:54,stack:127,columns:203}]
  ]){
    const {labels,panels,scale,cyTape,compact,rail}=draw(W,H,{
      bounds,readability:2,radio:true,f:{gear:1,gearTarget:1,brake:1,damage:.62},input:{level:true},
      stats:['AIM-9 × 2','JETS 3']
    });
    const print=labels.map(l=>l.s).join('|');
    assert.doesNotMatch(print,/GEAR|BRAKE|LEVEL/);
    assert.match(print,/AIM-9 × 2/);
    assert.match(print,/38%/);
    const bh=max(compact?31:40,min(round(46*scale),58));
    const tapeBottom=cyTape+max(H*(compact?.09:.193),bh/2+max(12,round(16*scale))+max(11,round(14*scale))*.5);
    const gap=min(7,max(4,H>W?W*.014:H*.0145));
    for(const p of panels){
      assert.ok(p.x>W*.65&&p.right<=W-bounds.right);
      assert.ok(p.bottom<H-bounds.stack-bounds.key-gap);
      assert.ok(p.top>tapeBottom||p.right<W-rail-11-round(89*scale));
    }
  }
});

test('during service only the crew gauge reports airframe condition and urgent faults remain visible',()=>{
  const f={gear:1,gearTarget:1,damage:.34},m={parking:{active:true}};
  const messages=()=>draw(1440,900,{f,m}).labels.map(x=>x.s).join(' ');
  assert.match(messages(),/GEAR DN/);
  assert.doesNotMatch(messages(),/AIRFRAME/);
  f.gearFailure='tire';
  assert.match(messages(),/BLOWN TIRE/);
  f.gearFailure='';m.parking.active=false;
  assert.match(messages(),/AIRFRAME  66%/);
});
