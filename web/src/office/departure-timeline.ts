export type DepartureStyle = { mode:'full'|'short'|'none'; sound:boolean; shake:boolean; flash:boolean; dialogue:boolean; hidden:boolean };
export const defaultDepartureStyle:DepartureStyle={mode:'full',sound:true,shake:true,flash:true,dialogue:true,hidden:false};

export type Cue = 'confirm'|'tension'|'pop'|'impact'|'dissolve'|'done';
const full = [0, 720, 1620, 1840, 3100, 4060] as const;
const short = [0, 90, 180, 270, 730, 1010] as const;
const cues: Cue[] = ['confirm','tension','pop','dissolve','done'];
const phases = ['PREPARING','DIALOGUE','EXECUTION_ANIMATION','TARGET_EXIT','RECOVERY'] as const;
export function departureFrame(elapsed:number,compact:boolean) {
  const times=compact?short:full;
  let index=0;
  while(index<5 && elapsed>=times[index+1])index++;
  const amount=index<5?Math.min(1,Math.max(0,(elapsed-times[index])/(times[index+1]-times[index]))):1;
  return {index,amount,phase:phases[index]??'FINISHED',finished:index===5};
}

export function animateDeparture(compact:boolean,draw:(frame:ReturnType<typeof departureFrame>)=>void,sound:(cue:Cue)=>void,finish:()=>void) {
  const start=performance.now();
  let request=0,last=-1;
  function tick(now:number){
    const frame=departureFrame(now-start,compact);
    if(frame.finished){finish();return;}
    if(frame.index!==last){
      last=frame.index;
      sound(cues[last]);
      if(last===3)sound('impact');
    }
    draw(frame);
    request=requestAnimationFrame(tick);
  }
  request=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(request);
}
