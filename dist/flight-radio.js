// The mission owns m.until (several flights use it to gate events).
// The receiver may keep the caption up longer after a slow decode or pause.
export function flightRadio(sound){
  let held;
  function update(f,m){
    if(m.online||m.rescue||f.crashed||f.failure||!m.transmission)return;
    if(m.id<20&&m.id!==18&&!(m.id===0&&m.sandbox))return;
    const name=m.transmission,until=m.until;
    const fresh=m.radioLine!==name||m.radioUntil!==until;
    if(fresh){
      m.radioLine=name;m.radioUntil=until;m.captionUntil=until;
    }
    const inbound=m.id===20&&m.storyFlight?.inbound;
    const shot=inbound?.time===f.time?inbound:null;
    const current=()=>!f.crashed&&!f.failure&&!m.rescue&&m.transmission===name&&
      (!shot||!shot.hidden)&&m.until===until&&f.time<=m.captionUntil;
    if(!current())return;
    if(m.done){
      // Don't schedule a new take just before stopping the flight mixer.
      if(fresh){m.closingCall=name;m.closingOffset=0}
    }else if(fresh){
      sound.speak(name,0,{current,started:seconds=>{
        m.captionUntil=Math.max(until,f.time+seconds+.15);
      }});
    }
  }
  function finish(m){
    // An impact camera can linger for several seconds. Sample the actual
    // playback cursor at the cut, after any words heard during the replay.
    const cue=sound.speechPosition();
    if(!m.closingCall&&m.id>=20&&cue?.name===m.transmission&&cue.caption?.current()){
      m.closingCall=cue.name;m.closingOffset=cue.skip;
    }
  }
  function pause(){
    held??=sound.speechPosition();
    sound.play('silence');
  }
  function resume(){
    const cue=held;
    held=null;
    if(cue)sound.resumeSpeech(cue);
  }
  return {update,finish,pause,resume,reset(){held=null}};
}
