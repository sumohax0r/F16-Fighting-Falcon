// Timed by the same clock as the camera. No animation can outlive the flight.
export const prefersReducedMotion=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

export function missionCard(name,onSkip){
  const card=document.createElement('div');
  card.id='missionCard';
  card.setAttribute('role','dialog');
  card.setAttribute('aria-modal','true');
  card.setAttribute('aria-label',name+' highlights');
  card.innerHTML=`
    <div class="missionBlack"></div>
    <div class="missionStamp" role="status">
      <svg aria-hidden="true" viewBox="0 0 164 38">
        <path d="M82 0 88 18 82 15 76 18ZM0 6l55 5 27 11 27-11 55-5-16 8-38 3-28 11-28-11-38-3ZM25 19l29 3 28 11 28-11 29-3-14 6-14 1-29 12-29-12-14-1Z"/>
      </svg>
      <strong>Mission Complete</strong>
      <span></span>
    </div>
    <button id="missionSkip" type="button" aria-label="Skip to mission report" aria-keyshortcuts="Enter Escape Space">
      Skip <kbd>Enter</kbd><svg aria-hidden="true" viewBox="0 0 18 16"><path d="M1 2l10 6-10 6zm12 0h2v12h-2z"/></svg>
    </button>`;
  const fade=card.querySelector('.missionBlack'),title=card.querySelector('.missionStamp');
  const button=card.querySelector('button'),reduced=prefersReducedMotion();
  title.querySelector('span').textContent=name;
  let disposed=false,skipped=false;
  function skip(){
    if(disposed||skipped)return;
    skipped=true;
    onSkip();
  }
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
    e.stopImmediatePropagation();
    if(e.code==='Tab'){
      e.preventDefault();
      button.focus({preventScroll:true});
    }else if(['Escape','Enter','NumpadEnter','Space'].includes(e.code)){
      // A held action key must not dismiss the reward for its own shot.
      e.preventDefault();
      if(!e.repeat)skip();
    }
  }
  button.onclick=skip;
  document.body.classList.add('inMissionCut');
  document.body.append(card);
  button.focus({preventScroll:true});
  window.addEventListener('keydown',key,{capture:true});
  return {
    draw(t){
      if(disposed||skipped)return true;
      if(t<0)return false;
      const darkness=reduced?1:smooth(t/.48);
      const appear=reduced?1:smooth((t-.50)/.43);
      const ink=reduced?1:appear*(1-smooth((t-2.27)/.31));
      fade.style.opacity=darkness;
      title.style.opacity=ink;
      if(!reduced)button.style.opacity=1-smooth((t-2.27)/.31);
      if(!reduced)title.style.transform='scale('+(1+.074*(1-appear)+.016*(1-smooth(t/2.6)))+')';
      return t>=(reduced?1.3:2.6);
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      window.removeEventListener('keydown',key,{capture:true});
      button.onclick=null;
      card.remove();
      document.body.classList.remove('inMissionCut');
    }
  };
}
