import {limits,radius,minClearance} from '../dist/air-contest.js';

export class AirContest{
  constructor(mode,[x,y,z]){
    this.mode=mode;
    this.limit=limits[mode];
    this.winner=null;
    if(mode==='hill'){
      this.center=[x,y,z];
      this.seconds={blue:0,red:0};
      this.hold=new Map();
      this.loaded=new Set();
      this.control='waiting';
      this.inside=[];
    }
  }
  step(game,dt){
    if(this.mode!=='hill'||game.won)return;
    const [x,,z]=this.center;
    this.inside=[];
    this.control='neutral';
    for(const a of game.actors.values()){
      if(a.updated!==null)this.loaded.add(a.team);
      if(!game.active(a)||game.time-a.updated>.55)continue;
      const [px,py,pz]=a.pos;
      if(Math.hypot(px-x,pz-z)>radius||py<Math.max(0,game.ground(px,pz))+minClearance)continue;
      this.inside.push(a.id);
      if(this.control==='neutral')this.control=a.team;
      else if(this.control!==a.team)this.control='contested';
    }
    // On a close start neither side earns free seconds while the other
    // loads scenery. Bound the grace so an idle pilot can't stall a match.
    if(this.loaded.size<2&&game.time<15)this.control='waiting';
    const team=this.control;
    if(team==='blue'||team==='red'){
      // Fractions carry between passes. Extra wingmen do not speed up the clock.
      for(const id of this.inside)this.hold.set(id,(this.hold.get(id)||0)+dt);
      this.seconds[team]+=dt;
      game.scores[team]=Math.min(this.limit,Math.floor(this.seconds[team]+1e-8));
      this.finish(game,team);
    }
  }
  finish(game,team){
    if(game.won||game.scores[team]<this.limit)return;
    this.winner=team;game.won=true;
    game.shots.length=0;
    for(const a of game.actors.values()){a.target=null;a.lock=0}
  }
  frame(){
    const {mode,limit,winner,center,control,inside}=this;
    const hold=center&&Object.fromEntries(Array.from(this.hold,([id,t])=>[id,Math.min(limit,Math.floor(t+1e-8))]));
    return {mode,limit,winner,...(center&&{center,control,inside,hold})};
  }
}
