// Keep the chosen sortie and the action in sync. Focus alone never changes
// either. Check the actual layout on activation so rotation needs no reset.
export function bindSorties(rows,action,initial,preview,open){
  function choose(row){
    for(const item of rows){
      item.tabIndex=item===row?0:-1;
      item.setAttribute('aria-pressed',String(item===row));
    }
    action.dataset.id=row.dataset.id;
    const name=preview(+row.dataset.id);
    action.textContent='View briefing';
    action.ariaLabel='View briefing for '+name;
  }
  for(const [i,row] of rows.entries()){
    row.onclick=()=>{
      if(!action.getClientRects().length)return open(+row.dataset.id);
      choose(row);
    };
    row.onkeydown=e=>{
      const n=rows.length;
      const stride=rows[1]&&rows[1].offsetLeft!==rows[0].offsetLeft?2:1;
      const index={ArrowUp:(i+n-stride)%n,ArrowDown:(i+stride)%n,ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];
      if(index===undefined)return;
      e.preventDefault();
      choose(rows[index]);
      rows[index].focus();
    };
  }
  action.onclick=()=>open(+action.dataset.id);
  const current=rows.find(row=>+row.dataset.id===initial)??rows[0];
  choose(current);
  current.scrollIntoView({block:'nearest'});
}

// Each pair is an observable cue and a pilot action. Navigation uses the
// real surveyed route, while these short notes explain what changes there.
const plans=[
  [],
  [['Launch','Use afterburner on runway 36. At 145 kt lift the nose, then raise the gear.'],
   ['Intercept','Hold a 15° climb. Above 10,000 ft, level off and pass Mach 1.'],
   ['Transmit','Stay level and supersonic for eight seconds to establish the link.']],
  [['Navigate','Steer for each amber diamond. The white diamond previews the next bend.'],
   ['Receive','Pass within 0.36 NM and 400 ft of each signal. Break on SCAN. Bank and pull on launch.'],
   ['Stay hidden','Collect all six in order. Dive below 3,600 ft if the radar meter fills.']],
  [['Intercept','Close to 0.8 NM. Brake as you catch up.'],
   ['Identify','Center the contact for three seconds. Turn on SCAN, bank and pull on launch. Your outline stays saved.'],
   ['Confirm','Hold the final shot for five continuous seconds before it escapes the bay.']],
  [['Line up','You start left of the runway. Ease right, then straighten onto heading 360°.'],
   ['Descend','Keep the wheels down. Hold 145–175 kt and follow the glide cue.'],
   ['Touch down','Raise the nose gently over the threshold. Brake to a full stop on runway 36.']],
  [['Pursue','Bank left at entry. Use afterburner on straights and brake before sharp bends. Stay under 1,000 ft.'],
   ['Lock','Keep the drone in the sight through its turns. You can fire from the start.'],
   ['Intercept','The drone tires with each escape. Save a missile for a straight before the exit.']],
  [['Approach','Stay below 450 ft for at least 15 seconds. Climb to 1,400–2,100 ft on cue.'],
   ['Photograph','Center the dish and record for three steady seconds. Clear the ridge above 1,300 ft.'],
   ['Transmit','Descend below 650 ft. Hold level at both receivers for five seconds each. Cross the exit.']],
  [['First pass','Arm and stay below 400 ft for 12 seconds. Climb to 900–1,600 ft on cue.'],
   ['Guide','Center the steering bar, release on green and keep the ship ahead until impact.'],
   ['Second pass','Turn left. Fly below 500 ft for 10 seconds, re-arm and climb to 1,650–2,300 ft. Destroy both in 3 min 35 s.']],
  [['Enter','Follow the river left. Stay below 650 ft above the water and between the amber markers.'],
   ['Race','Build to 330 kt on straights. Brake before tight bends and pull through the turn.'],
   ['Finish','Pass under the wires and above the bridge. Clear 16 gates within 3 min 55 s.']],
  [['Ingress','Cross the three amber gates at 4,000, 2,000 and 4,000 ft. The last gate engages autopilot.'],
   ['Free fall','Find the spinning radar in the video. Center the antenna. Queue when prompted or release on green. Hold steady until release.'],
   ['Extract','Watch the impact. If you miss, follow the retry cue. Fly to the exit at 5,500 ft.']],
  [['Ingress','Stay below 1,800 ft between the first two markers, then climb through 6,000 to 12,000 ft.'],
   ['Laser guide','On autopilot, find the moving ship. Release on green. Stay in the sensor and track the bridge until impact. Switching views breaks guidance.'],
   ['Extract','One spare bomb is fitted. When the jammer goes dark, fly north to the exit at 7,000 ft.']],
  [['Climb','Cross the first ridge at 12,000 ft. Follow the marks up to 28,000 ft using afterburner.'],
   ['Penetrate','Autopilot holds the run. Center the striped roof hatch, release on green and wait for the buried charge.'],
   ['Confirm','Keep the sight on the hatch to record the blast. Cross the exit ridge at 22,000 ft.']]
];
export const photoRange=loadout=>loadout?.inner==='recon'?'1.2':'0.8';
function plan(id,loadout){
  if(id!==3)return plans[id];
  const [first,...rest]=plans[id];
  return [[first[0],first[1].replace('0.8',photoRange(loadout))],...rest];
}
export function missionSteps(id,spec,loadout,format=text=>text){
  // Mercy moves while the pilot closes. The join starts the fight anywhere
  // on the approach, so these numbers describe the route, not trigger gates.
  const phases=id===26?['Sound · 1–2','On join','Ridges · 3–9']:['Start','Objective','Finish'];
  const steps=spec?.steps?.map((action,i)=>[phases[i],action])??plan(id,loadout);
  const tips=spec?.steps&&spec.detail?'<details><summary>Flight tips</summary><p>'+format(spec.detail)+'</p></details>':'';
  return '<ol id="routeSteps" class="briefInstructions missionPlan">'+steps.map(([title,action])=>
    '<li><strong>'+title+'</strong><span>'+format(action)+'</span></li>').join('')+'</ol>'+tips;
}

