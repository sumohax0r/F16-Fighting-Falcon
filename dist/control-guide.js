import {flightBindings,shortcuts,shortcutKeys} from './inputs.js';
import {towHoldSeconds} from './flight.js';
import {cutHoldSeconds} from './rescue-limits.js';

export const devices=['Keyboard','Mouse & touch','Gamepad'];

// Store one physical key per cap. Keep the action, hold time and other
// instructions outside the cap, including when a player reassigns a key.
function reference(tab,invert){
  const down=invert?'down':'up';
  const lineUp='Line up on deck · Hold '+towHoldSeconds+' s';
  const eject='Eject in flight · Hold 1.25 s',cut='Skip recovery · Hold '+cutHoldSeconds+' s';
  const reload='Free flight reload · After 5 s';
  if(tab==='Gamepad')return [
    ['Flying','Pull back to climb, regardless of the pitch setting. Bank and pull to tighten a turn.',
      ['Pitch and bank','Left stick'],['Rudder left / right','LB','RB'],['Throttle up / down','D-pad ↑','D-pad ↓'],
      ['Afterburner · Hold','RT'],['Brakes · Hold','LT'],['Landing gear','B'],[lineUp,'LT'],['Level out · Hold','A']],
    ['Weapons and stores','Hold the action button to follow a weapon.',
      ['Fire or perform mission action','View'],['Cycle weapons / strike camera','D-pad ←'],['Switch target','R3'],
      [reload,'D-pad →'],['Drop tanks','L3']],
    ['Camera and menus','',
      ['Look around','Right stick'],['Change view','Y'],['Map','X'],['Flight menu','Start'],
      ['Move / adjust','D-pad ↕','D-pad ↔'],['Confirm / back','A','B']],
    ['Ejection and recovery','Release before the hold ends to cancel.',
      [eject,'LB + RB'],['Steer','Left stick'],['Spread out / airbrake · Hold','LT'],[cut,'B']]
  ];
  if(tab==='Mouse & touch')return [
    ['Mouse','Drag '+down+' to climb or sideways to bank. Release to center the stick.',
      ['Pitch and bank','Left drag'],['Look around','Right drag'],['Throttle','Scroll']],
    ['Touch steering','Drag the stick '+down+' to climb. For motion controls, hold your phone sideways and tap Phone tilt. Tip the top toward you to climb or lower an edge to bank.',
      ['Use the stick','Joystick'],['Steer by tilting','Phone tilt'],['Recalibrate tilt','Center'],['Look around · Drag','Eye']],
    ['Flight controls','',
      ['Throttle · Slide up or down','%'],['Afterburner · Hold','A/B'],['Brakes · Hold','Brake'],
      ['Landing gear','Gear'],[lineUp,'Brake'],['Level out · Hold','Level']],
    ['Weapons and stores','Use the action button when the cue appears. Hold it to follow a weapon.',
      ['Mission action','Arm','Fire','Record'],['Cycle weapons / strike camera','Weapon'],['Switch target','Target'],
      [reload,'Reload'],['Jettison fuel','Drop tanks'],['Tanker / base / clear','Fuel']],
    ['Ejection and recovery','Release before the hold ends to cancel.',
      [eject,'Flight menu','Eject'],['Steer','Drag'],['Slow in freefall','Spread out'],['Slow under canopy','Airbrake'],[cut,'Skip / Cut']]
  ];
  return [
    ['Flying','Bank to turn. Add a little pitch up to tighten the turn.',
      ['Pitch up / down',...(invert?['↓','↑']:['↑','↓'])],['Bank left / right','←','→'],
      ['Throttle up / down','W','S'],['Rudder left / right','A','D'],['Afterburner · Hold','Shift'],
      ['Brakes · Hold','B'],['Landing gear','G'],[lineUp,'B'],['Level out · Hold','Ctrl']],
    ['Weapons and stores','Cycle through all types to return to automatic selection. Track to guide the selected weapon. Hold the action key to follow it.',
      ['Fire or perform mission action','Space'],['Cycle weapon types','Q'],['Strike camera','X'],
      ['Track or switch target offline','T'],['Switch multiplayer target','Y'],[reload,'R'],['Drop tanks','J'],['Tanker / base / clear','N']],
    ['Camera and menus','Hold L and move the mouse to look around. Keep the pointer at either edge to turn continuously. Release to recenter.',
      ['Free look · Hold','L'],['Change view','C'],['Map','M'],['Show / hide HUD','H'],
      ['Multiplayer chat','T'],['Stats for nerds','~'],['Flight menu','Esc'],['Full screen','F']],
    ['Ejection and recovery','Release before the hold ends to cancel.',
      [eject,'E'],['Steer left / right','←','→'],['Dive / slow in freefall','↑','↓'],['Spread out / airbrake · Hold','Shift'],[cut,'X']]
  ];
}

