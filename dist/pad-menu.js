export function standardPad(){
  try{return Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard')}catch{}
}

// Read edges even in flight so a gear press never backs out of a new dialog.
export function menuPresses(){
  let held=0;
  const buttons=[1,0,12,13,14,15];
  return pad=>{
    const next=buttons.reduce((mask,i)=>pad?.buttons[i]?.pressed?mask|(1<<i):mask,0);
    const pressed=next&~held;
    held=next;
    return buttons.find(i=>pressed&(1<<i));
  };
}

export function moveMenu(root,button,back){
  if(button===1)return back();
  const items=[...root.querySelectorAll('button,input,select,summary')].filter(el=>
    !el.disabled&&!el.closest('[inert]')&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
  if(!items.length)return;
  const active=document.activeElement,index=items.indexOf(active);
  const direction=button===12||button===14?-1:1;
  const first=items.find(el=>el.id==='fly')||items[0];
  let target=index<0?first:active;
  if(index>=0&&button!==0){
    if(button>=14&&(active.tagName==='SELECT'||active.type==='range')){
      if(active.type==='range')active.stepUp(direction);
      else{
        let i=active.selectedIndex+direction;
        while(active.options[i]?.disabled)i+=direction;
        if(!active.options[i])return;
        active.selectedIndex=i;
      }
      for(const type of ['input','change'])active.dispatchEvent(new Event(type,{bubbles:true}));
      return;
    }
    target=items[(index+direction+items.length)%items.length];
  }
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'nearest',inline:'nearest'});
  target.dataset.padFocus='';
  if(button===0&&index>=0&&target.tagName!=='SELECT'&&target.type!=='range')target.click();
}

export function installPadMenu(surface,back){
  let running=false;
  const press=menuPresses();
  function poll(){
    const pad=standardPad(),button=press(pad);
    if(!pad){running=false;return}
    requestAnimationFrame(poll);
    if(button===undefined||!document.hasFocus())return;
    const root=surface();
    if(root)moveMenu(root,button,back);
  }
  function start(){
    if(!running){running=true;requestAnimationFrame(poll)}
  }
  document.addEventListener('focusout',e=>{if(e.target.dataset)delete e.target.dataset.padFocus});
  window.addEventListener('gamepadconnected',start);
  if(standardPad())start();
}
