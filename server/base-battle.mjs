import {baseCue,baseTrajectory,basePoint,baseFor,baseContains,otherTeam,planeTime,
  maxHp,pointLimit,bombDamage,missileDamage,basePoints} from '../dist/base-profile.js';

const tenth=v=>Math.round(v*10)/10;
const vector=([x,y,z])=>({x,y,z});
const array=({x,y,z})=>[x,y,z];

// Match owns the clock, pilots, scores and event sequence. Ground attacks
// use the latest accepted pose, never a client-supplied point or hit.
export class BaseBattle{
  constructor(){
    this.hp={blue:maxHp,red:maxHp};
    this.rounds=[];
    this.winner=null;
    this.reason=null;
  }
  launch(game,a,kind,life,direction){
    if(game.won||!game.active(a)||a.npc||a.life!==life||a.cooldown>0||a.base||
       game.time-a.updated>.55||a.gear>.05)return false;
    const key=kind==='bomb'?'bombs':'ammo';
    if(!(a[key]>0))return false;
    const pos=vector(a.pos),forward=vector(direction(a.rot)),to=otherTeam(a.team);
    const cue=baseCue({pos,forward,speed:a.speed},to,kind);
    if(!cue.inRange)return false;
    const path=baseTrajectory(pos,forward,a.speed,kind);
    const round={id:++game.serial,from:a.id,to,kind,path,age:0,pos:[...a.pos],
      rot:[...a.rot],crossing:cue.city?Infinity:planeTime(path,baseFor(to).y)};
    this.rounds.push(round);
    a[key]--;a.cooldown=kind==='bomb'?1.15:3;a.lock=0;
    this.event(game,round,kind==='bomb'?'baseBomb':'baseMissile');
    return true;
  }
  event(game,r,type){
    game.event(type,r.from,r.to,r.pos);
    Object.assign(game.events.at(-1),{kind:r.kind,roundId:r.id});
  }
  finish(game,team){
    if(game.won)return;
    const destroyed=this.hp[otherTeam(team)]===0;
    if(!destroyed&&game.scores[team]<pointLimit)return;
    this.winner=team;this.reason=destroyed?'base':'points';game.won=true;
    this.rounds.length=game.shots.length=0;
    for(const actor of game.actors.values()){actor.target=null;actor.lock=0}
  }
  impact(game,r,hit,ground=false){
    if(hit||ground)game.damage.blast(r.kind,r.pos,game.time,hit&&r.to==='red'?'deck':'ground');
    this.event(game,r,hit?'baseHit':'baseMiss');
    if(!hit)return;
    const team=otherTeam(r.to),old=this.hp[r.to];
    const hp=this.hp[r.to]=Math.max(0,old-(r.kind==='bomb'?bombDamage:missileDamage));
    // Fractional missile damage aggregates across the team. Four missile
    // hits are worth the same as one direct drop. A miss awards nothing.
    const pairs=value=>Math.floor((maxHp-value)/bombDamage);
    game.scores[team]+=(pairs(hp)-pairs(old))*basePoints;
    this.finish(game,team);
  }
  advance(game,r,dt,attitude){
    const {path,to}=r,base=baseFor(to),next=Math.min(path.limit,r.age+dt);
    const old=r.age;
    // Sweep the fall, including the exact instant the round crosses the
    // deck. Long simulation steps must never tunnel through a narrow ship.
    const steps=Math.max(1,Math.ceil((next-old)*Math.hypot(path.vx,path.vy,path.vz)/28));
    const point={};
    for(let i=1;i<=steps;i++){
      let t=old+(next-old)*i/steps;
      if(r.age<r.crossing&&t>=r.crossing){
        basePoint(path,r.crossing,point);
        if(baseContains(to,point.x,point.z)){
          r.pos=[point.x,base.y,point.z];this.impact(game,r,true);return false;
        }
      }
      basePoint(path,t,point);
      const {x,y,z}=point;
      const pos=array(point);
      const obstacle=game.damage.obstacle(r.pos,pos,game.time,t-r.age,r.kind);
      if(obstacle){
        if(game.descending.size)game.sweep(r.pos,obstacle.point,r.kind==='bomb'?3:5);
        r.pos=obstacle.point;
        this.event(game,r,obstacle.properties?'baseCity':'baseMiss');
        if(obstacle.properties)game.events.at(-1).properties=obstacle.properties;
        return false;
      }
      // The server terrain is a conservative maximum over a 100 m cell.
      // On the flat apron the surveyed pavement height is more precise.
      if(y<4200){
        const floor=to==='blue'&&y<150&&baseContains(to,x,z)?base.y:Math.max(0,game.ground(x,z));
        if(y<=floor){
          r.pos=[x,floor,z];this.impact(game,r,false,true);return false;
        }
      }
      if(game.descending.size)game.sweep(r.pos,pos,r.kind==='bomb'?3:5);
      r.pos=pos;r.age=t;
    }
    if(next>=path.limit){this.impact(game,r,false);return false}
    const speed=Math.hypot(path.vx,path.vz)*Math.exp(-path.drag*next);
    r.rot=attitude(Math.atan2(path.vx,-path.vz),Math.atan2(path.vy-path.gravity*next,speed));
    return true;
  }
  step(game,dt,attitude){
    if(!this.rounds.length||game.won)return;
    const active=this.rounds.filter(r=>this.advance(game,r,dt,attitude));
    if(!game.won)this.rounds=active;
  }
  frame(actors){
    return {hp:{...this.hp},maxHp,limit:pointLimit,winner:this.winner,reason:this.reason,
      bombs:Object.fromEntries(Array.from(actors.values(),a=>[a.id,a.bombs])),
      rounds:this.rounds.map(r=>({id:r.id,from:r.from,kind:r.kind,pos:r.pos.map(tenth),
        rot:r.rot.map(v=>Math.round(v*10000)/10000)}))};
  }
}
