// Campaign, free flight and authoritative room ticks use the same clock.
// Range, cone and required dwell remain properties of the encounter.
export function advanceLock(before,dt,tracking,seconds,loss=1.22){
  return Math.max(0,Math.min(1,before+dt*(tracking?1/seconds:-loss)));
}

// Use the same designation for the physical sight, HUD and camera feed.
// A new round can already be tracking a different threat in Dead Air.
export function startStorySight(m){
  const s=m.storyFlight;
  if(!s.weaponSight)return;
  m.sensor=null;
  m.code='';
  s.weaponSight=false;
}

export function updateStorySight(m){
  if(!m.target||m.done)return;
  const armed=m.button==='Fire';
  const guiding=m.rockets?.some(shot=>!shot.track||shot.track.pos===m.target);
  const pending=guiding&&m.storyFlight.tracking?.pos===m.target&&m.aim>0;
  if(!armed&&!guiding)return;
  m.storyFlight.weaponSight=true;
  if(!armed&&!pending){
    m.code='AWAY';
    m.aim=0;
  }else m.code=m.ready?'LOCK':m.aim===1?'HOLD':'SEEK';
  m.sensor=m.aim>0||m.code==='AWAY'?m.target:null;
}

// Neither a photographic reticle nor a free-aim/bomb sight is a seeker.
// Read the recorded state as well as the live one, without comparing
// target vector identity across replay snapshots.
const sightCodes=new Set(['SEEK','LOCK','AWAY','HOLD']);
export function missileCue(m){
  if(!m.target||m.done||m.freeAim||m.bomb)return '';
  if(m.storyFlight){
    if(!sightCodes.has(m.code))return '';
  }else if(m.id!==5&&!(m.sandbox&&m.air&&(!m.baseMode||m.baseMode==='air')))return '';
  if(m.code==='AWAY')return 'AWAY';
  if(m.code==='COOL'||m.code==='OUT'||m.code==='HOLD')return m.code;
  if(m.ready)return 'LOCK';
  if(m.code!=='SEEK'&&m.button!=='Fire')return '';
  return m.aim>0?'TRACK '+Math.min(99,Math.floor(m.aim*100))+'%':'SEEK';
}

// Both displays use the same open corners, clockwise acquisition sweep
// and closed ring on confirmation. Keep the target itself unobscured.
export function drawSeeker(c,x,y,r,m,frame,progress){
  c.save();
  c.strokeStyle=frame;
  c.lineWidth=Math.max(1.8,r*.102);
  c.beginPath();
  const inner=m.ready?0:r*.46;
  for(const i of [-1,1])for(const j of [-1,1]){
    c.moveTo(x+i*inner,y+j*r);
    c.lineTo(x+i*r,y+j*r);
    c.lineTo(x+i*r,y+j*inner);
  }
  c.stroke();
  if(m.aim>0&&m.code!=='AWAY'){
    c.strokeStyle=progress;c.lineWidth=Math.max(2.5,r*.14);
    c.beginPath();
    c.arc(x,y,r*1.36,-Math.PI/2,Math.PI*(2*m.aim-.5));
    c.stroke();
  }
  c.restore();
}
