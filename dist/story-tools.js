import {position,rangeLabel} from './flight.js';

export function actor(s,kind,label,pos,hostile=false){
  const item={kind,label,pos:Array.isArray(pos)?position(...pos):pos.clone(),hostile,
    hidden:false,hdg:0,pitch:0,bank:0};
  s.actors.push(item);
  return item;
}

const delta=position();
export const facing=(f,pos)=>delta.subVectors(pos,f.pos).normalize().dot(f.forward);
export const nm=rangeLabel;
export function clock(seconds){
  const t=Math.max(0,Math.ceil(seconds));
  return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
}

export function burst(m,f,pos){
  (m.impacts??=[]).push({time:f.time,pos:pos.clone(),kind:'air',scale:1});
}
