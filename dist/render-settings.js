import {profiles} from './fidelity.js';
import {chooseEffect,restoreEffects,graphicsEffects,effectChoice,effectCount,autoMotion} from './render-options.js';
import {icon} from './icons.js';

const groups=[
  ['Materials','loadout',[
    ['normals','Surface normals','Relief on panels, roofs, stone and uneven ground.'],
    ['roughness','Surface roughness','Vary how sharply paint, metal and rock catch the light.'],
    ['wear','Material wear','Worn edges, weathering and fine scratches.'],
    ['grime','Aircraft grime','Dirt builds up on your jet and washes away in rain.']
  ]],
  ['Lighting','sun',[
    ['shadows','Dynamic shadows','Cast shadows from the jet, cockpit and nearby structures.'],
    ['occlusion','Ambient occlusion','Darken creases and contact points between objects.'],
    ['indirect','Indirect light','Reflect nearby ground colors onto the aircraft.'],
    ['reflections','Surface reflections','Reflect the sky and surroundings on glossy surfaces.'],
    ['waterReflections','Water reflections','Mirror nearby scenery in lakes, rivers and the ocean.'],
    ['canopyReflections','Canopy reflections','Reflect live cockpit instruments in the canopy.'],
    ['shafts','Light shafts','Show beams of sunlight through gaps in clouds.'],
    ['bloom','Bloom','Add a soft glow around bright lights.']
  ]],
  ['World interaction','alpenglow',[
    ['tracks','Tire tracks','Leave rubber on the runway and carrier during hard stops.'],
    ['ruts','Ground deformation','Leave wheel ruts when crossing soft ground.'],
    ['dirt','Dirt and dust','Kick up grass, dust, sand and snow on low passes.'],
    ['spray','Water spray','Throw spray from wet tires and leave foam on low passes.'],
    ['particles','Fine particles','Add individual droplets and fragments to dust and spray.']
  ]],
  ['Cinematography','film',[
    ['motionBlur','Motion blur','Blur passing scenery at speed while keeping instruments sharp.'],
    ['focus','Dynamic focus','Shift focus with the camera and soften distant detail.'],
    ['color','Color grading','Balance sunlit highlights, shadow color and contrast.']
  ]]
];
export const motionNames=['Off','Subtle','Cinematic'];
export function overridesLabel(settings){
  const n=effectCount(settings);
  return n?n+' override'+(n===1?'':'s'):'All auto';
}
const byId=id=>document.getElementById(id);
export function advancedGraphics({modal,back,settings,engine,save,select,inFlight}){
  let tab=0,testing=false,status='';
  const compact=()=>profiles[settings.fidelity];
  modal('Advanced graphics',
    '<div id="fxMenu"><div class="fxHeader"><span id="fxProfile"></span><span id="fxStatus" role="status"></span></div>'+
    '<div class="fxLayout"><nav aria-label="Effect groups">'+groups.map(([title,glyph],i)=>
      '<button data-fx-tab="'+i+'" aria-controls="fxList">'+icon(glyph)+'<span>'+title+'</span><small></small></button>'
    ).join('')+'</nav><div id="fxList" tabindex="-1"></div></div>'+
    '<div class="fxFooter"><button data-go="back">'+icon('back')+'Graphics</button>'+
    '<button id="fxReset">'+icon('restart')+'Reset effects to Auto</button>'+
    (inFlight?'':'<button id="fxTest">'+icon('play')+'Run benchmark</button>')+'</div></div>',back);
  document.getElementById('shade').className='settingsMode advancedMode';
  const root=byId('fxMenu'),list=byId('fxList');
  const tabs=Array.from(root.querySelectorAll('[data-fx-tab]'));
  const test=byId('fxTest'),reset=byId('fxReset');
  function details(){
    const label=(settings.autoQuality?'Auto · ':'')+compact();
    byId('fxProfile').textContent=label+'  /  '+(effectCount(settings)?overridesLabel(settings):'Profile defaults');
    byId('fxStatus').textContent=status||(settings.autoQuality?'Auto follows the benchmark. Manual choices stay fixed.':inFlight?'Auto effects follow your chosen graphics profile.':'Choose Auto in Graphics profile to run the benchmark.');
    tabs.forEach((btn,i)=>{
      btn.setAttribute('aria-pressed',tab===i);
      const keys=groups[i][2],manual=keys.filter(([k])=>effectChoice(settings,k)!==-1).length;
      btn.lastElementChild.textContent=manual?manual+' custom':'Auto';
    });
    reset.disabled=testing||!effectCount(settings);
    if(test){
      test.disabled=testing||!settings.autoQuality;
      test.title=settings.autoQuality?'Measure these settings on this display':'Choose Auto in Graphics profile to run the benchmark';
    }
  }
  function rows(){
    list.setAttribute('aria-label',groups[tab][0]);
    list.innerHTML=groups[tab][2].map(([key,name,hint])=>{
      const values=key==='motionBlur'?motionNames:['Off','On'];
      return '<div class="fxRow" data-effect="'+key+'"><div><strong id="effect-'+key+'">'+name+'</strong>'+
        '<small id="help-'+key+'">'+hint+'</small></div>'+
        '<div role="radiogroup" aria-labelledby="effect-'+key+'" aria-describedby="help-'+key+'">'+
        ['Auto',...values].map((label,i)=>'<button role="radio" data-mode="'+(i-1)+'">'+label+'</button>').join('')+'</div></div>';
    }).join('');
    list.scrollTop=0;
    refresh();
  }
  function refresh(){
    details();
    const defaults=graphicsEffects({...settings,effects:null});
    for(const line of list.children){
      const key=line.dataset.effect,selected=effectChoice(settings,key);
      const normal=key==='motionBlur'?motionNames[autoMotion(settings)]:defaults[key]?'On':'Off';
      const controls=line.lastElementChild;
      controls.firstElementChild.textContent='Auto · '+normal;
      for(const button of controls.children){
        const on=Number(button.dataset.mode)===selected;
        button.tabIndex=on?0:-1;
        button.setAttribute('aria-checked',on);
        button.disabled=testing;
      }
    }
  }
  function apply(){
    status='';engine.resize();save();refresh();
  }
  function pick(button){
    const key=button.closest('[data-effect]').dataset.effect;
    const choice=Number(button.dataset.mode);
    if(choice===effectChoice(settings,key))return;
    chooseEffect(settings,key,choice);
    select();apply();
  }
  // Each row gets one tab stop. The D-pad and pointer can still reach
  // every button directly. Group changes do not reset the other rows.
  root.addEventListener('keydown',e=>{
    const button=e.target.closest('[data-mode],[data-fx-tab]');
    if(!button||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
    e.preventDefault();
    const choices=Array.from(button.parentElement.children),count=choices.length;
    const dir=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
    const next=choices[e.key==='Home'?0:e.key==='End'?count-1:(choices.indexOf(button)+dir+count)%count];
    next.focus();next.click();
  });
  root.addEventListener('click',async e=>{
    const button=e.target.closest('button');
    if(!button||button.dataset.go)return;
    e.stopPropagation();
    if(button.dataset.fxTab!==undefined){
      tab=Number(button.dataset.fxTab);select();rows();return;
    }
    if(testing)return;
    if(button.dataset.mode!==undefined)return pick(button);
    if(button===reset){
      select();restoreEffects(settings);apply();tabs[tab].focus();return;
    }
    if(button!==test||!settings.autoQuality)return;
    select();testing=true;status='Testing this display…';refresh();
    const open=()=>root.isConnected&&!root.closest('[hidden]');
    try{
      const result=await engine.runBenchmark(open);
      if(!open())return;
      status=!result?'Benchmark interrupted. Previous profile restored.':!result.passed?
        'Using Ultra Low. This display missed the frame target.':
        compact()+' selected · '+result.ms.toFixed(1)+(result.method==='gpu'?' ms GPU time':' ms per frame')+' · '+result.floor+' FPS target';
      save();
    }catch(error){
      status='Benchmark unavailable. Try again from the main menu.';console.error(error);
    }finally{
      testing=false;
      if(open()){refresh();test.focus()}
    }
  });
  rows();tabs[tab].focus({preventScroll:true});
  return {refresh};
}