// The written missions also serve as a plain-text reference. In the cockpit
// briefing, show just the pilot's active control and the verb it performs.
const keycap=value=>'<kbd>'+value+'</kbd>';
export function briefingActions(text,touch,gamepad){
  const key=keycap(gamepad?'View':'Space');
  const clause=/\b(?:press(?:ing)? Space or (?:tap(?:ping)? )?|use Space or |tap |press )(Arm|Boost|Cover|Decoy|Fire|Mark|Photo|Read|Record|Release|Scan|Send|Tag)\b(?: or press Space)?/gi;
  return text.replace('the arrow keys, stick or drag',gamepad?'the left stick':touch?'the stick':'the arrow keys or drag')
    .replace(clause,(phrase,action)=>{
      const tapping=touch&&!gamepad,gerund=/^pressing/i.test(phrase);
      const verb=tapping?(gerund?'tapping':'tap'):gerund?'pressing':/^use/i.test(phrase)?'use':'press';
      const prefix=/^[A-Z]/.test(phrase)?verb[0].toUpperCase()+verb.slice(1):verb;
      const label=action==='Photo'?'take a photo':action==='Decoy'?'deploy a decoy':action.toLowerCase();
      return prefix+' '+(tapping?keycap(action):key+' to '+label);
    });
}

export function firstMove(id,spec,settings,gamepad=false,formatted=false){
  const key=formatted?keycap:value=>value;
  const touch=settings.touch&&!gamepad;
  const climb=gamepad?'Pull back':touch?key('Stick')+(settings.invert?' down':' up'):key(settings.invert?'↓':'↑');
  if(spec.lesson){
    const lead=formatted?briefingActions(spec.lesson,touch,gamepad):spec.lesson;
    if(id!==26||!settings.hints)return lead;
    const bank=gamepad?key('Left stick')+' right':touch?key('Stick')+' right':key('→');
    return lead+'<br>'+bank+' to bank · '+climb+' to climb';
  }
  const burner=key(gamepad?'RT':touch?'A/B':'Shift'),brake=key(gamepad?'LT':touch?'Brake':'B');
  const gear=key(gamepad?'B':touch?'Gear':settings.bindings?.G??'G');
  const stick=key(gamepad?'Left stick':touch?'Stick':'Arrows');
  const action=key(gamepad?'View':'Space'),level=key(gamepad?'A':touch?'Level':'Ctrl');
  const bank=gamepad||touch?'Bank left':key('←')+' bank left';
  switch(id){
    case 1:return 'Hold '+burner+' · '+climb+' to climb at 145 kt · '+gear+' for gear';
    case 2:return touch?stick+' to steer · '+level+' to recover':gamepad?stick+' to steer · '+key('X')+' for map':
      key('←')+' '+key('→')+' bank · '+key('↑')+' '+key('↓')+' pitch · '+key('M')+' for map';
    case 3:return burner+' to close · '+brake+' to slow';
    case 4:return touch?'Steer right · '+brake+' on the ground':
      (gamepad?key('LB')+' '+key('RB')+' to align':key('A')+' '+key('D')+' align · '+key('W')+' '+key('S')+' throttle')+' · '+brake+' to brake';
    case 5:return bank+' · '+(touch?key('Fire'):action+' to fire')+' on lock';
    case 6:return level+' to level · '+(touch?'Tap '+key('Record'):action+' to record');
    case 7:return touch?'Tap '+key('Arm')+' · '+key('Release')+' on green':action+' to arm · Press again on green to release';
    case 8:return bank+' · '+brake+' to brake';
    default:return 'Fly the markers · '+stick+' to aim on autopilot';
  }
}

// Flight is already staged at time zero. This clock runs over that view
// without taking focus or requiring another gesture. A hidden tab can
// suspend animation frames, so always give it a fresh count on return.
export function prepareTakeoff(current,select){
  const clock=document.createElement('div');
  clock.id='takeoffClock';
  clock.setAttribute('role','status');
  document.body.append(clock);
  let start=null;
  const restart=()=>{start=null};
  document.addEventListener('visibilitychange',restart);
  return new Promise(resolve=>{
    function finish(launch){
      document.removeEventListener('visibilitychange',restart);
      clock.remove();
      resolve(launch);
    }
    function count(now){
      if(!current())return finish(false);
      if(!document.hidden){
        start??=now;
        const remaining=3-Math.floor((now-start)/1000);
        if(remaining<=0)return finish(true);
        const label='Control in '+remaining;
        if(clock.textContent!==label){clock.textContent=label;select()}
      }
      requestAnimationFrame(count);
    }
    requestAnimationFrame(count);
  });
}
