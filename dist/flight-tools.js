import {icon} from './icons.js';

// The drawer never owns flight time or mouse steering. The held look
// button must keep its pointer captured until the gesture ends.
export function flightTools(settings,select){
  const $=id=>document.getElementById(id);
  const button=$('flightTools'),tray=$('flightActions'),bar=button.parentElement;
  const kit=$('flightKit');
  const pause=$('pause'),look=$('look'),camera=$('view'),flight=$('flight');
  let open=false,lookPointer=null;
  const limited=()=>flight.matches('.wreck,.recovering,.following');
  function close(focus=false){
    if(!open)return false;
    open=false;lookPointer=null;
    button.setAttribute('aria-expanded','false');
    button.title='Flight menu';
    tray.inert=true;
    if(focus)button.focus({preventScroll:true});
    return true;
  }
  function start(online){
    close();
    const label=online?'Match menu':'Pause';
    pause.setAttribute('aria-label',label);
    pause.title=label+' (Esc)';
    pause.innerHTML=icon(online?'matchMenu':'pause')+'<span>'+label+'</span><kbd>Esc</kbd>';
  }
  button.insertAdjacentHTML('beforeend',icon('close'));
  button.onclick=()=>{
    if(limited()){pause.click();return}
    select();
    if(close())return;
    const key=settings.bindings?.C||'C';
    camera.querySelector('kbd').textContent=key;
    camera.title='Change view ('+key+')';
    open=true;tray.inert=false;
    button.title='Close flight menu';
    button.setAttribute('aria-expanded','true');
  };
  tray.addEventListener('click',e=>{
    if(e.target.closest('button'))close(e.detail===0);
  },true);
  kit.addEventListener('click',e=>{
    if(open&&e.target.closest('button'))close(e.detail===0);
  });
  // A release outside the button can arrive on the canvas when a device
  // hands the gesture off before establishing pointer capture.
  look.addEventListener('pointerdown',e=>{lookPointer=e.pointerId});
  const finishLook=e=>{if(e.pointerId===lookPointer)close()};
  look.addEventListener('lostpointercapture',finishLook);
  document.addEventListener('pointerup',finishLook,true);
  document.addEventListener('pointercancel',finishLook,true);
  // Dismiss without swallowing a tap on another aircraft control.
  const outside=e=>{if(open&&!bar.contains(e.target)&&!kit.contains(e.target))close()};
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside);
  document.addEventListener('keydown',e=>{
    if(!open||e.repeat||e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.code==='Space'&&(bar.contains(e.target)||kit.contains(e.target)))return;
    if(e.key?.toUpperCase()===(settings.bindings?.C||'C')||['KeyL','KeyM','KeyT','Space'].includes(e.code))close();
  });
  const observer=new MutationObserver(()=>{
    if(open&&(bar.hidden||flight.hidden||limited()))close();
  });
  observer.observe(flight,{attributes:true,attributeFilter:['hidden','class']});
  observer.observe(bar,{attributes:true,attributeFilter:['hidden']});
  return {close,start};
}
