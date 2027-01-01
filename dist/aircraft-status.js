// External camera annunciators. Match the power strip's margins on desktop
// and the three-column control deck on touch. No DOM reads in the draw loop.
import {sortieWeapon} from './sortie-hud.js';
import {lowFuel,criticalFuel} from './payload.js';

const {round,min,max,floor,ceil}=Math;
const amber='#ffca57',danger='#ff866c',green='#9fffb4';

// A short desktop window still needs room under the throttle for fuel.
export const powerBottom=H=>min(H*.943,H-26);

function wheels(c,x,y,s){
  // The same three-wheel arrangement as the touch gear button.
  const span=s*.39;
  c.strokeStyle=c.fillStyle;c.lineWidth=max(1,s*.087);
  c.beginPath();
  c.moveTo(x,y-span*.45);c.lineTo(x,y);
  c.moveTo(x-span,y+span*.46);c.lineTo(x-span,y);
  c.lineTo(x+span,y);c.lineTo(x+span,y+span*.46);c.stroke();
  c.beginPath();
  for(let i=-1;i<=1;i++){
    const cx=x+i*span,cy=y+(i?span:-span);
    c.moveTo(cx+span*.4,cy);c.arc(cx,cy,span*.4,0,Math.PI*2);
  }
  c.fill();
}

// Match the remaining mass to the current tanks, including partial fills
// and jettison. A nonempty tank must never read 0% (or vice versa).
function fuelStrip(c,f,right,bottom,width,font,touch){
  const kg=max(0,f.fuel),ratio=min(1,kg/f.fuelCapacity);
  const color=kg<=criticalFuel?'#ff7652':kg<=lowFuel?amber:green;
  const percent=kg>0?max(1,round(ratio*100)):0;
  const height=ceil(font*1.3),x=right-width,y=bottom-height;
  const bar=max(2,round(font*.16)),cy=round(y+height*.5);
  c.save();
  c.font='600 '+font+'px Cond,sans-serif';
  c.textBaseline='middle';
  c.fillStyle='#061721ce';
  c.fillRect(x,y,width,height+bar);
  c.fillStyle=color;
  if(touch){
    c.textAlign='center';
    c.fillText('FUEL '+percent+'%',round(x+width*.5),cy,width-6);
  }else{
    c.textAlign='left';
    c.fillText('FUEL',x+4,cy);
    c.textAlign='center';
    c.fillText(percent+'%',round(x+width*.43),cy);
    c.textAlign='right';
    c.fillText(ceil(kg)+' KG',right-4,cy);
  }
  c.fillStyle='#c9ffe53b';
  c.fillRect(x,bottom,width,bar);
  c.fillStyle=color;
  c.fillRect(x,bottom,width*ratio,bar);
  if(!touch){
    c.fillStyle='#061721';
    for(let i=1;i<4;i++)c.fillRect(round(x+width*i/4),bottom,2,bar);
  }
  c.restore();
}

