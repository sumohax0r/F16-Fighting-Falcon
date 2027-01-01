// Aircraft acoustics. Distinct, asynchronous loops keep the texture alive even in level flight.
// Decoding is deferred until the user enables audio. An unavailable asset doesn't stop flight.
const clip = value => Math.min(1, Math.max(0, value));
import {flightResource} from './assets.js';
import {relayCalls} from './relay-voices.js';
import {dialogue} from './dialogue.js';
import {storyScript,evidenceLine} from './story-script.js';
import {ignitionSeconds,burnoutSeconds} from './rescue-limits.js';
import {NOVA_SOUND} from './nova.js';
import {debrisBuffer} from './blast-debris.js';
const recording = key => flightResource('sfx/' + key + '.mp3')
  .then(response => response.ok ? response.arrayBuffer() : null).catch(() => null);
// Start and duration in the controller recording, in seconds.
const transmissions = {
  free:      [  .97, 3.27],
  departure: [ 5.21, 3.33],
  cruise:    [ 9.51, 2.47],
  chase:     [12.92, 3.01],
  final:     [16.95, 2.83],
  mach:      [20.08, 1.65],
  done:      [24.31,  .99],
  landed:    [25.60,  .75],
  terrain:   [27.43,  .90],
  contact:   [28.63, 3.15],
  gearDown:  [32.08, 1.20],
  airborne:  [33.58, 1.67],
};

// Mission recordings load at the briefing. Share the tower radio bus
// so terrain warnings can interrupt the ground crews and muting stops both.
const towerReturn = {
  satoFinal: [0,2.93],
  satoChair: [3.15,3.0],
  satoHome:  [6.37,.93],
};
const radioPacks = {
  4:{file:'sato',cues:towerReturn},
  18:{file:'relay',cues:relayCalls},
};
const missionVoice=new Map([...Object.values(radioPacks),...dialogue].flatMap(pack=>
  Object.keys(pack.cues).map(name=>[name,pack])));

// Remove encoder padding and splice in the time domain with an equal-power overlap.
function seamless(ctx, audio) {
  const rate = audio.sampleRate, head = Math.round(.12 * rate), seam = Math.round(.72 * rate);
  const body = audio.length - 2 * head - seam;
  const out = ctx.createBuffer(audio.numberOfChannels, body, rate);
  for (let c = 0; c < audio.numberOfChannels; ++c) {
    const input = audio.getChannelData(c), output = out.getChannelData(c);
    output.set(input.subarray(head + seam, head + seam + body));
    for (let i = 0; i < seam; ++i) {
      const a = i / seam * Math.PI * .5;
      output[body - seam + i] = Math.cos(a) * input[head + body + i] + Math.sin(a) * input[head + i];
    }
  }
  return out;
}

function airNoise(ctx) {
  const buffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.923), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; ++i) data[i] = 2 * Math.random() - 1;
  }
  return buffer;
}

// Some missions simulate their own missiles. Read the live projectile,
// never the launcher's survival or the current HUD caption.
export function missileTarget(m,f){
  const s=m.storyFlight;
  if(m.incoming||s?.inbound?.player&&!s.inbound.hidden||s?.flights?.some(r=>r.victim===f&&!r.missile.hidden))return 'pilot';
  if(s?.actors.some(a=>a.kind==='missile'&&a.hostile&&!a.hidden))return 'escort';
}

// One headset receiver. It loses the gaps as the radar
// settles on us. Only a confirmed launch gets a continuous fast warble.
export function receiverCue(ctx,stage) {
  const rate=24000,tau=2*Math.PI;
  const seconds=[0,1.52,1.0,1.0,1.35][stage];
  const buffer=ctx.createBuffer(1,Math.round(rate*seconds),rate);
  const data=buffer.getChannelData(0);
  const smooth=x=>{x=clip(x);return x*x*(3-2*x)};
  let seed=11545,lo=0,hi=0;
  for(let i=0;i<data.length;i++){
    const t=i/rate;
    // Narrow receiver hiss. Keep it phase-quiet across the loop seam.
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    hi+=.5*(noise-hi);lo+=.13*(noise-lo);
    const air=(hi-lo)*smooth(t/.004)*smooth((seconds-t)/.004);
    let wave;
    if(stage===1){
      // Blunt little bursts of a sliced carrier, no pitched melody.
      const x=t<.785?t:t-.785;
      const env=smooth(x/.009)*smooth((.164-x)/.045);
      const scan=Math.sin(tau*591*x+.28*Math.sin(tau*83*x));
      const grain=.78+.22*Math.cos(tau*133*x);
      wave=env*(grain*(scan+.31*Math.sin(tau*1182*x)+.18*Math.sin(tau*1773*x))+.19*air);
    }else if(stage===2){
      // Stable, centered warning with slight beating. Integer cycles wrap
      // continuously, while the source gain handles onset and release.
      const phase=tau*812*t+.11*Math.sin(tau*63*t);
      wave=.73*Math.sin(phase)+.21*Math.sin(2*phase)+.13*Math.sin(3*phase)+.115*Math.sin(tau*821*t)+.087*air;
    }else if(stage===4){
      // Paired descending distress chirps with room for a crew call.
      const x=t<.225?t:t-.225;
      const env=smooth(x/.009)*smooth((.16-x)/.045);
      const phase=tau*((t<.225?1390:1030)*x-390*x*x);
      wave=env*(Math.sin(phase)+.23*Math.sin(2*phase)+.08*air);
    }else{
      // A rapid change in pulse rate bends the carrier, then cuts away
      // sharply on each cycle. Leave a little signal in the trough.
      const sweep=tau*5*t;
      const phase=tau*1040*t-18*Math.sin(sweep)+.24*Math.sin(tau*89*t);
      const vent=.15+.85*smooth(.58-.97*Math.cos(sweep+.72));
      wave=vent*(.87*Math.sin(phase)+.48*Math.sin(phase*.5)+.29*Math.sin(2*phase)+.14*Math.sin(3*phase)+.16*air);
    }
    data[i]=Math.tanh(1.24*wave);
  }
  return {buffer,level:[0,.144,.108,.16,.15][stage]};
}

// Tire tread grabbing, slipping and then rolling freely. The two mains
// replay this short, tapered sample at slightly different speeds.
function tireChirp(ctx) {
  const rate=24000, buffer=ctx.createBuffer(1,8640,rate);
  const data=buffer.getChannelData(0);
  let phase=0, bend=0, seed=1741;
  for(let i=0;i<data.length;i++){
    const t=i/rate;
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    const grit=seed/2147483648;
    bend+=.025*(grit-bend);
    const slip=clip(t/.038)*clip((.31-t)/.24);
    const hz=610+510*slip+330*bend+25*Math.sin(202*t);
    phase+=2*Math.PI*hz/rate;
    const bite=clip(.72+.13*Math.cos(153*t)+.09*Math.sin(319*t)+.53*bend);
    const env=clip(t/.014)*clip((data.length-1-i)/6900);
    data[i]=env*(bite*(.62*Math.sin(phase)+.22*Math.sin(2*phase)+.13*Math.sin(3*phase))+.19*grit);
  }
  return buffer;
}

// Short, scattered pressure step for a weapon detonation.
function blastFront(ctx) {
  const rate = 48000, buffer = ctx.createBuffer(1, 2880, rate);
  const data = buffer.getChannelData(0);
  for (const [start, strength] of [[0, 1], [206, -.52], [487, .32], [912, .17]]) {
    let last = 0;
    for (let i = start; i < data.length; i++) {
      const t = (i-start)/rate, noise = Math.random()*2-1;
      const edge = (1-3800*t)*Math.exp(-1970*t);
      const crack = (noise+.5*last)*Math.exp(-146*t);
      const env = Math.min(1,t*14200,(data.length-1-i)/120);
      data[i] += strength*env*(.86*edge+.66*crack);
      last = noise;
    }
  }
  let peak = .001;
  for (const value of data) peak = Math.max(peak, Math.abs(value));
  for (let i=0;i<data.length;i++) data[i] *= .96/peak;
  return buffer;
}

// A fastener lets go, the skin tears along a seam, then the loose edge
// chatters twice. Render a short mono clip so the whole tear pans together.
function panelTear(ctx) {
  const rate = 24000, out = ctx.createBuffer(1, .22*rate, rate), data = out.getChannelData(0);
  const random = Math.random, scale = .86 + .27*random();
  function tap(time, power, pitch, decay) {
    const start = Math.round(time*rate), step = 2*Math.PI*scale*pitch/rate;
    const fall = Math.exp(-1/(decay*rate));
    let env = power, grain = 0;
    for (let i=start; i<data.length && env>.00001; ++i, env*=fall) {
      const j = i-start, phase = j*step;
      grain += .46*(2*random()-1-grain);
      // Short, inharmonic resonances of the sheet under changing tension.
      const metal = .29*Math.sin(493*phase) + .36*Math.sin(1137*phase) + .23*Math.sin(2173*phase);
      data[i] += Math.min(1,j/23,(data.length-i-1)/180)*env*(metal + .76*grain);
    }
  }
  tap(0,.44,1.15,.008);
  let at = .009;
  for (let i=0; i<6; ++i) {
    at += .004 + .006*random();
    tap(at,.16+.116*random(),1.21-.075*i+.09*random(),.005);
  }
  tap(at+.019,.22,.66,.012);
  tap(at+.051+.024*random(),.11,.84,.009);
  return out;
}

