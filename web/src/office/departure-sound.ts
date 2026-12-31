import type { Cue } from './departure-timeline';

// Original, non-musical arcade cues. Pitch sweeps and shaped bursts, no samples.
const cues:Record<Cue,[number,number,number,OscillatorType,number]>={
  confirm:[660,380,.095,'triangle',.038],tension:[240,154,.26,'sine',.033],
  pop:[1130,120,.13,'triangle',.085],impact:[530,63,.19,'square',.028],
  dissolve:[190,860,.31,'triangle',.047],done:[510,760,.16,'sine',.037],
};
export function departureSound(context:AudioContext,cue:Cue){
  const [from,to,duration,shape,volume]=cues[cue];
  const time=context.currentTime;
  const oscillator=context.createOscillator();
  const gain=context.createGain();
  oscillator.type=shape;
  oscillator.frequency.setValueAtTime(from,time);
  oscillator.frequency.exponentialRampToValueAtTime(to,time+duration);
  gain.gain.setValueAtTime(.0001,time);
  gain.gain.exponentialRampToValueAtTime(volume,time+.016);
  gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(time);
  oscillator.stop(time+duration+.01);
  return ()=>{try{oscillator.stop();}catch{ /* already ended */ }};
}