export function aircraftStatus(c,W,H,f,m,input,{
  bounds,scale,readability,compact,pad,cyTape,radio,stats=[],touch=!!bounds,gearNotice,rail
}){
  // The phone's gear, brake and level buttons already indicate their own
  // state. Reserve the space immediately above them for faults and ammo.
  const down=f.gearTarget??f.gear;
  const retracting=f.gear>.01||gearNotice==='UP'||f.time<f.gearNoticeUntil;
  const gear=f.gearFailure?'':down?'GEAR DN':retracting?'GEAR UP':'';
  const flags=touch||(!gear&&f.brake<=.12&&!input.level)?'':
    [gear,f.brake>.12?'BRAKE':'',input.level?'LEVEL':''].filter(Boolean).join('   ');
  const health=round(100*max(0,1-f.damage));
  const fault=f.flameout?(f.relight>0?'AUTO RELIGHT':'ENGINE OUT'):
    f.gearFailure==='tire'?'BLOWN TIRE':f.gearFailure?'GEAR FAILURE':
    f.damage>.002&&!m.parking?.active?'AIRFRAME  '+health+'%':f.load>.94?'HIGH LOAD':'';
  const hasFuel=f.fuelCapacity>0&&Number.isFinite(f.fuel);
  if(!fault&&!flags&&!stats.length&&!hasFuel)return;

  const S=n=>round(n*scale);
  let right=round(W-(bounds?.right??pad));
  let width=floor(min(bounds?.columns??max(131,min(230,W*.145)),W*.295));
  // Tape readouts extend below the last tick on short displays.
  const bh=max(compact?31:40,min(S(46),58));
  const ticks=H*(compact?(touch?.09:.121):.193);
  const top=ceil(cyTape+max(ticks,bh*.5+max(12,S(16))+max(11,S(14))*.5)+2);
  let bottom;
  if(bounds){
    const gap=min(7,max(4,(H>W?W*.014:H*.0145)));
    bottom=floor(H-bounds.stack-bounds.key-gap-2);
  }else if(touch){
    // The first painted frame can precede measurement of the buttons.
    bottom=floor(H*.59);
  }else{
    const stores=m.sandbox||m.freeAim||m.id===5||m.id===7||m.strike&&!m.storyFlight||sortieWeapon(m);
    bottom=floor(powerBottom(H)-S(29)-S(stores?59:26)-max(14,S(18)));
  }
  const base=max(12,S(15));
  const size=round(base*(readability===2?1.16:1));
  // Use the space under the power bar on desktop. On touch keep the
  // bottom edge tied to the actual controls, including the safe inset.
  if(hasFuel&&!touch){
    const font=min(max(12,S(16)),floor(width/9));
    const y=min(H-5,round(powerBottom(H)+font*1.65));
    fuelStrip(c,f,right,y,width,font,false);
  }
  let available=bottom-top;
  // Very short landscape phones have less than one text row between the
  // altitude and Fire. Use the inboard end of the deck, beside the tape.
  if(available<base+2){
    const edge=rail??max(bounds?.left||0,bounds?.right||0,18,W*.03);
    right=floor(W-edge-max(47,S(89))-18);
    width=max(55,min(width,floor(right-W*.68)));
  }
  if(hasFuel&&touch){
    const fuelWidth=round(base*5.2),fuelHeight=ceil(base*1.3)+4;
    fuelStrip(c,f,right,bottom-2,fuelWidth,base,true);
    if(available>=fuelHeight+base+2||available<base+2){
      bottom-=fuelHeight;
      available-=fuelHeight;
    }else{
      // Only one row fits above Fire. Share it with stores/alerts.
      right-=fuelWidth+3;
      width=max(52,width-fuelWidth-3);
    }
  }
  if(!fault&&!flags&&!stats.length)return;
  const rows=min(3,max(1,floor((available+1)/(base+3))));
  const height=max(base+2,min(size+7,floor((available+1)/rows)-1));
  const font=min(size,height-2);
  const narrow=width<115;
  // Protect critical state first. On a short phone, keep ammo in the same
  // row as the damage percentage when there isn't room for a second row.
  let issue=fault,systems=flags,score=stats.join('   ');
  if(touch&&radio)score=stats[0]||'';
  if(issue&&systems&&rows===1){
    issue+=(gear?'   '+gear:'');systems='';
  }
  if(rows<=Number(!!issue)+Number(!!systems)){
    if(touch&&score&&issue){
      const condition=issue.startsWith('AIRFRAME')?'SYS '+health+'%':issue;
      issue=(stats[0]||'')+'   '+condition;
    }
    score='';
  }
  c.save();
  c.font='600 '+font+'px Cond,sans-serif';
  c.textAlign='right';c.textBaseline='middle';
  function line(label,color,icon=false,bar=false){
    if(!label)return;
    const y=bottom-height,cy=round(y+height*.5);
    const inset=icon&&!narrow?font+9:5;
    const measured=c.measureText(label)?.width??label.length*font*.5;
    const w=bar?width:min(width,ceil(measured+inset+9)),x=right-w;
    c.fillStyle=readability?'#000':'#061721cf';
    c.beginPath();c.moveTo(x+5,y);c.lineTo(right,y);c.lineTo(right,bottom);
    c.lineTo(x,bottom);c.lineTo(x,y+5);c.closePath();c.fill();
    c.fillStyle=color;
    c.fillRect(right-2,y,2,height);
    if(icon&&!narrow)wheels(c,x+6+font*.5,cy,font);
    if(icon&&f.gear>0&&f.gear<1)c.fillRect(x+3,bottom-2,(w-5)*f.gear,2);
    if(bar&&width-measured>=33){
      const count=width-measured<46?5:8;
      const step=(width-measured-17)/count;
      for(let i=0;i<count;i++){
        c.fillStyle=i*100<health*count?color:'#ffeae43b';
        c.fillRect(x+7+i*step,cy-3,step-1.5,6);
      }
      c.fillStyle=color;
    }
    c.fillText(label,right-7,cy,w-inset-7);
    bottom=y-1;
  }
  // Let longer score summaries spill into a second row if there is
  // space, always reserving the upper rows for aircraft warnings.
  if(score&&stats.length>1){
    let count=stats.length;
    while(count>1&&(c.measureText(score)?.width??score.length*font*.5)>width-12)
      score=stats.slice(0,--count).join('   ');
    line(score,green);
    if(count<stats.length&&!radio&&bottom-top>=(height+1)*(1+!!issue+!!systems))
      line(stats.slice(count).join('   '),green);
  }else line(score,green);
  line(systems,amber,!!gear);
  line(issue,danger,false,issue.startsWith('AIRFRAME'));
  c.restore();
}