// Short diffuse taps excite two damped canopy resonances. Bake individual
// arrivals into a pair of asynchronous stereo loops so downpours cost no
// more Web Audio nodes than drizzle. Wrap the ringing tails across the seam.
function canopyRain(ctx, fine) {
  const rate = 24000, n = Math.round(rate * (fine ? 3.71 : 5.47));
  const out = ctx.createBuffer(2, n, rate), left = out.getChannelData(0), right = out.getChannelData(1);
  let seed = fine ? 2171 : 8211;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < (fine ? 819 : 155); ++i) {
    const start = Math.floor(rand()*n), angle = .09 + 1.39*rand();
    const amp = (.27 + .73*rand()**2) * (fine ? .39 : .51);
    const l = amp*Math.cos(angle), r = amp*Math.sin(angle);
    const hz = (fine ? 3400 : 2310) + (fine ? 3200 : 2530)*rand();
    const step = 2*Math.PI*hz/rate, body = (.4 + .25*rand())*step;
    const decay = Math.exp(-1/(rate*(fine ? .00228 : .00346)*(.6 + rand())));
    let env = 1, attack = 0, water = 0;
    for (let j = 0; env > .001; j++, env *= decay) {
      const a = (start+j)%n;
      attack = Math.min(1, attack+3100/rate);
      water = .29*water + (rand()-.5);
      const strike = env*(.28*Math.sin(step*j) + .22*Math.sin(body*j));
      const value = attack*env*(strike + water*1.18);
      left[a] += l*value;
      right[a] += r*value;
    }
  }
  return out;
}