export function controlGuide(tab,settings){
  const bindings=flightBindings(settings.bindings),used=Object.values(bindings);
  function key(name,k){
    if(tab!=='Keyboard'||!shortcuts.includes(k))return '<kbd>'+k+'</kbd>';
    return '<select id="key-'+k+'" data-shortcut="'+k+'" aria-label="'+name+' shortcut">'+
      shortcutKeys.map(value=>'<option '+(bindings[k]===value?'selected':used.includes(value)?'disabled':'')+'>'+value+'</option>').join('')+'</select>';
  }
  const sections=reference(tab,settings.invert).map(([title,tip,...rows])=>
    '<details open><summary>'+title+'</summary>'+
    (tip?'<p>'+tip+'</p>':'')+
    rows.map(([name,...keys])=>'<div class="row"><span>'+name+'</span><div class="keys">'+
      keys.map(k=>key(name,k)).join('')+'</div></div>').join('')+'</details>').join('');
  return '<section id="guide" aria-label="Control guide"><div class="tabs" role="group" aria-label="Input device">'+
    devices.map(t=>'<button data-tab="'+t+'" aria-pressed="'+(t===tab)+'">'+t+'</button>').join('')+'</div>'+
    (tab==='Keyboard'?'<div class="row"><span>Flight shortcuts</span><button id="resetKeys">Reset keys</button></div>':'')+
    sections+'</section>';
}

function climbKey(settings,gamepad,tilt){
  if(gamepad)return 'Pull back';
  if(settings.touch&&tilt)return 'Tilt back';
  return (settings.touch?'Stick ':'')+(settings.invert?'↓':'↑');
}

// A short, single-row reminder. On a phone only show departure-specific
// advice in the unused mission slot. The stick and power keys label themselves.
export function openingHints(settings,gamepad,m,departure,tilt=false){
  if(!settings.hints||m.online||m.id===1)return [];
  const bindings=flightBindings(settings.bindings);
  const touch=!gamepad&&settings.touch;
  const climb=climbKey(settings,gamepad,tilt);
  const burner=gamepad?'RT':touch?'A/B':'Shift';
  if(!m.id){
    if(departure?.tanker&&m.tankers?.length)return [];
    if(settings.location===10)return [[touch?'Hold course':'Hold course for automatic hook'],['Go around',burner]];
    if(departure?.start?.grounded){
      const deck=settings.location===9;
      return [[deck?'Hold to launch':'Hold afterburner',burner],[deck?'Climb off bow':'Climb at 145 kt',climb],
        ['Gear up',gamepad?'B':touch?'Gear':bindings.G]];
    }
    if(settings.location===4)return [['Hold for Mach 1',burner]];
  }
  if(settings.touch)return [];
  if(m.id===4)return gamepad?[['Rudder','LB','RB'],['Throttle','D-pad ↕'],['Brakes','LT']]:
    [['Rudder','A','D'],['Throttle','W','S'],['Brakes','B']];
  return gamepad?[['Fly','Left stick'],['Throttle','D-pad ↕'],['View','Y']]:
    [['Pitch','↑','↓'],['Bank','←','→'],['Throttle','W','S'],['View',bindings.C]];
}

export function clearForHints(f,m,u,view){
  return f.time<=11&&view!==1&&!m.online&&!m.button&&!m.warning&&!m.incoming&&!m.ejectProgress&&
    !m.strike?.optics&&!u.drag&&!u.looking&&!f.crashed&&!f.tow&&!f.canTow&&!f.arrest&&!f.arrested&&!f.catapult;
}

// Only use markup for static controls and validated bindings. Mission text,
// player names and server messages are always written through textContent.
export function hintStrip(hints){
  return hints.map(([label,...keys])=>'<span>'+keys.map(key=>'<kbd>'+key+'</kbd>').join('')+label+'</span>').join('');
}

export function taskKey(settings,gamepad,m,f,tilt=false){
  if(!settings.hints||m.id!==1||m.done)return '';
  switch(m.stage){
    case 0:
      if(f.ias<=140)return gamepad?'RT':settings.touch?'A/B':'Shift';
      return climbKey(settings,gamepad,tilt);
    case 1:return gamepad?'B':settings.touch?'Gear':settings.bindings?.G??'G';
    case 3:return gamepad?'A':settings.touch?'Level':'Ctrl';
    default:return '';
  }
}
