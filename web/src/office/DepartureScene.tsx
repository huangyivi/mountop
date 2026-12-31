import { useEffect,useRef,useState } from 'react';
import { bossLook,sprite,surface,type Pen } from '../pixel/art';
import type { Employee } from '../../../server/types';
import { animateDeparture,departureFrame,type Cue,type DepartureStyle } from './departure-timeline';
import { departureSound } from './departure-sound';

const media=new URL('art/r1/departure.png',document.baseURI).href;
let atlas:Promise<HTMLImageElement>|undefined;
function loadAtlas(){return atlas??=new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=media;});}
const ease=(x:number)=>x*x*(3-2*x);
const clampFrame=(x:number)=>Math.min(7,Math.floor(x*8));
export type SceneSubject={employee:Employee;office:HTMLCanvasElement;crop:{x:number;y:number}};

function draw(g:Pen,art:HTMLImageElement,subject:SceneSubject,style:DepartureStyle,frame:ReturnType<typeof departureFrame>,reduced:boolean){
  const {index,amount:p}=frame;
  const focus=reduced?1:index===0?ease(p):index===4?1-ease(p):1;
  const shake=style.shake&&!reduced&&index===2?Math.sin(p*17)*(1-p)*2:0;
  const {width,height}=g.canvas;
  function icon(row:number,frame:number,x:number,y:number){g.drawImage(art,frame*32,row*32,32,32,Math.round(x),Math.round(y),32,32);}
  g.save();g.clearRect(0,0,width,height);
  const zoom = 1 + focus*.35;
  g.translate(Math.round(width/2+shake),Math.round(height/2));g.scale(zoom,zoom);g.translate(-width/2,-height/2);
  const sourceWidth=Math.min(subject.office.width,330),sourceHeight=Math.min(subject.office.height,190);
  const x=Math.round(Math.max(0,Math.min(subject.office.width-sourceWidth,subject.crop.x-sourceWidth/2)));
  const y=Math.round(Math.max(0,Math.min(subject.office.height-sourceHeight,subject.crop.y-sourceHeight/2)));
  g.drawImage(subject.office,x,y,sourceWidth,sourceHeight,0,0,width,height);
  g.fillStyle='rgba(22,31,53,.5)';g.fillRect(0,0,width,height);
  const bossX=Math.round(65+focus*15);
  g.drawImage(sprite(bossLook,index===0?'walk.east':'idle.east',Math.min(3,Math.floor(p*4))),bossX,78);
  icon(5,index===2?clampFrame(p):Math.min(3,Math.floor(p*4)),bossX+6,79);
  const propX=95+(index===2?Math.round(-4*(1-p)):0);
  if(index<4)icon(0,index===2?5+Math.min(2,Math.floor(p*3)):Math.min(4,index*2),propX,87);
  if(index<4){
    g.save();
    if(index===3){g.globalAlpha=1-p;g.translate(160,105);g.rotate(-p*.48);g.translate(-160,-105);}
    g.drawImage(sprite(subject.employee.appearance,index>=1?'blocked':'idle.west',Math.min(3,Math.floor(p*4))),142,79);
    g.restore();
  }
  if(index===1)icon(3,4+Math.min(3,Math.floor(p*4)),146,48);
  if(index===2){if(style.flash)icon(1,clampFrame(p),119,83);icon(4,clampFrame(p),148,84);}
  if(index===3){g.globalAlpha=1-p;icon(2,clampFrame(p),149,79-Math.round(p*13));icon(4,clampFrame(p),143+Math.round(8*p),93);g.globalAlpha=1;icon(3,Math.min(3,Math.floor(p*4)),146,87-Math.round(p*11));}
  if(index===4){g.globalAlpha=1-p;icon(3,1,146,76);g.globalAlpha=1;}
  g.restore();
}

export function DepartureScene({subject,style,audio,finish}:{subject:SceneSubject;style:DepartureStyle;audio?:AudioContext;finish:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [phase,setPhase]=useState('PREPARING');
  const ended=useRef(false);
  const finishRef=useRef(finish);finishRef.current=finish;
  const stop=useRef<()=>void>(()=>{});
  const sounds=useRef<(()=>void)[]>([]);
  function done(){if(ended.current)return;ended.current=true;stop.current();sounds.current.forEach(cancel=>cancel());finishRef.current();}
  useEffect(()=>{
    let live=true;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const g=surface(256,144);
    const screen=canvas.current!.getContext('2d')!;screen.imageSmoothingEnabled=false;
    const cue=(name:Cue)=>{if(style.sound&&audio?.state==='running')sounds.current.push(departureSound(audio,name));};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();done();}};
    window.addEventListener('keydown',key);
    void loadAtlas().then(art=>{
      if(!live||ended.current)return;
      stop.current=animateDeparture(style.mode==='short'||reduced,frame=>{draw(g,art,subject,style,frame,reduced);screen.clearRect(0,0,256,144);screen.drawImage(g.canvas,0,0);setPhase(frame.phase);},cue,done);
    },()=>{if(live)done();});
    return()=>{live=false;stop.current();sounds.current.forEach(cancel=>cancel());window.removeEventListener('keydown',key);};
  },[subject,style,audio]);
  return <div className="departure-scene" role="dialog" aria-modal="true" aria-label="像素离职演出" data-phase={phase}>
    <canvas ref={canvas} width={256} height={144}/>
    {style.dialogue&&phase==='DIALOGUE'&&<p className="departure-caption">{subject.employee.name}：至少让我先 commit 一下吧。</p>}
    {style.dialogue&&phase==='RECOVERY'&&<p className="departure-caption">高峰：你的分支已经不需要合并了。</p>}
    <button autoFocus onClick={done}>跳过演出</button>
  </div>;
}
