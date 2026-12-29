import {configure,manifest} from './payload.js';

// Keep the selected category even while strikes are off. Older profiles
// without a category start with the full range of targets.
export const targetTypes={mixed:'All targets',land:'Land',sea:'Sea',bases:'Bases'};
export const targetType=value=>typeof value==='string'&&Object.hasOwn(targetTypes,value)?value:'mixed';
export function strikeSelector(value){
  const selected=targetType(value);
  return '<select id="s-targetType" data-set="targetType">'+
    Object.entries(targetTypes).map(([key,label])=>
      '<option value="'+key+'"'+(key===selected?' selected':'')+'>'+label+'</option>').join('')+'</select>';
}

// Native radios give the same illustrated choices on touch, keyboard and
// desktop, including browsers that only allow text inside a select.
export function weatherStrip(fronts,current,icon){
  const labels=['Fair','Golden','Storm','Variable','Alpenglow','Night'];
  return '<div class="freeSky" role="radiogroup" aria-labelledby="skyTitle">'+
    '<div class="skyHeading"><span id="skyTitle">Weather</span><span id="skyName"></span></div>'+
    '<div class="skyChoices">'+fronts.map((front,i)=>
      '<label title="'+front.name+' · '+front.brief+'">'+
      '<input name="freeWeather" type="radio" data-set="weather" aria-label="'+front.name+'" value="'+i+'"'+
      (current===i?' checked':'')+'>'+icon(front.name==='Alpenglow'?'alpenglow':front.icon)+
      '<span>'+(labels[i]??front.name)+'</span></label>').join('')+'</div></div>';
}

export function departure(settings){
  const {enemies,targets,touch}=settings;
  const cycle=settings.bindings?.Q??'Q';
  const kit=configure(settings.loadout);
  const missingBombs=!!targets&&!kit.bombs,missingMissiles=!!enemies&&!kit.missiles;
  let help;
  if(missingBombs&&missingMissiles)help='Equip missiles and bombs with the Bombing run preset.';
  else if(missingBombs)help='No bombs equipped. Fit bombs on the inner or outer wings for strike runs.';
  else if(missingMissiles)help='Equip missiles to engage enemy aircraft.';
  else if(!kit.missiles&&!kit.bombs)help='Explore the North Coast unarmed.';
  else if(enemies&&targets)help=touch?'Tap Weapon to switch stores and Switch target to track a new contact.':
    'Press '+cycle+' to cycle weapons, T to switch targets and Space to fire.';
  else if(targets)help=touch?'Select bombs and tap Release when the impact marker reaches the target.':
    'Use '+cycle+' to select bombs. Press Space when the impact marker reaches the target.';
  else if(enemies)help=touch?'Track a fighter and tap Fire once you have a lock.':
    'Track a fighter with T and press Space once you have a lock.';
  else help=touch?'Tap Weapon to cycle stores. Hold Fire to follow a shot.':
    'Press '+cycle+' to cycle weapons. Hold Space to follow a shot.';
  if(enemies&&settings.wingman&&!missingMissiles&&!missingBombs)
    help=touch?'Tap Fire for each lock. Target switches fighters.':'Press Space for each lock. T switches targets. '+cycle+' cycles weapons.';
  const caution=kit.inner==='bombNova'?'NOVA  ·  Under 5 km is fatal. Heavy damage to 7 km. Shockwave to 10 km.':'';
  return {manifest:manifest(kit),help,caution,missingBombs,missingMissiles};
}
