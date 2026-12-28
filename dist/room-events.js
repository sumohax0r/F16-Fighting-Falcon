import {separations,respawnTimes} from './multiplayer-client.js';

// Keep a small set of approved labels and settings. Neither a room object
// nor the players, error text, invite or queue ticket goes to analytics.
function settings(room,host){
  const fields={room_access:room.private?'private':'public',room_role:host?'host':'pilot'};
  if(['coop','teams','dogfight','hill'].includes(room.mode))fields.room_mode=room.mode;
  if(['low','high','sea'].includes(room.scenario))fields.room_scenario=room.scenario;
  if(separations.includes(room.separation))fields.separation_km=room.separation/1000;
  const n=room.players?.length;
  if(Number.isInteger(n)&&n>=1&&n<=10)fields.player_count=n;
  if(room.mode==='coop'){
    if(Number.isInteger(room.aiCount)&&room.aiCount>=0&&room.aiCount<=25)fields.ai_count=room.aiCount;
    if(respawnTimes.includes(room.aiRespawn))fields.ai_respawn_s=room.aiRespawn;
  }
  return fields;
}

const seconds=n=>Math.max(0,Math.min(3600,Math.round(n/5)*5));
function category(status){
  switch(status){
    case 400:case 413:case 415:return 'invalid';
    case 401:case 403:return 'denied';
    case 404:return 'unavailable';
    case 409:return 'conflict';
    case 410:return 'expired';
    case 429:return 'rate_limit';
    default:return status>=500?'server':'network';
  }
}

export function roomEvents(track){
  let current,round,queue;
  const interrupted=new Set();
  function menu(action){track('multiplayer_menu',{room_action:action})}
  function error(action,status){
    // Automatic list and queue polls should report each outage once.
    if(action==='list'||action==='wait'){
      if(interrupted.has(action))return;
      interrupted.add(action);
    }
    track('room_error',{room_action:action,room_error_type:category(status)});
  }
  function recovered(action){interrupted.delete(action)}
  function stage(name){
    if(!queue)return;
    track('room_queue',{queue_stage:name,queue_reason:queue.reason,
      queue_seconds:seconds((Date.now()-queue.start)/1000)});
    if(name!=='entered'&&name!=='ready')queue=null;
  }
  function waiting(status){
    recovered('wait');
    if(!queue){
      const reason=['capacity','rooms'].includes(status.reason)?status.reason:'line';
      queue={start:Date.now(),ready:false,reason};
      stage('entered');
    }
    if(status.ready&&!queue.ready){queue.ready=true;stage('ready')}
  }
  function finish(result){
    if(!round||round.ended)return;
    round.ended=true;
    track('room_round_end',{...round.fields,room_result:result,round_seconds:seconds(round.time)});
  }
  function room(snapshot,id,admission,invite){
    const host=id===snapshot.admin;
    current=settings(snapshot,host);
    if(admission==='create'||admission==='claim'){
      if(admission==='claim')stage('claimed');
      track('room_create',{...current,room_source:admission==='claim'?'queue':'direct'});
    }else if(admission==='join'){
      track('room_join',{...current,room_source:host?'takeover':invite?'invite':'list'});
    }
    if(snapshot.phase!=='playing'){
      finish('lobby');round=null;
    }else if(!round||round.match!==snapshot.match){
      finish('restarted');
      // A restored stream can carry the same round several times. Match
      // numbers are local comparison keys only, never event parameters.
      const team=snapshot.players?.find(p=>p.id===id)?.team;
      round={match:snapshot.match,fields:current,team,ended:false,time:0};
      track('room_start',{...current});
    }
  }
  function frame(snapshot){
    if(!round||round.ended||snapshot.match!==round.match)return;
    if(Number.isFinite(snapshot.time))round.time=snapshot.time;
    if(snapshot.won===true){
      // A team round sends the same final frame to both sides.
      const winner=snapshot.battle?.winner||snapshot.contest?.winner;
      finish(winner&&round.team!==winner?'defeat':'victory');
    }
  }
  function exit(reason,status){
    if(queue)stage(reason==='page_exit'?'page_exit':'cancelled');
    if(!current)return;
    if(reason==='disconnected')error('stream',status);
    finish(reason);
    track('room_exit',{...current,room_result:reason});
    current=round=null;
  }
  return {menu,error,recovered,waiting,stage,room,frame,exit};
}