export function createSound() {
  const turbine = recording('turbine'), exhaust = recording('exhaust'), ignition = recording('ignition');
  const reheat = recording('reheat'), shockwave = recording('boom');
  const tower = recording('northcoast');
  const recordings=new Map(),voiceLoads=new Map();
  let controller, onAir, duck, waiting, enabled = true, radioLevel = 1;
  let pressure, boom, lastBoom = -10, lastBlast = -10;
  let motor, rail = -1, lastLock = -1;
  let helmet, drops, shower, oxygen, effort = 0, boost = 0;
  let nextBreath = 0, nextFlex = 0, lastLoad = 0;
  let lastWarning = -10, lastGlass = -10;
  let lastPanel = -1, panelNumber = 0, brakeNumber = 0;
  let cold = false, started = -10, nextPuff = 0, relit = -10;
  let lastTouch = -10, buckle = -10, chirp, skidBand, scrapeBand;
  let wreck,fragments,rubble;
  let scoreName, scoreLevel=0, playing=null, pending=null;
  const cues={lobby:'First-Light',flight:'Slipstream'};
  // The stereo masters are already crossfaded on a bar boundary. Use
  // the audio clock for gapless playback. Only the active scene retains
  // a decoded buffer and music never holds up flight asset loading.
  function music(name,value){
    scoreName=name;
    scoreLevel=Number.isFinite(value)?clip(value):0;
    if(!duck)return;
    const wanted=scoreLevel>0&&cues[name]?name:null;
    const now=ctx.currentTime;
    if(playing&&playing.name!==wanted){
      const lag=wanted?.125:.025;
      playing.bus.gain.setTargetAtTime(0,now,lag);
      playing.node.stop(now+lag*8);
      playing=null;
    }
    if(pending&&pending.name!==wanted){
      pending.request.abort();
      pending=null;
    }
    if(!wanted)return;
    if(playing){
      playing.bus.gain.setTargetAtTime(scoreLevel,now,.032);
      return;
    }
    if(pending)return;
    const load=pending={name,request:new AbortController()};
    const url=new URL('./music/'+cues[name]+'.mp3',import.meta.url);
    fetch(url,{signal:load.request.signal}).then(response=>{
      if(!response.ok)throw Error('Music unavailable');
      return response.arrayBuffer();
    }).then(bytes=>pending===load?ctx.decodeAudioData(bytes):null).then(buffer=>{
      if(!buffer||pending!==load)return;
      const bus=gain(0,duck);
      const node=source(buffer,1,bus,true);
      node.onended=()=>{node.disconnect();bus.disconnect()};
      bus.gain.setTargetAtTime(scoreLevel,ctx.currentTime,.16);
      playing={name,node,bus};
    }).catch(error=>{
      if(error.name!=='AbortError')console.warn('Music unavailable',error);
    }).finally(()=>{if(pending===load)pending=null});
  }
  let ctx, master, effects, flight, receiverBed, engines, cabin, noise, light, rotor, hiss, buffet, combustion, rattle, rumbleLow, rumbleHigh;
  let runway, airPan, level = .30, lit = false, paused = true, primed = false, cockpit = false;
  let lastTick = -1, lastLight = -10, lastWarn = -1, lastBreak = -1, rpm = 0;
  const jets = [], blades = [], burners = [];
  const gain = (value, bus) => {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(bus);
    return node;
  };
  function filter(type, hz, q, bus) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    node.connect(bus);
    return node;
  }
  function pan(value, bus) {
    if (!ctx.createStereoPanner) return bus;
    const node = ctx.createStereoPanner();
    node.pan.value = value;
    node.connect(bus);
    return node;
  }
  function source(buffer, rate, bus, looping = false, offset = 0, when = ctx.currentTime) {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = looping;
    node.playbackRate.value = rate;
    node.connect(bus);
    node.start(when, offset);
    return node;
  }
  function track(buffer, offset, spread, type, freq, q = -1, bus = engines) {
    const fader = gain(0, spread ? pan(spread, bus) : bus);
    const color = filter(type, freq, q, fader);
    const head = source(buffer, 1, color, true, offset);
    return { fader: fader.gain, hz: color.frequency, rate: head.playbackRate };
  }
  async function decode(request, success) {
    try {
      const bytes = await request;
      if (bytes) success(await ctx.decodeAudioData(bytes));
    } catch (error) {
      console.warn('Unable to decode flight audio.', error);
    }
  }
  function start() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (ctx) {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return;
    }
    try { ctx = new Audio({ latencyHint: 'interactive' }); }
    catch { return; }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    master = gain(level, ctx.destination);
    // WaveShaper clamps input outside [-1,1]. The shock and metal transients
    // can coincide with a full burner. Reserve 12 dB at the input, restoring
    // unity gain below the knee so ordinary flight audio stays unchanged.
    // A -2.7 dBFS sample ceiling leaves room for reconstruction peaks
    // between samples, especially when a crack coincides with radio speech.
    const limit = ctx.createWaveShaper();
    const curve = new Float32Array(16385);
    const knee = .48, span = .255;
    for (let i = 0; i < curve.length; ++i) {
      const x = 8 * i / (curve.length - 1) - 4, a = Math.abs(x);
      curve[i] = a < knee ? x : Math.sign(x) * (knee + span * Math.tanh((a - knee) / span));
    }
    limit.curve = curve;
    limit.connect(master);
    effects = filter('highpass', 26, -1, gain(.25, limit));
    duck = gain(1, effects);
    music(scoreName,scoreLevel);
    pressure = gain(1, duck);
    cabin = filter('lowpass', 16500, -2, pressure);
    airPan = pan(0, cabin);
    // Wind and airframe vibration continue after thrust is lost.
    receiverBed = gain(1, airPan);
    flight = gain(0, receiverBed);
    engines = gain(1, flight);
    noise = airNoise(ctx);
    // The pilot hears the mask and canopy directly, inside the cabin filter.
    // Keep both under the same radio and pressure ducking as the engine.
    helmet = gain(0, pressure);
    oxygen = gain(1, helmet);
    oxygen.channelCount = 1;
    oxygen.channelCountMode = 'explicit';
    drops = track(canopyRain(ctx, false), .38, 0, 'lowpass', 5800, -2, helmet);
    shower = track(canopyRain(ctx, true), 1.44, 0, 'lowpass', 7600, -1, helmet);
    hiss = track(noise, .1, 0, 'bandpass', 550, .45, flight);
    buffet = track(noise, 2.4, 0, 'bandpass', 76, 1.35, flight);
    rattle = track(noise, 3.06, -.22, 'bandpass', 385, 5.7, flight);
    combustion = track(noise, 1.2, 0, 'lowpass', 150);
    rumbleLow = track(noise, .79, -.38, 'bandpass', 65, .89);
    rumbleHigh = track(noise, 2.83, .39, 'bandpass', 248, .61);
    runway = track(noise, 1.77, 0, 'bandpass', 105, 1.5, flight);
    // A pair of quiet, slowly beating blade tones under the recorded turbine.
    for (const spread of [-.45, .45]) {
      const output = gain(0, pan(spread, engines));
      const fan = ctx.createOscillator();
      fan.connect(output);
      fan.start();
      blades.push({ hz: fan.frequency, fader: output.gain });
    }
    decode(turbine, audio => { rotor = track(seamless(ctx, audio), .5, 0, 'lowpass', 9600); });
    decode(exhaust, audio => {
      const loop = seamless(ctx, audio);
      jets.push(track(loop, 0, -.54, 'lowpass', 4400),
                track(loop, 6.7, .54, 'lowpass', 4400));
    });
    decode(ignition, audio => { light = audio; });
    decode(shockwave, audio => { boom = audio; });
    decode(reheat, audio => {
      // Independent rates keep the pressure pulses and the sharper flame
      // crackle from lining up at the same point on every revolution.
      const hot = seamless(ctx, audio);
      motor = hot;
      burners.push(track(hot, .41, -.45, 'lowpass', 6800),
                   track(hot, 2.83, .44, 'lowpass', 12500));
    });
    decode(tower, audio => {
      controller = audio;
      if (waiting && Object.hasOwn(transmissions,waiting.name)) resumeRadio(4);
    });
  }
  function resumeRadio(age) {
    const cue = waiting;
    waiting = null;
    // A caption has a more precise lifetime than a fire-and-forget chime.
    if (cue && (cue.caption || ctx.currentTime - cue.time < age)) transmit(cue.name,cue.skip,cue.caption);
  }
  function prepareRadio(id) {
    const pack=radioPacks[id];
    if(pack)return loadVoices(pack);
    const chapter=storyScript[id-26];
    if(chapter){
      const lines=[chapter.order,...chapter.calls,...chapter.scene];
      if(id===35)lines.push(evidenceLine);
      const cast=new Set(lines.map(line=>missionVoice.get(line.join(' · '))).filter(Boolean));
      return Promise.all([...cast].map(loadVoices));
    }
    const unit=dialogue.find(p=>p.flights?.includes(id));
    if(unit)return loadVoices(unit);
  }
  function loadVoices(pack) {
    if (!ctx || !enabled || !level || recordings.has(pack)) return;
    if (!voiceLoads.has(pack)) {
      const url=new URL('./radio/'+pack.file+'.mp3',import.meta.url);
      const load=async()=>{
        // Retry transient failures once. A muted channel or retired scene
        // must never restart itself when the network recovers.
        for(let attempt=0;attempt<2;attempt++){
          try{
            const r=await fetch(url,{cache:attempt?'reload':'default'});
            if(!r.ok){if(r.status>=400&&r.status<500)break;continue}
            const audio=await ctx.decodeAudioData(await r.arrayBuffer());
            recordings.set(pack,audio);
            break;
          }catch{if(!enabled||!level)break}
        }
      };
      voiceLoads.set(pack,load().finally(()=>{
        voiceLoads.delete(pack);
        if(!waiting||missionVoice.get(waiting.name)!==pack)return;
        if(recordings.has(pack))resumeRadio(2);
        else {
          const cue=waiting;waiting=null;
          cue.caption?.failed?.();
        }
      }));
    }
    return voiceLoads.get(pack);
  }
  function volume(value) {
    level = clip(value);
    if (!level) silence();
    if (master) master.gain.setTargetAtTime(level, ctx.currentTime, .016);
  }

  // Start each cue on its first attack. Fade and retire the old source on
  // the audio clock, including during a pause, when frames stop arriving.
  const receiverCues=[];
  let receiver,preview,warningMode=0;
  // Audition a single receiver cycle without touching the active lock or
  // the engine mix, even when Settings is opened during an online match.
  function audition(stage){
    if(!ctx)return;
    const t=ctx.currentTime;
    if(preview){
      preview.output.gain.cancelScheduledValues(t);
      preview.output.gain.setTargetAtTime(0,t,.007);
      preview.node.stop(t+.045);
      preview=null;
    }
    if(!level||![1,2,3,4].includes(stage))return;
    const {buffer,level:strength}=receiverCues[stage]??=receiverCue(ctx,stage);
    const output=gain(0,effects),node=source(buffer,1,output);
    output.gain.setTargetAtTime(strength,t,.006);
    output.gain.setTargetAtTime(0,t+buffer.length/buffer.sampleRate-.04,.008);
    preview={node,output};
    node.onended=()=>{if(preview?.node===node)preview=null;node.disconnect();output.disconnect()};
  }
  function warn(threat=0,inbound=false,escort=false){
    // A live missile takes priority even if the shooter's lock meter resets.
    const locked=threat>=(warningMode===2?.95:1);
    const mode=inbound?3:locked?2:escort?4:threat>=(warningMode?.18:.32)?1:0;
    if(mode===warningMode)return;
    const t=ctx.currentTime;
    // Clear a little space under the headset. Radio and missile
    // effects bypass this dip, and the engine returns gradually.
    const levels=[1,.97,.86,.74,.92];
    receiverBed.gain.setTargetAtTime(levels[mode],t,levels[mode]<levels[warningMode]?.03:.16);
    if(receiver){
      receiver.output.gain.setTargetAtTime(0,t,.007);
      receiver.node.stop(t+.05);
      receiver=null;
    }
    if(mode){
      const {buffer,level}=receiverCues[mode]??=receiverCue(ctx,mode);
      const output=gain(0,effects);
      const node=source(buffer,1,output,true);
      output.gain.setTargetAtTime(level,ctx.currentTime,.006);
      node.onended=()=>{node.disconnect();output.disconnect()};
      receiver={node,output};
    }
    warningMode=mode;
  }

  // One-shot envelopes. All relative timings are on the audio clock.
  function pulse(bus, t, attack, hold, decay, amplitude) {
    const node = gain(0, bus);
    const peak = t + attack;
    node.gain.setValueAtTime(0, t);
    node.gain.linearRampToValueAtTime(amplitude, peak);
    node.gain.setValueAtTime(amplitude, peak + hold);
    node.gain.exponentialRampToValueAtTime(.00001, peak + hold + decay);
    return node;
  }
  function tone(t, hz, end, amp, sustain, tail, bus = effects, type = 'sine') {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + sustain + tail * .45);
    osc.connect(pulse(bus, t, .004, sustain, tail, amp));
    osc.start(t);
    osc.stop(t + sustain + tail + .01);
  }
  function spray(t, hz, end, amp, attack, sustain, tail, q = 1, bus = effects) {
    const band = filter('bandpass', hz, q, pulse(bus, t, attack, sustain, tail, amp));
    band.frequency.setValueAtTime(hz, t);
    band.frequency.exponentialRampToValueAtTime(end, t + attack + sustain + tail * .55);
    const src = source(noise, 1, band, true, Math.random() * 3, t);
    src.stop(t + attack + sustain + tail + .01);
  }
  function latch(t, mix) {
    spray(t, 2050, 810, .63 * mix, .001, .008, .064);
    tone(t, 620, 212, .074 * mix, .003, .084);
    spray(t + .032, 520, 275, .77 * mix, .001, .006, .12, .6);
  }
  function breathe(t) {
    // A quick draw through the regulator, a hold, then a low, softer release.
    const duration = 1.22 - .33*effort + .13*Math.random();
    const pitch = .89 + .18*Math.random(), level = .193 + .287*effort;
    nextBreath = t + 2.54*duration + .28*Math.random();
    function air(start, length, hz, end, q, volume, envelope) {
      const bus = gain(0, oxygen), band = filter('bandpass', hz*pitch, q, bus);
      bus.gain.setValueCurveAtTime(Float32Array.from(envelope, v=>v*volume*level), start, length);
      band.frequency.setValueAtTime(hz*pitch,start);
      band.frequency.exponentialRampToValueAtTime(end*pitch,start+length);
      const gas = source(noise, 1, band, true, Math.random()*3, start);
      gas.stop(start+length+.01);
    }
    spray(t, 2180, 980, .117*level, .003, .006, .13, 2.1, oxygen);
    air(t+.017, .62*duration, 1190, 1740, 2.1, .85, [0,.18,.61,.65,.82,1,.84,.93,.58,.2,0]);
    air(t+.025, .66*duration, 493, 795, 2.3, .86, [0,.23,.87,1,.76,.47,.23,0]);
    air(t+.96*duration, .98*duration, 875, 426, 1.39, 1.17, [0,.41,.91,1,.86,.73,.69,.48,.4,.22,.11,0]);
    air(t+.93*duration, .59*duration, 2120, 1440, 2.7, .22, [0,.74,1,.72,.31,.27,0]);
  }
  function flex(t, strain) {
    const side = pan((Math.random()<.5?-1:1)*(.29+.41*Math.random()),helmet);
    const pitch = .78 + .47*Math.random();
    spray(t, 365*pitch, 237*pitch, .82*strain, .016, .041, .56, 4.2, side);
    spray(t+.042, 920*pitch, 614*pitch, .32*strain, .008, .035, .41, 8.6, side);
    for(const at of [0,.035,.099+.04*Math.random()]) {
      const power=strain*(.95-3.95*at);
      spray(t+at, 1870*pitch, 1050, .29*power, .002, .004, .093, 1.4, side);
      tone(t+at, 1250*pitch, 1220*pitch, .013*power, .002, .16, side);
      tone(t+at, 1940*pitch, 1915*pitch, .008*power, .001, .18, side);
    }
  }
  function fire(t) {
    if (t - lastLight < 1.19) return;
    lastLight = t;
    // Open the burner valve on an audio-clock envelope. Suppress the
    // transient at the start of the recorded light-off, then swell into bass.
    const bus = filter('lowpass', 3900, -3, gain(cockpit ? .71 : .93, engines));
    if(light)source(light,.86+.035*Math.random(),pulse(bus,t,.176,.59,2.1,.43),false,.065,t);
    spray(t, 138, 48, 1.26, .113, .12, 1.69, .79, bus);
    spray(t+.045, 630, 162, .21, .149, .11, 1.27, .67, bus);
    spray(t+.126, 76, 39, 1.12, .149, .18, 1.5, 1.29, bus);
  }
  function starter(t) {
    // Starter clutch, air through the inlet, then combustion catching
    // underneath the continuous turbine loop as it comes up to speed.
    spray(t, 1970, 510, .32, .002, .006, .18, 1.6, flight);
    spray(t+.031, 310, 1830, .47, .26, .76, 1.38, 7.8, flight);
    spray(t+.078, 650, 3050, .21, .41, .87, 1.25, 4.2, flight);
    spray(t+.63, 89, 218, 1.02, .113, .19, 1.84, .82, flight);
  }
  function compressorPuff(t, strength) {
    // Uneven short catches while the core is still windmilling. Bypass
    // the fuel gate so the first one is audible with engine power at zero.
    const pulse = .73 + .47*Math.random();
    spray(t, 98*pulse, 52, strength*1.18, .013, .012, .214, .76, flight);
    spray(t+.004, 535*pulse, 232, strength*.39, .005, .011, .15, 1.14, flight);
    nextPuff = t+(.169-.081*strength)*pulse;
  }
  function sonicBoom(t) {
    if(!boom||t-lastBoom<1.4)return;
    lastBoom=t;
    // Dip only the engine, canopy and wind. Bring them back under the
    // recorded rumble while leaving the controller on its own bus.
    const window=pressure.gain;
    window.cancelScheduledValues(t);
    window.setTargetAtTime(.068,t,.006);
    window.setTargetAtTime(.34,t+.37,.16);
    window.setTargetAtTime(.74,t+.84,.36);
    window.setTargetAtTime(1,t+2.8,.83);
    // Thunder includes its own lead-in, transient and full decay. Route
    // the untrimmed stereo recording through the common high-pass and limiter.
    const air=filter('lowpass',cockpit?4900:12200,-3,effects);
    source(boom,1,gain(.88,air),false,0,t);
  }
  function flyby(t, strength=1) {
    if (!motor || !(strength > 0)) return;
    // The camera passes abeam at 330 ms. Sweep one copy of the warmed
    // reheat loop, leaving the pilot's continuous engine rates untouched.
    const stereo = pan(.84, flight), bus = gain(0, stereo);
    const air = filter('lowpass', 1450, -2, bus);
    const head = source(motor, 1.42, air, false, .41, t);
    const peak = .86*clip(strength);
    bus.gain.setValueAtTime(0, t);
    bus.gain.linearRampToValueAtTime(peak*.21, t+.19);
    bus.gain.linearRampToValueAtTime(peak, t+.33);
    bus.gain.setTargetAtTime(0, t+.354, .118);
    air.frequency.setValueAtTime(1450, t);
    air.frequency.exponentialRampToValueAtTime(12600, t+.33);
    air.frequency.exponentialRampToValueAtTime(610, t+1.06);
    if (stereo.pan) {
      stereo.pan.setValueAtTime(.84, t+.19);
      stereo.pan.linearRampToValueAtTime(0, t+.33);
      stereo.pan.linearRampToValueAtTime(-.88, t+.49);
    }
    head.playbackRate.setValueAtTime(1.42, t+.24);
    head.playbackRate.linearRampToValueAtTime(1, t+.33);
    head.playbackRate.linearRampToValueAtTime(.67, t+.442);
    head.playbackRate.setTargetAtTime(.52, t+.46, .24);
    head.stop(t+1.16);
  }
  function release(t) {
    // Alternate rails. The motor rush starts outboard, then recedes forward.
    const side = pan(rail * .64, effects);
    rail *= -1;
    if (side.pan) {
      side.pan.setValueAtTime(-rail * .64, t);
      side.pan.setTargetAtTime(0, t + .045, .18);
    }
    spray(t, 2850, 970, .46, .001, .014, .084, 1.4, side);
    spray(t + .018, 337, 90, 1.28, .002, .033, .31, .75, side);
    tone(t + .021, 142, 54, .123, .017, .49, side);
    const jet = filter('lowpass', cockpit ? 3200 : 10900, -2, side);
    jet.frequency.setTargetAtTime(750, t + .148, .32);
    if (motor) {
      const motorBus = gain(0, jet), fade = motorBus.gain;
      fade.setValueAtTime(0, t + .032);
      fade.linearRampToValueAtTime(.76, t + .112);
      fade.exponentialRampToValueAtTime(.15, t + .662);
      fade.exponentialRampToValueAtTime(.0001, t + 1.84);
      const head = source(motor, 1.8, motorBus, false, .3, t + .032);
      head.playbackRate.setTargetAtTime(.66, t + .13, .212);
      head.stop(t + 1.86);
    }
    spray(t + .035, 2770, 671, .49, .048, .117, 2.02, 1.2, jet);
    spray(t + .052, 205, 77, 1.31, .025, .091, 1.69, .84, jet);
  }
  function detonation(t) {
    // One distant, rounded impact followed by a scattering of fragments.
    const bus = filter('lowpass', cockpit ? 2030 : 4640, -1, effects);
    spray(t, 1130, 267, 1.18, .004, .029, .34, .72, bus);
    spray(t + .009, 230, 67, 3.5, .007, .082, 1.29, .69, bus);
    tone(t + .016, 89, 36, .208, .041, .69, bus);
    spray(t + .111, 125, 59, 1.93, .083, .096, 2.28, .7, pan(.23, bus));
    for (const delay of [.086, .14, .197, .293, .394]) {
      const pitch = 520 + Math.random() * 970;
      spray(t + delay, pitch, pitch * .48, .91 - delay, .003, .007, .35, 1.3,
            pan(Math.random() * 1.2 - .6, bus));
    }
  }
  function novaWave(t,air,underGlass){
    // One dry transient, then a descending pressure pulse. Keep some of the
    // attack in the low mids for speakers that can't reproduce the bass.
    source(blastFront(ctx),.87,gain(.81,air),false,0,t);
    spray(t,2370,410,.82,.001,.013,.32,.77,air);
    spray(t+.004,378,92,2.76,.005,.04,.91,.73,air);
    tone(t+.006,103,43,.25,.036,.75,air);
    tone(t+.043,61,32,.19,.073,1.77,air);
    spray(t+.036,126,48,3.63,.034,.15,2.18,.69,air);
    // A rolling tail moves across the stereo field. Stagger the low returns
    // without repeating the leading crack. Shorten the spread in the cockpit.
    for(const side of [-1,1]){
      const bus=pan(side*(underGlass?.32:.74),air);
      const when=t+(side<0?.146:.392);
      spray(when,610,100,1.06,.029,.066,1.14,.89,bus);
      spray(when+.044,114,47,2.95,.16,.21,2.74,.69,bus);
      spray(when+(side<0?.68:1.07),83,39,2.23,.38,.38,4.47,.72,bus);
      spray(when+(side<0?1.93:2.26),147,49,.94,.57,.22,3.43,1.03,bus);
    }
  }
  // Two staggered passes of a cached scatter keep the skips moving across
  // the stereo field without a separate oscillator and filter per piece.
  function scatter(t,metal,level,spread,bus) {
    const buffer=metal?(fragments??=debrisBuffer(ctx,true)):(rubble??=debrisBuffer(ctx,false));
    const rate=.96+.08*Math.random();
    source(buffer,rate,gain(level,pan(-spread,bus)),false,0,t);
    source(buffer,rate*.78,gain(level*.71,pan(spread,bus)),false,0,t+(metal?.083:.149));
  }
  function blastWave(t,meters=0,scale=1,atCamera=false,hit) {
    // Simulation has already applied propagation delay. The front lands
    // on this sample, followed by the lower tail and scattered returns.
    const elapsed=t-lastBlast;
    if(!Number.isFinite(meters)||!Number.isFinite(scale)||scale<=0||elapsed<.044)return;
    const nova=scale===NOVA_SOUND;
    const range=Math.max(0,meters), near=1/(1+range/(nova?16000:940));
    const power=Math.min(1.18,Math.max(0,scale))*(.13+.87*near);
    const repeat=elapsed<.35,strength=power*(repeat?.62:1);
    lastBlast=t;
    if(t-lastBoom>1&&strength>.18){
      const bed=pressure.gain;
      bed.cancelScheduledValues(t);
      bed.setTargetAtTime(1-.82*Math.sqrt(strength),t,.009);
      bed.setTargetAtTime(1,t+.21,.26);
    }
    const underGlass=cockpit&&!atCamera;
    const hz=538+(underGlass?2870:atCamera?11800:8270)*near*near;
    const side=Number.isFinite(hit?.side)?Math.max(-1,Math.min(1,hit.side)):0;
    const output=side?pan(side*(underGlass?.46:.72),effects):effects;
    const air=gain(strength,filter('lowpass',hz,-2,output));
    if(nova)return novaWave(t,air,underGlass);
    source(blastFront(ctx),.74,gain(.93,air),false,0,t);
    spray(t,1440,216,.91,.001,.011,.31,.68,air);
    // A salvo shares the first hit's long returns. Keep each subsequent
    // attack crisp without stacking several seconds of bass and fragments.
    if(repeat)return;
    spray(t+.003,292,71,2.58,.004,.04,.73,.88,air);
    tone(t+.006,97,38,.27,.036,.84,air);
    spray(t+.031,129,54,3.76,.041,.095,1.97,.67,air);
    const material=hit?.material;
    const metal=material==='air'||material==='metal'||material==='deck'||material==='ship';
    if(range<1200&&(metal||material==='masonry')){
      scatter(t+(metal?.084:.176),metal,(metal?.45:.61)*(1-range/1200),underGlass?.24:.57,air);
    }
    // Low returns arrive from both sides, with a shorter canopy response.
    for(const side of [-1,1]){
      const bus=pan(side*(underGlass?.34:.65),air);
      const delay=side<0?.152:.313;
      spray(t+delay,483,96,.94,.019,.037,.78,.83,bus);
      spray(t+delay+.039,92,42,2.98,.131,.19,2.59,.73,bus);
      if(underGlass&&range<860){
        spray(t+delay*.26,622,197,.87,.002,.016,.42,3.39,bus);
        tone(t+delay*.29,191,144,.082,.013,.32,bus);
      }
    }
    return air;
  }
  function cameraImpact(t,scale=1,material) {
    if(!Number.isFinite(scale)||scale<=0)return;
    if(scale===NOVA_SOUND)return blastWave(t,8,scale,true);
    // The lens starts a few metres behind the round. The dry pressure
    // crack precedes the low rolling body as the camera pulls away.
    const mix=.5+.62*Math.sqrt(clip(scale));
    const air=blastWave(t,8,mix,true,{material});
    if(!air)return;
    const falling=filter('lowpass',9100,-2,air);
    falling.frequency.setTargetAtTime(930,t+.11,.39);
    spray(t+.005,3340,680,.46,.001,.012,.25,.59,falling);
    spray(t+.027,165,52,1.68,.022,.096,2.21,.72,falling);
    for(const side of [-1,1]){
      const wall=pan(side*.78,falling),delay=side<0?.084:.138;
      spray(t+delay,1680,240,.74,.01,.019,.47,1.18,wall);
      spray(t+delay+.12,139,49,1.65,.21,.13,3.16,.66,wall);
    }
  }
  function seatRelease(t) {
    warn();
    silence();
    // Follow the pilot away from the wreck, including its recorded fire
    // and delayed metal impacts. A ground crash keeps the full blast.
    if(wreck)wreck.gain.setTargetAtTime(0,t+.025,.16);
    // Cockpit latches part before the seat moves. Wind catches the lid
    // and sweeps it away to one side.
    for(const side of [-1,1]){
      const rail=pan(side*.73,effects),start=t+(side<0?0:.029);
      spray(start,3550,1610,.48,.002,.006,.19,1.4,rail);
      tone(start,842,481,.058,.008,.12,rail);
    }
    spray(t+.008,580,210,1.21,.007,.024,.29,.78);
    spray(t+.024,1650,368,.43,.053,.05,.66,.87,pan(.54,effects));
  }
  function seatIgnite(t) {
    // Impact at the rails, a brief jet under the seat, then a taper
    // at burnout. The motor is quiet before the harness unlocks.
    const burn=burnoutSeconds-ignitionSeconds;
    tone(t,137,44,.175,.019,.37);
    spray(t,1540,363,.84,.005,.01,.39,.69);
    spray(t+.003,284,92,2.12,.014,.048,.69,.66);
    spray(t+.026,103,53,1.29,.048,burn-.2,.51,.73);
    for(const side of [-1,1]){
      spray(t+.031,711+side*74,1860+side*330,.32,.086,burn-.29,.54,.96,pan(side*.6,effects));
    }
  }
  function seatDetach(t) {
    // Harness links and the seat falling away. The pilot can stay in
    // freefall for some time before releasing the parachute.
    for(const side of [-1,1]){
      const at=t+(side<0?0:.023),link=pan(side*.52,effects);
      spray(at,2720,990,.26,.003,.004,.091,1.26,link);
      tone(at,922+side*119,517,.028,.006,.084,link);
    }
    spray(t+.015,460,123,.56,.018,.023,.34,.85);
  }
  function canopyOpen(t) {
    // Lines pay out, air rolls across the fabric, then the risers come taut.
    spray(t,510,2370,.22,.059,.044,.39,1.27,pan(-.24,effects));
    for(let i=0;i<5;i++){
      const crease=pan(i%2?.59:-.59,effects);
      spray(t+i*.038,1850-i*223,382,.32-i*.034,.009,.009,.18,.97,crease);
    }
    spray(t+.112,357,107,1.37,.027,.046,.52,.67);
    tone(t+.137,113,51,.079,.014,.28);
    spray(t+.179,410,1070,.19,.072,.094,.68,1.29);
  }
  function canopyAir(t,opened=0,bank=0,sink=0) {
    // Overlapping, gently panned wisps. No repeating cloth hits or low
    // engine-like rumble. The compressed descent clock never raises gain.
    const lean=Math.max(-1,Math.min(1,bank)),turn=Math.abs(lean);
    // Speed builds as the pilot dives. Soften the high frequencies as
    // the cells fill, even if the body still has downward momentum.
    const fall=1-clip(opened),rush=fall*clip(sink/85)**1.4;
    const air=.048+.036*fall+.185*rush+.014*turn;
    const wind=pan(.41*lean+.21*(Math.random()-.5),effects);
    const wisp=(delay,hz,level)=>{
      const start=t+delay,end=start+1.12+Math.random()*.28;
      const bus=gain(0,wind);
      bus.gain.setValueAtTime(0,start);
      bus.gain.linearRampToValueAtTime(level,start+.44);
      bus.gain.linearRampToValueAtTime(0,end);
      const band=filter('bandpass',hz,.85,bus);
      band.frequency.setValueAtTime(hz,start);
      band.frequency.linearRampToValueAtTime(hz*(.68+.54*Math.random()),end);
      source(noise,1,band,true,Math.random()*3,start).stop(end+.01);
    };
    wisp(0,372+turn*112+238*rush+Math.random()*121,air);
    wisp(.087,1370+580*rush+Math.random()*510,air*(.31+.12*rush));
  }
  function crash(t, water) {
    warn();
    silence();
    // The aircraft bed fades on impact, so the breakup and its tail run
    // on the effects bus. Separate tearing metal from the fuel burst.
    wreck = gain(1,effects);
    const shell = filter('lowpass', water?3800:10600, -1, wreck);
    for (const side of [-1,1]) {
      const at = t+(side>0?.035:0);
      source(panelTear(ctx), .8+.16*side, pan(side*.63,shell), false, 0, at);
    }
    spray(t, 1850, 245, 1.06, .001, .018, .31, .68, shell);
    spray(t, 350, 80, 2.34, .003, .026, .55, .76, shell);
    tone(t, 161, 47, .26, .018, .39, shell);
    if(water){
      // The sheet thrown up by the hull falls back after the initial slap.
      spray(t+.022, 438, 67, 3.15, .011, .109, 1.87, .65, wreck);
      spray(t+.042, 4960, 784, .79, .085, .26, 2.68, .89, pan(.48, wreck));
      spray(t+.46, 2100, 163, .81, .39, .42, 2.36, .75, pan(-.56, wreck));
      return;
    }
    const blast = t+.069;
    source(blastFront(ctx),.69,gain(.65,shell),false,0,blast);
    spray(blast, 245, 59, 3.24, .009, .136, 1.86, .64, wreck);
    spray(blast+.074, 84, 37, 2.8, .046, .23, 2.27, .75, wreck);
    tone(blast, 107, 32, .34, .035, .83, wreck);
    if(light)source(light,.73,pulse(shell,blast,.011,.36,2.91,.94),false,0,blast);
    if(motor){
      const burn = gain(0,filter('lowpass',3240,-.57,wreck));
      burn.gain.setValueAtTime(0,blast);
      burn.gain.linearRampToValueAtTime(.59,blast+.18);
      burn.gain.linearRampToValueAtTime(.3,blast+.76);
      burn.gain.exponentialRampToValueAtTime(.001,blast+2.87);
      source(motor,.69,burn,false,.39,blast).stop(blast+2.9);
    }
    scatter(t+.17,true,.58,.73,wreck);
  }
  function touchdown(t, sink, jet) {
    // Sink rate loads the struts. Forward speed determines tire squeal.
    // After a hop the wheels are still spinning, so a second thump
    // doesn't mean a second full-length screech.
    const hard = clip(Math.abs(sink ?? 3)/6);
    const elapsed=t-lastTouch, grass=(jet?.landingSurface??jet?.surface)==='grass';
    const roll=clip(((jet?.speed??78)-3)/79), bank=jet?.bank||0;
    const spin=roll*(.09+.91*clip((elapsed-.55)/2.4));
    const level = (.39+.61*hard)*(elapsed<.18?.51:1);
    lastTouch = t;
    spray(t, 127, 54, 3.43*level, .005, .037+.041*hard, .78, .74, flight);
    tone(t, 159, 52, .199*level, .007, .35, flight);
    if(grass){
      spray(t+.009,840,163,.42*level+.91*spin,.011,.069,.62,.73,flight);
    }else if(spin>.005){
      chirp??=tireChirp(ctx);
      const first=bank>0?1:-1;
      for (const side of [first,-first]) {
        const at=t+(side===first ? .008 : .032+.085*clip(Math.abs(bank)*6));
        const bus=pan(side*.54,flight);
        source(chirp,1.12-.16*roll+.047*side,gain(spin*(.26+.12*hard),bus),false,0,at);
        spray(at, 1800, 476, .97*spin, .012, .036+.06*hard, .46, 3.3, bus);
      }
    }
    spray(t+.105,356,161,.61*level,.021,.01,.26,3.2,flight);
  }
  // Reuse the same noise buffer while skidding or dragging a wing. Fade
  // the filter out and retire its loop once the tire or tip lifts clear.
  function friction(t, band, amount, hz, q, side) {
    if(amount<=(band ? .002 : .015)){
      if(band){
        band.output.gain.setTargetAtTime(0,t,.024);
        band.head.stop(t+.2);
      }
      return;
    }
    if(!band){
      const stereo=pan(side,flight), output=gain(0,stereo);
      const color=filter('bandpass',hz,q,output);
      band={output,color,stereo,head:source(noise,1,color,true,Math.random()*3)};
    }
    band.output.gain.setTargetAtTime(amount,t,.021);
    band.color.frequency.setTargetAtTime(hz,t,.032);
    band.color.Q.setTargetAtTime(q,t,.042);
    if(band.stereo.pan)band.stereo.pan.setTargetAtTime(side,t,.033);
    return band;
  }
  function gearCollapse(t) {
    // The airframe follows this immediately with a scrape or full impact.
    buckle = t;
    const bus = pan(-.28,effects);
    spray(t, 556, 134, 1.31, .002, .026, .32, .86, bus);
    source(panelTear(ctx), .63, bus, false, 0, t+.032);
    for (const lag of [.061,.21,.342]) {
      const side = pan(lag>.16?.47:-.35,effects);
      spray(t+lag, 2220, 466, .61, .001, .012, .32, 1.4, side);
      tone(t+lag, 413-lag*342, 98, .125-lag*.17, .016, .51, side);
    }
  }
  function silence() {
    waiting = null;
    if (!onAir) return;
    const t = ctx.currentTime;
    onAir.output.gain.setTargetAtTime(0, t, .008);
    onAir.speech.stop(t + .05);
    onAir = null;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(1, t, .22);
  }
  function radio(active,value=radioLevel) {
    radioLevel=Number.isFinite(value)?clip(value):1;
    enabled = !!active && radioLevel>0;
    if (!enabled) silence();
    else if(onAir)onAir.output.gain.setTargetAtTime(radioLevel,ctx.currentTime,.025);
  }
  function speechLength(name){
    return missionVoice.get(name)?.cues[name]?.[1]??0;
  }
  // The caption is always available, even when a take is missing or radio is off.
  function speak(name,skip=0,caption){
    return !!(ctx&&missionVoice.has(name)&&transmit(name,skip,caption));
  }
  // Buffer source offsets are relative to the start of the take, excluding
  // the receiver click. Repeated pauses must accumulate the elapsed words.
  function speechPosition(){
    const cue=waiting&&missionVoice.has(waiting.name)?waiting:onAir;
    if(!cue)return null;
    const length=speechLength(cue.name)||(['free','departure','cruise','chase','final'].includes(cue.name)&&transmissions[cue.name][1]);
    if(!length)return null;
    const skip=cue.skip+(cue===onAir?Math.max(0,ctx.currentTime-cue.start):0);
    if(skip+.02>=length)return null;
    return {name:cue.name,skip,caption:cue.caption};
  }
  function resumeSpeech({name,skip,caption}){
    if(ctx)transmit(name,skip,caption);
  }
  function transmit(name,skip=0,caption) {
    if (!enabled || !level || caption&&!caption.current()) return;
    const now = ctx.currentTime;
    const pack = missionVoice.get(name);
    const buffer = pack ? recordings.get(pack) : controller;
    // A new signal can supersede a missed one. Never drown out PULL UP.
    if (pack && (onAir?.name === 'terrain' || waiting?.name === 'terrain')) {
      if(!caption)return false;
      waiting={name,time:now,skip,caption};
      if(!buffer)loadVoices(pack);
      return true;
    }
    if (!pack&&name!=='terrain'&&(waiting?.caption||onAir?.caption?.current()))return false;
    if (!buffer) {
      waiting = { name, time: now, skip, caption };
      if (pack) loadVoices(pack);
      return true;
    }
    if (name === 'terrain') {
      if (now - lastWarning < 3.9) return;
      lastWarning = now;
    } else if (onAir && (name === 'mach' || name === 'gearDown')) {
      // Never talk over a clearance. Discard stale instrument calls.
      if (onAir.name !== 'terrain') waiting = { name, time: now };
      return;
    }
    const interrupted=name==='terrain'?speechPosition():null;
    silence();
    if(interrupted?.caption)waiting={...interrupted,time:now};
    const [start, length, trim=1] = (pack?.cues ?? transmissions)[name];
    const offset=start+skip,duration=length-skip;
    if(duration<=.02)return;
    const t = Math.max(now + .026, name === 'mach' ? lastBoom + .92 : 0);
    const end = t + duration + .077;
    const output = gain(radioLevel, effects);
    const voice = gain(.97*trim, output);
    const speech = ctx.createBufferSource();
    speech.buffer = buffer;
    speech.connect(voice);
    speech.start(t + .077, offset, duration);
    // Receiver squelch on both ends, with a low, continuous open-channel hiss.
    spray(t, 3100, 1540, .39, .001, .017, .118, .97, output);
    spray(t + .01, 1810, 1370, .05, .006, duration + .07, .075, .75, output);
    spray(end, 1230, 3920, .38, .003, .039, .082, .74, output);
    tone(end + .028, 764, 285, .078, .005, .074, output);
    duck.gain.cancelScheduledValues(now);
    duck.gain.setTargetAtTime(.41, t-.025, .042);
    duck.gain.setTargetAtTime(1, end, .21);
    onAir = { output, speech, name, skip, start:t+.077, caption };
    caption?.started(end-now);
    speech.onended = () => {
      if (onAir?.speech !== speech) return;
      onAir = null;
      resumeRadio(3.5);
    };
    return true;
  }
  function play(name, index, wing, sink) {
    if (!ctx) return;
    if (Object.hasOwn(transmissions, name) || missionVoice.has(name)) return transmit(name);
    const t = ctx.currentTime + .004;
    switch (name) {
      case 'silence':
        warn();
        silence();
        break;
      case 'menu':
        // Independent of cockpit latches, warning tones and radio calls.
        if (index === 0) {
          tone(t, 412, 187, .075, .003, .063);
          spray(t, 1370, 630, .079, .002, .002, .032, .85);
        } else if (index === 1) {
          tone(t, 1040, 960, .036, .012, .081);
          tone(t, 2080, 1920, .006, .005, .048);
        } else if (index === 2) {
          spray(t, 2430, 1270, .19, .001, .002, .025, .87);
          spray(t + .024, 860, 570, .26, .002, .003, .041, .7);
          tone(t + .023, 289, 195, .045, .003, .044);
        }
        break;
      case 'tapeSpring':
        // Short friction chirp followed by the spring settling in the carrier.
        spray(t,2400,1370,.12,.006,.13,.11,.8);
        tone(t+.023,1260,2090,.038,.047,.054,effects,'triangle');
        tone(t+.096,1870,825,.029,.036,.09,effects,'triangle');
        break;
      case 'select':
        latch(t, .52);
        break;
      case 'launch':
        warn();
        silence();
        wreck=null;
        lit = primed = false;
        cold = false;
        started = relit = -10;
        nextPuff = 0;
        nextBreath = nextFlex = t;
        effort = boost = lastLoad = 0;
        rail = -1;
        lastLock = -1;
        lastLight = -10;
        lastBreak = -1;
        lastPanel = -1;
        panelNumber = brakeNumber = 0;
        lastBoom = lastBlast = -10;
        lastTouch = buckle = -10;
        pressure.gain.cancelScheduledValues(t);
        pressure.gain.setTargetAtTime(1,t,.043);
        lastWarning = -10;
        latch(t, 1);
        tone(t + .05, 892, 892, .071, .047, .05);
        tone(t + .128, 892, 892, .071, .047, .05);
        break;
      case 'boom':
        sonicBoom(ctx.currentTime);
        break;
      case 'flyby':
        flyby(t,index);
        break;
      case 'blastWave':
        blastWave(t,index,wing,false,sink);
        break;
      case 'cameraImpact':
        cameraImpact(t,index,wing);
        break;
      case 'seatRelease':
        seatRelease(t);
        break;
      case 'seatIgnite':
        seatIgnite(t);
        break;
      case 'seatDetach':
        seatDetach(t);
        break;
      case 'canopyOpen':
        canopyOpen(t);
        break;
      case 'canopyAir':
        canopyAir(t,index,wing,sink);
        break;
      case 'canopyBrake':
        // Tension on the two control lines, then cloth bunching overhead.
        spray(t,1560,350,.096,.025,.049,.27,1.8);
        spray(t+.065,445,256,.14,.046,.07,.41,.96);
        break;
      case 'canopyCut':
        for(const side of [-1,1]){
          const latch=pan(side*.66,effects),at=t+(side<0?0:.047);
          spray(at,3820,1220,.44,.001,.007,.074,1.48,latch);
          tone(at+.003,967+side*87,556,.052,.009,.068,latch);
        }
        spray(t+.062,710,2570,.72,.026,.047,.36,1.24);
        spray(t+.092,273,109,.84,.057,.11,.64,.76);
        break;
      case 'pilotLanding':
        spray(t,223,73,index?.81:1.52,.008,.036,.5,.68);
        spray(t+.024,1060,350,index?.27:.49,.022,.04,.57,.88);
        break;
      case 'rescueBeacon':
        tone(t,1330,1330,.048,.055,.046);
        tone(t+.114,1810,1810,.044,.087,.059);
        break;
      case 'locked':
        if (t - lastLock < .6) break;
        lastLock = t;
        // A short acquisition chirp settles into a steady receiver tone.
        tone(t, 1740, 2140, .081, .043, .027);
        tone(t + .093, 2140, 2140, .082, .252, .071);
        tone(t + .093, 1070, 1070, .046, .252, .072, effects, 'triangle');
        break;
      case 'storeRelease':
        latch(t,.84);
        tone(t+.044,162,69,.091,.007,.26);
        spray(t+.04,632,170,.35,.009,.015,.21,.83);
        break;
      case 'missile':
        release(t);
        break;
      case 'airBurst':
        spray(t, 1280, 420, .86, .004, .018, .19, .9, effects);
        spray(t+.013, 178, 69, 1.62, .006, .047, .58, .85, effects);
        break;
      case 'splashDrone':
        detonation(t);
        break;
      case 'tankerOn':
        latch(t,.67);
        spray(t+.05,830,250,.20,.026,.35,.37,1.25);
        tone(t+.1,612,612,.056,.086,.13);
        tone(t+.235,918,918,.052,.068,.18);
        break;
      case 'tankerOff':
        latch(t,.45);
        spray(t+.03,540,1200,.18,.015,.14,.24,1.33);
        tone(t+.07,775,460,.045,.07,.16);
        break;
      case 'roomReady':
        // A soft rising chime, independent of music and radio volume.
        tone(t, 700, 706, .082, .046, .22);
        tone(t+.151, 1050, 1050, .079, .087, .5);
        break;
      case 'gate':
        tone(t, 1120, 1330, .086, .055, .13);
        break;
      case 'complete':
        tone(t, 910, 910, .085, .063, .082);
        tone(t + .127, 1365, 1365, .077, .126, .36);
        break;
      case 'alert':
        if (t - lastWarn < 1.4) break;
        lastWarn = t;
        for (let i = 0; i < 3; ++i) tone(t + i * .158, 792, 792, .124, .078, .08, effects, 'triangle');
        break;
      case 'flameout':
        // Compressor cough, then the last descending spin of the fan.
        spray(t, 306, 54, 2.65, .006, .035, .65, .81, flight);
        tone(t, 113, 38, .17, .02, .53, flight);
        spray(t + .113, 875, 196, .79, .01, .026, .85, 1.3, flight);
        spray(t + .04, 2030, 380, .38, .024, .36, 1.44, 14, flight);
        tone(t + .04, 1820, 311, .012, .21, 1.91, flight);
        break;
      case 'relight':
        // The relight transient replaces the first burner kick on power return.
        relit = t;
        lastLight = t + .44;
        spray(t, 544, 2070, .51, .075, .29, .62, 8, flight);
        spray(t + .07, 158, 439, .85, .041, .23, .54, .81, flight);
        if (light) source(light, 1.23, gain(.71, flight), false, 0, t + .268);
        tone(t + .27, 83, 43, .18, .012, .66, flight);
        spray(t + .27, 131, 389, 2.31, .034, .066, 1.05, .65, flight);
        break;
      case 'glass': {
        // Group a street's worth of pane hits into short, irregular cascades.
        // The flight bus already follows the camera into the insulated cockpit.
        if(t-lastGlass<.21)break;
        lastGlass=t;
        const side=pan(Math.random()*.96-.48,flight);
        spray(t,3850,900,.46,.001,.023,.23,.72,side);
        for(let i=0;i<5;i++){
          const hz=2100+Math.random()*4050;
          const at=t+.023*i+Math.random()*.019;
          tone(at,hz,hz*.89,.036/(1+i*.38),.004,.095+Math.random()*.18,side);
        }
        break;
      }
      case 'panel':
      case 'brakeTear': {
        const brake = name==='brakeTear', count=brake?brakeNumber:panelNumber;
        const number = index ?? count+1;
        if (number<=count || !brake&&t-lastPanel<.26) break;
        if(brake)brakeNumber=number;
        else {lastPanel=t;panelNumber=number}
        const side = (wing || (number%2 ? -1 : 1)) * (cockpit ? .33 : .54);
        source(panelTear(ctx),brake?.78:1,pan(side,flight),false,0,t);
        break;
      }
      case 'break': {
        // A sudden crack, a flexing sheet of metal and a few trailing fragments.
        if (t - lastBreak < .08) break;
        lastBreak = t;
        const shift = .75 + Math.random() * .49;
        const side = pan(Math.random() * 1.38 - .69, flight);
        spray(t, 3000, 1360, .72, .001, .012, .14, .91, side);
        spray(t, 386, 84, 1.95, .002, .043, .56, .75, flight);
        tone(t, 175 * shift, 112 * shift, .119, .008, .31, side);
        spray(t + .023, 1760 * shift, 1190, .82, .018, .141, .69, 5, side);
        tone(t + .036, 703 * shift, 692 * shift, .047, .012, .93, side, 'triangle');
        tone(t + .049, 1223 * shift, 1211 * shift, .027, .004, .62, side);
        spray(t + .12, 376, 216, .64, .032, .13, .81, 1.05, side);
        for (const delay of [.12, .164, .257, .299, .415]) {
          const freq = 630 + 1670 * Math.random();
          spray(t + delay, freq, freq * .67, .69 - delay, .001, .005, .18, 1.32, side);
        }
        break;
      }
      case 'gear':
        latch(t, 1.12);
        spray(t + .034, 645, 246, .54, .093, 1.34, .48, 2);
        tone(t + .064, 195, 141, .045, 1.55, .36);
        spray(t + 1.72, 255, 129, 1.56, .005, .034, .35, .55);
        latch(t + 1.76, .94);
        tone(t + 1.74, 133, 49, .145, .016, .3);
        if (cockpit) flex(t+1.77, .74);
        break;
      case 'wireCatch': {
        // Seat the hook with one clank. Cable strain falls away as the
        // jet slows, then the tensioner releases at the predicted stop.
        const duration=Math.min(3,Math.max(.4,index||1.8));
        spray(t,1760,460,.93,.002,.009,.21,1.2,flight);
        tone(t,140,46,.115,.019,.42,flight);
        tone(t+.016,832,540,.045,.024,.38,flight);
        spray(t+.018,630,123,.78,.044,duration*.48,duration*.5,3.8,flight);
        spray(t+duration,1940,680,.48,.004,.012,.16,.82,flight);
        break;
      }
      case 'shuttleLaunch': {
        // Separate the mechanical release from the engine's own ignition.
        const duration=Math.min(2.6,Math.max(.4,index||2.4));
        latch(t,.93);
        tone(t+.018,103,38,.14,.032,.48,flight);
        spray(t+.012,245,1160,.64,.051,.27,duration*.85,1.5,flight);
        spray(t+.048,2090,350,.46,.11,.19,1.38,.75,flight);
        for(let i=1;i<=6;i++){
          const seam=t+duration*.86*Math.sqrt(i/6);
          spray(seam,246,102,.68-.06*i,.003,.009,.114,.73,flight);
        }
        break;
      }
      case 'touchdown':
        touchdown(t,index,wing);
        break;
      case 'blowout': {
        const bus=pan(.43,effects);
        const at=t+.084;
        spray(at, 1510, 361, 1.08, .001, .01, .124, .87, bus);
        spray(at, 205, 73, 2.05, .002, .032, .51, .88, bus);
        spray(at+.026, 3170, 853, .56, .019, .105, 1.76, .97, bus);
        break;
      }
      case 'collapse':
        gearCollapse(t);
        break;
      case 'thunder':
        spray(t, 460, 97, 1.43, .02, .054, 1.2, .86, pan(-.51, cabin));
        spray(t + .1, 133, 46, 3.4, .12, .19, 3.84, .64, cabin);
        spray(t + .57, 95, 44, 2.9, .16, .09, 4.9, .83, pan(.69, cabin));
        break;
      case 'splash':
        crash(t,true);
        break;
      case 'scrape':
        silence();
        spray(t, 369, 49, t-buckle<.17?1.86:3.32, .008, .08, .91, .7);
        spray(t, 1520, 318, 1.07, .042, .83, 1.52, 1.6);
        for(let i=0;i<7;i++){
          const hit=t+.08*i+.038*i*i;
          tone(hit,1020-i*61,480-i*32,.03-i*.003,.057,.164,effects,'triangle');
          latch(hit,.93-i*.1);
        }
        break;
      case 'impact':
        crash(t+(t-buckle<.17?.114:0),false);
        break;
    }
  }
  function update(dt, state) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if(state.paused||state.crashed||state.failure||state.grounded)warn();
    else warn(state.threat,state.incoming,state.escortUnderFire);
    const { speed = 0, throttle = 0, burner = 0, gear = 0, g = 1, alt = 0, storm = 0,
            rain = 0, mist = 0, climb = 0,
            brake = 0, grounded = false, stall = 0, roll = 0, engine = 1, damage = 0 } = state;
    const inside = !state.paused && !!state.cockpit;
    if (cockpit !== inside) {
      cockpit = inside;
      helmet.gain.setTargetAtTime(inside ? 1 : 0, t, .051);
    }
    if (paused !== !!state.paused) {
      paused = !!state.paused;
      flight.gain.setTargetAtTime(paused ? 0 : 1, t, paused ? .038 : .108);
    }
    if (paused) {
      if(skidBand)skidBand=friction(t,skidBand,0);
      if(scrapeBand)scrapeBand=friction(t,scrapeBand,0);
      return;
    }
    const fuel = clip(engine);
    // Flight already tapers throttle and burner pressure during starvation.
    // Follow those values for timbre; the shared engine bus fades the output.
    // A serviced jet is cold again even in the middle of a sortie. The
    // tug moves the wheels, but neither tug speed nor held throttle should
    // start the turbine before the pilot commits to a launch.
    const parked = !!state.deckParked;
    const power = parked ? 0 : clip(throttle), flame = parked ? 0 : clip(burner);
    if (!primed || parked) {
      cold = parked || (grounded && speed<3 && power<.12);
      rpm = power; primed = true;
    }
    if (cold && !parked && (state.lever>.012 || power>.012 || flame>.025 || !grounded)) {
      cold = false; started = t;
      starter(t+.006);
    }
    const windup = cold?0:clip((t-started)/2.46);
    const shaft = windup*(2-windup);
    rpm += (power - rpm) * (1 - Math.exp(-dt * (power > rpm ? 2.7 : 1.48)));
    boost += (flame - boost) * (1 - Math.exp(-dt*1.72));
    const pull = grounded ? 0 : clip((g-3.1)/4.3);
    effort += (pull-effort)*(1-Math.exp(-dt*(pull>effort ? 1.63 : .98)));
    // The burner still has residual pressure while the engine spools down.
    // Let that tail fade through the open valve without firing it again.
    if (flame > .085 && !lit && !state.flameout && shaft>.57) { lit = true; fire(t + .006); }
    if (flame < .042) lit = false;
    if (t - lastTick < .025) return;
    lastTick = t;
    const smooth = (param, next, lag = .07) => param.setTargetAtTime(next, t, lag);
    if (!parked && !state.dry && t>=nextPuff) {
      if(state.flameout&&state.relight>0)compressorPuff(t+.005,.39+.61*clip(state.relight*.5));
      else if(!state.flameout&&t-relit<.91)compressorPuff(t+.005,clip(1-(t-relit)/.91));
    }
    smooth(engines.gain, fuel*shaft, .115);
    const thin = Math.exp(-Math.max(0, alt) / 15400);
    const air = clip(speed / 355) * thin;
    const load = clip(Math.abs(g - 1) / 6.4);
    const extra = clip(gear) * air;
    const gust = clip(storm);
    if (cockpit) {
      if (t>=nextBreath && effort>.24) breathe(t+.012);
      const flexing = clip((load-.38)*1.72);
      if (t>=nextFlex && (flexing>.21 || lastLoad-load>.33)) {
        flex(t+.014, .48+.51*flexing);
        nextFlex = t+1.47+Math.random()*2.58;
      }
      const wet = clip(rain), cloud = clip(mist)*air;
      smooth(drops.fader, Math.sqrt(wet)*(.3+.53*air), .2);
      smooth(drops.rate, .68+.59*air+.063*Math.sin(.71*t), .32);
      smooth(drops.hz, 4210+3550*air, .23);
      smooth(shower.fader, wet*(.27+.57*air)+.17*cloud, .19);
      smooth(shower.rate, .82+.55*air+.083*Math.cos(1.38*t), .19);
    }
    lastLoad=load;
    const mach = state.mach ?? speed / (340 - Math.min(11000, alt) * .0038);
    const transonic = Math.exp(-Math.pow((mach - 1) / .074, 2));
    const burn = burners.length ? flame*shaft : 0;
    smooth(cabin.frequency, cockpit ? 1790 + 870*burn : 16200, .086);
    if (airPan.pan) smooth(airPan.pan, -roll * (cockpit ? .066 : .18), .24);
    const moving=state.crashed||state.failure?0:clip(speed/12);
    const contact=grounded?moving:0, wheelSpeed=clip(speed/78);
    const grass=state.surface==='grass';
    const turf=contact*clip(state.roughness||0);
    const travel=state.distance??t*speed;
    const rumble=turf ? turf*(.64+.23*Math.sin(.49*travel)+.19*Math.sin(1.61*travel+Math.cos(.28*travel))) : 0;
    const rolling=contact ? contact*wheelSpeed*(1.74+.66*brake+.32*Math.sin(1.12*travel)) : 0;
    smooth(runway.fader, rolling+2.3*rumble, .029);
    smooth(runway.hz, 59+118*wheelSpeed+31*brake+94*rumble);
    const slide=contact*clip(state.skid||0), scrape=moving*clip(state.scrape||0);
    if(slide||skidBand){
      const grip=slide*(.88+.12*Math.sin(48*t+Math.sin(14*t)));
      const hz=grass?336+220*wheelSpeed:712+293*grip+156*wheelSpeed+58*Math.sin(29*t);
      skidBand=friction(t,skidBand,grip*(grass ? .61 : 1.81+.47*brake),hz,grass?1.4:18,0);
    }
    if(scrape||scrapeBand){
      const side=Math.sign(state.scrapeSide||state.bank||0);
      if(!scrapeBand&&scrape>.06){
        const bus=pan(.6*side,flight);
        spray(t,grass?640:2460,240,1.23*scrape,.003,.03,.32,.83,bus);
        if(!grass)tone(t+.01,1315,802,.083*scrape,.021,.38,bus,'triangle');
      }
      const rasp=scrape*(.78+.26*Math.sin(77*t)+.21*Math.sin(21*t));
      scrapeBand=friction(t,scrapeBand,rasp*(grass ? .93 : 1.35),grass?377:1440+960*rasp,1.5,.61*side);
    }
    const dry = .1 + .3 * rpm ** 1.7;
    for (let i = 0; i < jets.length; ++i) {
      const jet = jets[i];
      smooth(jet.fader, (dry*(1-.4*burn) + .66*(flame-burn)) * (cockpit ? .61 : 1), .119);
      smooth(jet.hz, 1100 + 4750 * rpm * rpm * (1-.58*burn) + 8850*(flame-burn));
      smooth(jet.rate, .62 + .314 * rpm + .14 * flame + i * .063 + .009 * Math.sin(t * (1.42 + i)));
    }
    for(let i=0;i<burners.length;i++){
      const stage=burners[i];
      const flicker=.96+.036*Math.sin(t*(13.37+i*4.52))+.029*Math.cos(t*5.91+i*2.5);
      const opening=burn*(i===0?1:.32+.68*burn);
      smooth(stage.fader,opening*flicker*(i===0?.76:.586)*(cockpit?.83:1),.086);
      smooth(stage.rate,(i===0?.585:.847)+.094*rpm+.065*burn+.019*Math.sin(t*(.86+i)),.123);
      smooth(stage.hz,(i===0?1150:1750)+burn*(i===0?5100:10600),.09);
    }
    // Compressor pressure leads shaft speed briefly during a throttle change.
    // Let the transient settle rather than raising the sustained whine.
    const intake = Math.tanh(2.86*(power-rpm)+1.31*(flame-boost));
    const surge = Math.abs(intake);
    const drift = (.003+.003*flame)*Math.sin(t*2.23+.52*Math.sin(t*3.7)) + .002*clip(climb/150);
    if (rotor) {
      smooth(rotor.rate, (.63 + .48*rpm + .023*flame + .042*intake + drift)*(.22+.78*shaft), .095);
      smooth(rotor.fader, (.24 + .38*rpm + .172*surge + .23*(1-shaft)) * (cockpit ? .84 : 1));
      smooth(rotor.hz, 3950 + 7350*rpm + 1980*intake);
    }
    const whine = (1120 + 1100*rpm + 1700*drift + 83*intake)*(.17+.83*shaft);
    for (let i = 0; i < blades.length; ++i) {
      smooth(blades[i].hz, whine + i * (5 + Math.sin(t * 3.92)));
      smooth(blades[i].fader, (.003 + .004*rpm + .006*surge + .024*(1-shaft)) * (cockpit ? .63 : 1));
    }
    smooth(hiss.rate, .62 + air * .54 + load * .18);
    smooth(hiss.fader, (.019 + (.094 + .1 * gust + .085 * (1 - fuel)) * air + .12 * extra + .135 * load + .13 * brake * air)*(1-.71*burn));
    smooth(hiss.hz, 250 + 596 * air + gust * 640 + 412 * extra);
    const stress = clip(damage) * (.22 + .78 * air + .5 * load);
    const flutter = Math.max(0, Math.sin(t * 37.3 + Math.sin(t * 8.4) * 3) + .57 * Math.sin(t * 18.2));
    smooth(rattle.fader, stress * (.12 + .95 * flutter) + .47*rumble, .015);
    smooth(rattle.hz, 358 + 141 * air + 42 * Math.sin(t * 6.4));
    smooth(buffet.fader, .11 + .42 * flame - .35*burn + 1.86 * load + .69 * transonic + .73 * extra +
      .52 * gust * air + 1.18 * stall + .71 * brake * air + stress * (1.1 + .5 * flutter));
    smooth(buffet.hz, 73 + 59 * air + 19 * Math.sin(t * 4.1) + 96 * load);
    const swell = flame*(.93+.059*Math.sin(t*16.3)+.043*Math.sin(7.7*t));
    smooth(rumbleLow.hz, 61 + 10*Math.sin(4.13*t)+12*flame);
    smooth(rumbleLow.fader, (1.28-.69*burn)*swell, .133);
    smooth(rumbleHigh.fader, (.63-.48*burn)*swell, .105);
    smooth(rumbleHigh.hz, 205 + 67*flame + 31*Math.sin(13.4*t));
    smooth(combustion.fader, .54 + .83 * rpm + 1.35 * flame - 1.61 * burn, .116);
    smooth(combustion.hz, 72 + 61 * rpm + 22 * flame);
  }
  return { start, play, volume, update, radio, music, audition, prepareRadio, speak, speechLength, speechPosition, resumeSpeech, stopSpeech:silence };
}
