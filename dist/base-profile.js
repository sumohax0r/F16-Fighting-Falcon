// Shared by the team-mode sight and the room simulation. Only the
// server resolves obstruction, damage, inventory and victory.
import {carrier,airport,onDeck} from './airfields.js';
import {fieldSurface,fixtures,infield} from './field.js';
import {cities} from './skyline-plan.js';

export const maxHp=60,pointLimit=40,bombDamage=4,missileDamage=1,basePoints=2;
export const baseFor=team=>team==='red'?carrier:airport;
export const baseRange=kind=>kind==='bomb'?12000:6000;
export const otherTeam=team=>team==='red'?'blue':'red';
const gravity=9.81,drag=.016;

// A direct hit is on the flight deck, runway, paved apron or a station
// fixture. The grass surrounding the runway is deliberately excluded.
export function baseContains(team,x,z){
  if(team==='red')return onDeck(x,z);
  if(!infield(x,z))return false;
  if(fieldSurface(x,z)!=='grass')return true;
  const local=x-airport.x;
  return fixtures.some(([cx,cz,w,d])=>Math.abs(local-cx)<=w/2&&Math.abs(z-cz)<=d/2);
}

export function baseTrajectory(origin,forward,speed,kind){
  const bomb=kind==='bomb',v=bomb?speed:speed+585;
  return {origin,kind,vx:forward.x*v,vy:forward.y*v,vz:forward.z*v,
    gravity:bomb?gravity:0,drag:bomb?drag:0,limit:bomb?60:baseRange(kind)/v};
}

export function basePoint(path,t,out={}){
  const {origin,vx,vy,vz,gravity,drag}=path;
  const travel=drag?-Math.expm1(-drag*t)/drag:t;
  out.x=origin.x+vx*travel;
  out.y=origin.y+t*(vy-.5*gravity*t);
  out.z=origin.z+vz*travel;
  return out;
}

// Time at which a descending store crosses the target's surface plane.
// A missile pointed above the horizon has no such intercept.
export function planeTime(path,y){
  const dy=path.origin.y-y,v=path.vy;
  if(dy<0)return Infinity;
  if(!path.gravity)return v<0?-dy/v:Infinity;
  return (v+Math.sqrt(v*v+2*path.gravity*dy))/path.gravity;
}

export function baseCue(f,team,kind){
  const base=baseFor(team),p=f.pos;
  const path=baseTrajectory(p,f.forward,f.speed,kind);
  // A city sortie uses the same release constraints and magazine. A
  // flight inside the original base envelope always keeps its base cue.
  const limit=baseRange(kind),distance=q=>Math.hypot(q.x-p.x,q.z-p.z);
  const city=distance(base)>limit&&cities.find(c=>distance(c)<=limit);
  const target=city||base,range=distance(target);
  const inRange=range<=limit&&f.speed>=55&&p.y>=target.y+12&&(f.gear??0)<=.05;
  const t=planeTime(path,target.y),time=Math.min(t,path.limit);
  const out=basePoint(path,time);
  const hit=!city&&inRange&&t<=path.limit&&baseContains(team,out.x,out.z);
  return {...out,time,range,inRange,hit,...(city&&{city})};
}
